import i18n from "@/configs/i18n";
import { db } from "@/db";
import { accounts, transactions, transfers } from "@/db/schema";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { transactionRepository } from "@/features/transactions/repositories";
import { roundMoney } from "@/lib/finance/money";
import type { NewTransfer, Transfer } from "@/types";
import { generateUUID } from "@/utils/uuid";
import { and, desc, eq, or } from "drizzle-orm";
import {
  computeTransferPreview,
  validateTransferAccounts,
  type TransferFeeMode,
} from "./transfer-math";

export interface CreateTransferInput {
  userId: string;
  sourceAccountId: string;
  destinationAccountId: string;
  sourceAmount: number;
  exchangeRate?: number | null;
  feeAmount?: number | null;
  feeMode?: TransferFeeMode;
  date?: Date;
  note?: string | null;
  idempotencyKey?: string | null;
  deviceId?: string;
}

export interface TransferResult {
  transfer: Transfer;
  deduplicated: boolean;
}

export const transferRepository = {
  async getAllForUser(userId: string, accountId?: string | null): Promise<Transfer[]> {
    const whereClause = accountId
      ? and(
          eq(transfers.userId, userId),
          or(
            eq(transfers.sourceAccountId, accountId),
            eq(transfers.destinationAccountId, accountId)
          )
        )
      : eq(transfers.userId, userId);

    return (await db
      .select()
      .from(transfers)
      .where(whereClause)
      .orderBy(desc(transfers.date), desc(transfers.createdAt))) as Transfer[];
  },

  async getById(transferId: string, userId?: string): Promise<Transfer | null> {
    const whereClause = userId
      ? and(eq(transfers.id, transferId), eq(transfers.userId, userId))
      : eq(transfers.id, transferId);
    const [row] = (await db.select().from(transfers).where(whereClause)) as Transfer[];
    return row || null;
  },

  async create(input: CreateTransferInput): Promise<TransferResult> {
    if (input.idempotencyKey) {
      const [existing] = (await db
        .select()
        .from(transfers)
        .where(eq(transfers.idempotencyKey, input.idempotencyKey))) as Transfer[];
      if (existing) {
        return { transfer: existing, deduplicated: true };
      }
    }

    const [source] = (await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, input.sourceAccountId))) as any[];
    const [destination] = (await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, input.destinationAccountId))) as any[];

    const accountCheck = validateTransferAccounts(source, destination, input.userId);
    if (!accountCheck.ok) {
      throw new Error(accountCheck.error);
    }

    const previewResult = computeTransferPreview({
      sourceAmount: input.sourceAmount,
      sourceCurrency: source.currency,
      destinationCurrency: destination.currency,
      exchangeRate: input.exchangeRate,
      feeAmount: input.feeAmount,
      feeMode: input.feeMode,
    });
    if (!previewResult.ok) {
      throw new Error(previewResult.error);
    }
    const p = previewResult.preview;

    // Verify sufficient available balance on source account.
    const sourceAvailable = await transactionRepository.recalculateAccountBalance(source.id);
    if (p.totalSourceDebit > sourceAvailable) {
      throw new Error("INSUFFICIENT_ACCOUNT_BALANCE");
    }

    const now = new Date();
    const transferDate = input.date ?? now;
    const transferId = generateUUID();
    const deviceId = input.deviceId || source.deviceId || "unknown-device";

    let feeTxId: string | null = null;
    let createdFeeTx: any = null;

    if (p.feeAmount > 0 && p.feeMode !== "none" && p.feeCurrency) {
      const feeAccountId = p.feeMode === "source" ? source.id : destination.id;
      feeTxId = generateUUID();
      const [insertedFee] = await db
        .insert(transactions)
        .values({
          id: feeTxId,
          accountId: feeAccountId,
          type: "expense",
          title: i18n.t("transfers.fee_title", { from: source.name, to: destination.name }),
          amount: p.feeAmount,
          currency: p.feeCurrency,
          categoryId: null,
          note: input.note ?? null,
          date: transferDate,
          createdAt: now,
          updatedAt: now,
          deviceId,
          version: 1,
          syncStatus: "pending",
          metadata: {
            transferId,
            isTransferFee: true,
            feeMode: p.feeMode,
          },
          isSynced: false,
        } as any)
        .returning();
      createdFeeTx = insertedFee;
    }

    let createdTransfer: Transfer;
    try {
      const [inserted] = await db
        .insert(transfers)
        .values({
          id: transferId,
          userId: input.userId,
          sourceAccountId: source.id,
          destinationAccountId: destination.id,
          sourceAmount: p.sourceAmount,
          destinationAmount: p.destinationAmount,
          grossConvertedAmount: p.grossConvertedAmount,
          sourceCurrency: p.sourceCurrency,
          destinationCurrency: p.destinationCurrency,
          exchangeRate: p.exchangeRate,
          feeAmount: p.feeAmount,
          feeCurrency: p.feeCurrency,
          feeMode: p.feeMode,
          totalSourceDebit: p.totalSourceDebit,
          feeTransactionId: feeTxId,
          date: transferDate,
          note: input.note ?? null,
          status: "completed",
          idempotencyKey: input.idempotencyKey ?? null,
          cancelledAt: null,
          cancellationReason: null,
          createdAt: now,
          updatedAt: now,
          deviceId,
          version: 1,
          syncStatus: "pending",
          metadata: {},
        } as NewTransfer)
        .returning();
      createdTransfer = inserted as Transfer;
    } catch (error) {
      if (feeTxId) {
        await db.delete(transactions).where(eq(transactions.id, feeTxId));
      }
      throw error;
    }

    if (createdFeeTx) {
      await enqueueSyncEvent("transactions", createdFeeTx.id, "create", createdFeeTx);
    }
    await enqueueSyncEvent("transfers", createdTransfer.id, "create", createdTransfer as any);

    await transactionRepository.recalculateSideEffects(source.id);
    await transactionRepository.recalculateSideEffects(destination.id);

    return { transfer: createdTransfer, deduplicated: false };
  },

  async cancel(
    transferId: string,
    userId: string,
    reason?: string | null
  ): Promise<TransferResult> {
    const existing = await this.getById(transferId, userId);
    if (!existing) throw new Error("TRANSFER_NOT_FOUND");
    if (existing.status === "cancelled") {
      return { transfer: existing, deduplicated: true };
    }

    // Ensure destination account has enough available balance to return the funds.
    const destAvailable = await transactionRepository.recalculateAccountBalance(
      existing.destinationAccountId
    );
    if (roundMoney(existing.destinationAmount, existing.destinationCurrency) > destAvailable) {
      throw new Error("INSUFFICIENT_DESTINATION_BALANCE_FOR_CANCEL");
    }

    const now = new Date();
    const [updated] = await db
      .update(transfers)
      .set({
        status: "cancelled",
        cancelledAt: now,
        cancellationReason: reason ?? null,
        updatedAt: now,
        version: (existing.version ?? 1) + 1,
        syncStatus: "pending",
      } as any)
      .where(and(eq(transfers.id, transferId), eq(transfers.userId, userId)))
      .returning();

    const cancelled = updated as Transfer;

    // Compensating refund transaction for any fee so history stays immutable.
    if (existing.feeTransactionId && existing.feeAmount > 0 && existing.feeCurrency) {
      const feeAccountId =
        existing.feeMode === "source" ? existing.sourceAccountId : existing.destinationAccountId;
      const [refundTx] = await db
        .insert(transactions)
        .values({
          id: generateUUID(),
          accountId: feeAccountId,
          type: "income",
          title: i18n.t("transfers.fee_refund_title"),
          amount: existing.feeAmount,
          currency: existing.feeCurrency,
          categoryId: null,
          note: reason ?? null,
          date: now,
          createdAt: now,
          updatedAt: now,
          deviceId: existing.deviceId,
          version: 1,
          syncStatus: "pending",
          metadata: {
            transferId: existing.id,
            reversesFeeTransactionId: existing.feeTransactionId,
          },
          isSynced: false,
        } as any)
        .returning();
      if (refundTx) {
        await enqueueSyncEvent("transactions", refundTx.id, "create", refundTx as any);
      }
    }

    await enqueueSyncEvent("transfers", cancelled.id, "update", cancelled as any);
    await transactionRepository.recalculateSideEffects(existing.sourceAccountId);
    await transactionRepository.recalculateSideEffects(existing.destinationAccountId);

    return { transfer: cancelled, deduplicated: false };
  },
};
