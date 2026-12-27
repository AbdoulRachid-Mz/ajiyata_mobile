import { resolvePage } from "@/lib/pagination";
import { db } from "@/db";
import { accounts, savingGoalEntries, savingGoals } from "@/db/schema";
import type {
  GetAllGoalsOptions,
  GetByIdOptions,
  GoalDetailResult,
  GoalQueryResult,
  GoalStats,
  MiniAccount,
  NewSavingGoal,
  NewSavingGoalEntry,
  SavingGoal,
  SavingGoalEntry,
  SavingGoalWithRelations,
  Transaction,
} from "@/types";
import { and, eq } from "drizzle-orm";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { syncTouch } from "@/features/sync/touch";
import { isRecordInAccount } from "@/features/accounts/account-scope";
import { generateUUID } from "@/utils/uuid";
import { parseMoneyAmount, roundMoney } from "@/lib/finance/money";
import {
  computeGoalAmount,
  findEntryByIdempotencyKey,
  findReversalFor,
  needsOpeningBaseline,
  nextGoalStatus,
  validateLedgerAmount,
  type GoalEntryKind,
} from "./ledger";
import { transactionRepository } from "@/features/transactions/repositories";

export interface ApplyGoalEntryResult {
  goal: SavingGoal;
  entry: SavingGoalEntry;
  transaction: Transaction | null;
  deduplicated: boolean;
}

export const savingGoalRepository = {
  async create(newGoal: NewSavingGoal): Promise<SavingGoal> {
    const results = await db
      .insert(savingGoals)
      .values({
        ...newGoal,
        targetAmount: roundMoney(Number(newGoal.targetAmount) || 0),
        currentAmount: roundMoney(Number(newGoal.currentAmount) || 0),
      } as NewSavingGoal)
      .returning();
    const created = results[0] as SavingGoal;
    await enqueueSyncEvent("savingGoals", created.id, "create", created as any);
    return created;
  },

  async getAllForAccount(
    accountId: string,
    options?: GetAllGoalsOptions
  ): Promise<SavingGoalWithRelations[]> {
    const result = await this.getPaginatedForAccount(accountId, options);
    return result.data;
  },

  async getPaginatedForAccount(
    accountId: string,
    options?: GetAllGoalsOptions
  ): Promise<GoalQueryResult> {
    const { page, limit } = resolvePage(options);

    const conditions = [eq(savingGoals.accountId, accountId)];

    if (options?.status) {
      conditions.push(eq(savingGoals.status, options.status as typeof savingGoals.status._.data));
    }

    const rows = await db
      .select({
        goal: savingGoals,
        account: accounts,
      })
      .from(savingGoals)
      .leftJoin(accounts, eq(savingGoals.accountId, accounts.id))
      .where(and(...conditions));

    let mapped: SavingGoalWithRelations[] = rows.map(
      (row) =>
        ({
          ...row.goal,
          account: row.account
            ? ({
                id: row.account.id,
                userId: row.account.userId,
                name: row.account.name,
                type: row.account.type,
                currency: row.account.currency,
              } as MiniAccount)
            : ({} as MiniAccount),
        }) as SavingGoalWithRelations
    );

    if (options?.search && options.search.trim() !== "") {
      const s = options.search.trim().toLowerCase();
      mapped = mapped.filter((g) => g.title?.toLowerCase().includes(s));
    }

    const total = mapped.length;
    const totalPages = Math.ceil(total / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginatedData = mapped.slice(startIndex, startIndex + limit);

    let stats: GoalStats | undefined;
    if (options?.includeStats !== false) {
      let totalTarget = 0;
      let totalCurrent = 0;
      let completedCount = 0;

      mapped.forEach((g) => {
        const tgt = Number(g.targetAmount) || 0;
        const cur = Number(g.currentAmount) || 0;
        totalTarget += tgt;
        totalCurrent += cur;
        if (g.status === "completed" || cur >= tgt) {
          completedCount++;
        }
      });

      const progressPercentage =
        totalTarget > 0 ? Math.round((totalCurrent / totalTarget) * 100) : 0;

      stats = {
        totalTarget,
        totalCurrent,
        progressPercentage,
        completedCount,
      };
    }

    return {
      data: paginatedData,
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPrevPage: page > 1,
      stats,
    };
  },

  async update(
    goalId: string,
    data: Partial<SavingGoal>,
    scopeAccountId?: string
  ): Promise<SavingGoal> {
    if (scopeAccountId || data.accountId || data.currentAmount !== undefined) {
      const [existing] = (await db
        .select()
        .from(savingGoals)
        .where(eq(savingGoals.id, goalId))) as SavingGoal[];
      const expected = scopeAccountId ?? data.accountId;
      if (existing && expected && !isRecordInAccount(existing.accountId, expected)) {
        throw new Error("GOAL_ACCOUNT_MISMATCH");
      }
      // currentAmount is ledger-derived (Phase F): direct writes are rejected.
      if (
        existing &&
        data.currentAmount !== undefined &&
        roundMoney(Number(data.currentAmount) || 0) !==
          roundMoney(Number(existing.currentAmount) || 0)
      ) {
        throw new Error("USE_SAVINGS_LEDGER");
      }
    }
    const results = await db
      .update(savingGoals)
      .set({
        ...data,
        ...(data.targetAmount !== undefined
          ? { targetAmount: roundMoney(Number(data.targetAmount) || 0) }
          : {}),
        ...syncTouch(savingGoals),
      } as any)
      .where(eq(savingGoals.id, goalId))
      .returning();
    const updated = results[0] as SavingGoal;
    if (updated) {
      await enqueueSyncEvent("savingGoals", updated.id, "update", updated as any);
    }
    return updated;
  },

  async getById(goalId: string, options?: GetByIdOptions): Promise<GoalDetailResult | null> {
    const rows = await db
      .select({
        goal: savingGoals,
        account: accounts,
      })
      .from(savingGoals)
      .leftJoin(accounts, eq(savingGoals.accountId, accounts.id))
      .where(eq(savingGoals.id, goalId))
      .limit(1);

    if (!rows || rows.length === 0) return null;

    const mainGoal: SavingGoalWithRelations = {
      ...rows[0].goal,
      account: rows[0].account
        ? ({
            id: rows[0].account.id,
            userId: rows[0].account.userId,
            name: rows[0].account.name,
            type: rows[0].account.type,
            currency: rows[0].account.currency,
          } as MiniAccount)
        : ({} as MiniAccount),
    } as SavingGoalWithRelations;

    const similarLimit = options?.similarLimit ?? 5;
    let similarGoals: SavingGoalWithRelations[] = [];

    if (similarLimit > 0 && mainGoal.accountId) {
      const similarResult = await this.getPaginatedForAccount(mainGoal.accountId, {
        limit: similarLimit + 1,
      });
      similarGoals = similarResult.data.filter((g) => g.id !== mainGoal.id).slice(0, similarLimit);
    }

    return {
      goal: mainGoal,
      similarGoals,
    };
  },

  async delete(goalId: string, scopeAccountId?: string): Promise<void> {
    const [existing] = (await db
      .select()
      .from(savingGoals)
      .where(eq(savingGoals.id, goalId))) as SavingGoal[];
    if (scopeAccountId && existing && !isRecordInAccount(existing.accountId, scopeAccountId)) {
      throw new Error("GOAL_ACCOUNT_MISMATCH");
    }
    const entries = await this.getEntries(goalId);
    const nowIso = new Date().toISOString();
    for (const entry of entries) {
      await enqueueSyncEvent("savingGoalEntries", entry.id, "delete", {
        ...(entry as any),
        deletedAt: nowIso,
      });
    }
    await db.delete(savingGoalEntries).where(eq(savingGoalEntries.goalId, goalId));
    await db.delete(savingGoals).where(eq(savingGoals.id, goalId));
    await enqueueSyncEvent("savingGoals", goalId, "delete", {
      ...(existing ? (existing as any) : { id: goalId }),
      deletedAt: nowIso,
    });
    if (existing) {
      await transactionRepository.recalculateAccountBalance(existing.accountId);
    }
  },

  // ---------------------------------------------------------------------
  // Savings ledger (Phase F): entries are the source of truth.
  // ---------------------------------------------------------------------

  async getEntries(goalId: string): Promise<SavingGoalEntry[]> {
    return (await db
      .select()
      .from(savingGoalEntries)
      .where(eq(savingGoalEntries.goalId, goalId))
      .orderBy(savingGoalEntries.createdAt)) as SavingGoalEntry[];
  },

  async getEntryById(entryId: string): Promise<SavingGoalEntry | null> {
    const [entry] = (await db
      .select()
      .from(savingGoalEntries)
      .where(eq(savingGoalEntries.id, entryId))) as SavingGoalEntry[];
    return entry || null;
  },

  /** Materializes a legacy pre-ledger currentAmount as an opening entry. */
  async ensureOpeningBaseline(goal: SavingGoal): Promise<SavingGoalEntry[]> {
    const entries = await this.getEntries(goal.id);
    if (!needsOpeningBaseline(entries, Number(goal.currentAmount) || 0)) {
      return entries;
    }
    const [account] = (await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, goal.accountId))) as any[];
    const now = new Date();
    const [inserted] = await db
      .insert(savingGoalEntries)
      .values({
        id: generateUUID(),
        goalId: goal.id,
        accountId: goal.accountId,
        kind: "opening",
        amount: roundMoney(Number(goal.currentAmount) || 0, account?.currency),
        currency: account?.currency || "XOF",
        transactionId: null,
        reversesEntryId: null,
        reversesKind: null,
        note: "Solde initial (avant ledger)",
        idempotencyKey: `baseline:${goal.id}`,
        createdAt: now,
        updatedAt: now,
        deviceId: goal.deviceId,
        version: 1,
        syncStatus: "pending",
        metadata: {},
      } as NewSavingGoalEntry)
      .returning();
    if (inserted) {
      await enqueueSyncEvent("savingGoalEntries", inserted.id, "create", inserted as any);
    }
    return this.getEntries(goal.id);
  },

  /** Recomputes currentAmount/status from entries; writes only on change. */
  async recomputeGoalAmount(goalId: string): Promise<SavingGoal | null> {
    const [goal] = (await db
      .select()
      .from(savingGoals)
      .where(eq(savingGoals.id, goalId))) as SavingGoal[];
    if (!goal) return null;

    const entries = await this.getEntries(goalId);
    const amount = computeGoalAmount(entries);
    const status = nextGoalStatus(amount, Number(goal.targetAmount) || 0, goal.status);

    if (roundMoney(Number(goal.currentAmount) || 0) === amount && goal.status === status) {
      return goal;
    }

    const [updated] = await db
      .update(savingGoals)
      .set({
        currentAmount: amount,
        status,
        updatedAt: new Date(),
        syncStatus: "pending",
        version: (goal.version ?? 1) + 1,
      } as any)
      .where(eq(savingGoals.id, goalId))
      .returning();
    const result = updated as SavingGoal;
    await enqueueSyncEvent("savingGoals", result.id, "update", result as any);
    return result;
  },

  async contribute(
    goalId: string,
    amount: number,
    options: {
      idempotencyKey?: string;
      note?: string;
      scopeAccountId?: string;
      deviceId?: string;
    } = {}
  ): Promise<ApplyGoalEntryResult> {
    return this.applyEntry(goalId, "contribution", amount, options);
  },

  async withdraw(
    goalId: string,
    amount: number,
    options: {
      idempotencyKey?: string;
      note?: string;
      scopeAccountId?: string;
      deviceId?: string;
    } = {}
  ): Promise<ApplyGoalEntryResult> {
    return this.applyEntry(goalId, "withdrawal", amount, options);
  },

  async applyEntry(
    goalId: string,
    kind: "contribution" | "withdrawal",
    amountInput: number,
    options: {
      idempotencyKey?: string;
      note?: string;
      scopeAccountId?: string;
      deviceId?: string;
    } = {}
  ): Promise<ApplyGoalEntryResult> {
    const [goal] = (await db
      .select()
      .from(savingGoals)
      .where(eq(savingGoals.id, goalId))) as SavingGoal[];
    if (!goal) throw new Error("GOAL_NOT_FOUND");
    if (options.scopeAccountId && !isRecordInAccount(goal.accountId, options.scopeAccountId)) {
      throw new Error("GOAL_ACCOUNT_MISMATCH");
    }
    if (!validateLedgerAmount(amountInput)) throw new Error("INVALID_AMOUNT");
    const amount = parseMoneyAmount(amountInput) as number;

    const entries = await this.ensureOpeningBaseline(goal);

    const existingEntry = findEntryByIdempotencyKey(entries, options.idempotencyKey);
    if (existingEntry) {
      const recomputed = await this.recomputeGoalAmount(goalId);
      return {
        goal: recomputed ?? goal,
        entry: existingEntry as SavingGoalEntry,
        transaction: null,
        deduplicated: true,
      };
    }

    if (kind === "contribution" && goal.status === "completed") {
      throw new Error("GOAL_COMPLETED");
    }

    const current = computeGoalAmount(entries);
    if (kind === "withdrawal" && amount > current) {
      throw new Error("INSUFFICIENT_GOAL_BALANCE");
    }

    const [account] = (await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, goal.accountId))) as any[];
    const currency = account?.currency || "XOF";
    const roundedAmount = parseMoneyAmount(amountInput, currency) as number;

    if (kind === "contribution") {
      const availableBalance = await transactionRepository.recalculateAccountBalance(
        goal.accountId
      );
      if (roundedAmount > availableBalance) {
        throw new Error("INSUFFICIENT_ACCOUNT_BALANCE");
      }
    }

    const now = new Date();
    const entryId = generateUUID();

    // Phase 2: Savings is an internal movement (no classic expense/income transaction).
    const [inserted] = await db
      .insert(savingGoalEntries)
      .values({
        id: entryId,
        goalId: goal.id,
        accountId: goal.accountId,
        kind: kind as GoalEntryKind,
        amount: roundedAmount,
        currency,
        transactionId: null,
        reversesEntryId: null,
        reversesKind: null,
        note: options.note ?? null,
        idempotencyKey: options.idempotencyKey ?? null,
        createdAt: now,
        updatedAt: now,
        deviceId: options.deviceId || goal.deviceId,
        version: 1,
        syncStatus: "pending",
        metadata: {},
      } as NewSavingGoalEntry)
      .returning();
    const entry = inserted as SavingGoalEntry;

    await enqueueSyncEvent("savingGoalEntries", entry.id, "create", entry as any);
    await transactionRepository.recalculateAccountBalance(goal.accountId);
    const updatedGoal = await this.recomputeGoalAmount(goalId);
    return {
      goal: updatedGoal ?? goal,
      entry,
      transaction: null,
      deduplicated: false,
    };
  },

  /**
   * Cancels a ledger entry by appending a reversal entry (+ compensating
   * transaction, except for opening baselines which have no transaction).
   * Idempotent: a second cancel returns the existing reversal.
   */
  async cancelEntry(
    entryId: string,
    options: { idempotencyKey?: string; scopeAccountId?: string; deviceId?: string } = {}
  ): Promise<ApplyGoalEntryResult> {
    const original = await this.getEntryById(entryId);
    if (!original) throw new Error("ENTRY_NOT_FOUND");
    if (original.kind === "reversal") throw new Error("CANNOT_REVERSE_REVERSAL");
    if (options.scopeAccountId && !isRecordInAccount(original.accountId, options.scopeAccountId)) {
      throw new Error("GOAL_ACCOUNT_MISMATCH");
    }

    const [goal] = (await db
      .select()
      .from(savingGoals)
      .where(eq(savingGoals.id, original.goalId))) as SavingGoal[];
    if (!goal) throw new Error("GOAL_NOT_FOUND");

    const entries = await this.ensureOpeningBaseline(goal);
    const existingReversal = findReversalFor(entries, entryId);
    if (existingReversal) {
      const recomputed = await this.recomputeGoalAmount(goal.id);
      return {
        goal: recomputed ?? goal,
        entry: existingReversal as SavingGoalEntry,
        transaction: null,
        deduplicated: true,
      };
    }

    const signedOriginal =
      original.kind === "withdrawal"
        ? -roundMoney(Number(original.amount) || 0, original.currency)
        : roundMoney(Number(original.amount) || 0, original.currency);
    const reversalEffect = -signedOriginal;
    const current = computeGoalAmount(entries);
    if (roundMoney(current + reversalEffect, original.currency) < 0) {
      throw new Error("INSUFFICIENT_GOAL_BALANCE");
    }

    if (original.kind === "withdrawal") {
      const availableBalance = await transactionRepository.recalculateAccountBalance(
        goal.accountId
      );
      if (roundMoney(Number(original.amount) || 0, original.currency) > availableBalance) {
        throw new Error("INSUFFICIENT_ACCOUNT_BALANCE");
      }
    }

    const now = new Date();
    const reversalId = generateUUID();
    const [inserted] = await db
      .insert(savingGoalEntries)
      .values({
        id: reversalId,
        goalId: goal.id,
        accountId: goal.accountId,
        kind: "reversal",
        amount: roundMoney(Number(original.amount) || 0, original.currency),
        currency: original.currency,
        transactionId: null,
        reversesEntryId: original.id,
        reversesKind: original.kind as "contribution" | "withdrawal" | "opening",
        note: `Annulation (${original.kind})`,
        idempotencyKey: options.idempotencyKey ?? `reversal:${original.id}`,
        createdAt: now,
        updatedAt: now,
        deviceId: options.deviceId || goal.deviceId,
        version: 1,
        syncStatus: "pending",
        metadata: {},
      } as NewSavingGoalEntry)
      .returning();
    const entry = inserted as SavingGoalEntry;

    await enqueueSyncEvent("savingGoalEntries", entry.id, "create", entry as any);
    if (original.kind !== "opening") {
      await transactionRepository.recalculateAccountBalance(goal.accountId);
    }

    const updatedGoal = await this.recomputeGoalAmount(goal.id);
    return {
      goal: updatedGoal ?? goal,
      entry,
      transaction: null,
      deduplicated: false,
    };
  },
};
