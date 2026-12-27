import { NO_LIMIT, resolvePage } from "@/lib/pagination";
import { db } from "@/db";
import {
  accounts,
  attachments,
  categories,
  savingGoalEntries,
  transactions,
  transfers,
} from "@/db/schema";
import type {
  GetAllTransactionsOptions,
  GetByIdOptions,
  MiniAccount,
  NewTransaction,
  Transaction,
  TransactionDetailResult,
  TransactionQueryResult,
  TransactionStats,
  TransactionWithRelations,
} from "@/types";
import { and, desc, eq, gte, inArray, lte, like, sql } from "drizzle-orm";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { syncTouch } from "@/features/sync/touch";
import { isRecordInAccount } from "@/features/accounts/account-scope";
import { roundMoney } from "@/lib/finance/money";

function buildTransactionConditions(accountId: string, options?: GetAllTransactionsOptions) {
  const conditions = [eq(transactions.accountId, accountId)];

  if (options?.type) {
    conditions.push(eq(transactions.type, options.type));
  }
  if (options?.categoryId) {
    conditions.push(eq(transactions.categoryId, options.categoryId));
  }
  if (options?.search && options.search.trim() !== "") {
    conditions.push(like(transactions.title, `%${options.search.trim()}%`));
  }
  if (options?.startDate) {
    conditions.push(gte(transactions.date, new Date(options.startDate)));
  }
  if (options?.endDate) {
    conditions.push(lte(transactions.date, new Date(options.endDate)));
  }

  return conditions;
}

export const transactionRepository = {
  async create(newTransaction: NewTransaction): Promise<Transaction> {
    const results = await db
      .insert(transactions)
      .values({
        ...newTransaction,
        amount: roundMoney(Number(newTransaction.amount) || 0),
      } as NewTransaction)
      .returning();
    const created = results[0] as Transaction;
    await enqueueSyncEvent("transactions", created.id, "create", created as any);
    await this.recalculateSideEffects(created.accountId);
    return created;
  },

  async update(
    updatedTransaction: Partial<Transaction> & { id: string },
    scopeAccountId?: string
  ): Promise<Transaction> {
    const { id, ...data } = updatedTransaction;
    if (scopeAccountId || data.accountId) {
      const [existing] = (await db
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))) as Transaction[];
      const expected = scopeAccountId ?? data.accountId;
      if (existing && expected && !isRecordInAccount(existing.accountId, expected)) {
        throw new Error("TRANSACTION_ACCOUNT_MISMATCH");
      }
    }
    const [updated] = await db
      .update(transactions)
      .set({
        ...data,
        ...(data.amount !== undefined ? { amount: roundMoney(Number(data.amount) || 0) } : {}),
        ...syncTouch(transactions),
      } as any)
      .where(eq(transactions.id, id))
      .returning();
    const result = updated as Transaction;
    if (result) {
      await enqueueSyncEvent("transactions", result.id, "update", result as any);
      await this.recalculateSideEffects(result.accountId);
    }
    return result;
  },

  async getAllForAccount(
    accountId: string,
    options?: GetAllTransactionsOptions
  ): Promise<TransactionWithRelations[]> {
    const result = await this.getPaginatedForAccount(accountId, options);
    return result.data;
  },

  async getPaginatedForAccount(
    accountId: string,
    options?: GetAllTransactionsOptions
  ): Promise<TransactionQueryResult> {
    const { page, limit } = resolvePage(options);

    const conditions = buildTransactionConditions(accountId, options);

    const whereClause = and(...conditions);
    const startIndex = (page - 1) * limit;

    // The join multiplies rows, so a page is first resolved to its IDs. With no
    // page size, the filter is used directly: SQLite caps the number of
    // variables an IN (...) can hold.
    const pageIds =
      limit === NO_LIMIT
        ? null
        : (
            (await db
              .select({ id: transactions.id })
              .from(transactions)
              .where(whereClause)
              .orderBy(desc(transactions.date))
              .limit(limit)
              .offset(startIndex)) as Array<{ id: string }>
          ).map((r) => r.id);

    const results =
      pageIds === null || pageIds.length > 0
        ? await db
            .select({
              transaction: transactions,
              account: accounts,
              category: categories,
              attachments: attachments,
            })
            .from(transactions)
            .leftJoin(accounts, eq(transactions.accountId, accounts.id))
            .leftJoin(categories, eq(transactions.categoryId, categories.id))
            .leftJoin(attachments, eq(transactions.id, attachments.transactionId))
            .where(pageIds ? inArray(transactions.id, pageIds) : whereClause)
            .orderBy(desc(transactions.date))
        : [];

    // Map rows into unique TransactionWithRelations
    const transactionMap = new Map<string, TransactionWithRelations>();

    results.forEach((row) => {
      const transactionId = row.transaction.id;

      if (!transactionMap.has(transactionId)) {
        transactionMap.set(transactionId, {
          ...row.transaction,
          account: row.account
            ? {
                id: row.account.id,
                userId: row.account.userId,
                name: row.account.name,
                type: row.account.type,
                currency: row.account.currency,
              }
            : (undefined as unknown as MiniAccount),
          category: row.category
            ? {
                id: row.category.id,
                accountId: row.category.accountId,
                name: row.category.name,
                type: row.category.type,
                color: row.category.color,
                icon: row.category.icon,
                scope: row.category.scope,
                stableKey: row.category.stableKey,
                isActive: row.category.isActive,
              }
            : undefined,
          attachments: [],
        } as TransactionWithRelations);
      }

      if (row.attachments) {
        const transaction = transactionMap.get(transactionId)!;
        const existingAttachment = transaction.attachments.find(
          (a) => a.id === row.attachments!.id
        );
        if (!existingAttachment) {
          transaction.attachments.push({
            id: row.attachments.id,
            accountId: row.attachments.accountId,
            transactionId: row.attachments.transactionId,
            type: row.attachments.type,
            localUri: row.attachments.localUri,
          });
        }
      }
    });

    const paginatedData = Array.from(transactionMap.values());

    // Stats over the FULL filtered scope via SQL aggregates (Phase F):
    // aggregates are correct regardless of pagination.
    const fullStats = await this.getStatsForAccount(accountId, options);
    const total = fullStats.totalCount;
    const totalPages = Math.ceil(total / limit) || 1;
    const stats: TransactionStats | undefined =
      options?.includeStats !== false ? fullStats : undefined;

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

  /**
   * Full-scope aggregates via SQL (Phase F): income/expense sums and count
   * over every transaction matching the filters, independent of pagination.
   */
  async getStatsForAccount(
    accountId: string,
    options?: GetAllTransactionsOptions
  ): Promise<TransactionStats> {
    const whereClause = and(...buildTransactionConditions(accountId, options));
    const [row] = await db
      .select({
        totalIncome: sql<number>`coalesce(sum(case when ${transactions.type} = 'income' then ${transactions.amount} else 0 end), 0)`,
        totalExpense: sql<number>`coalesce(sum(case when ${transactions.type} = 'expense' then ${transactions.amount} else 0 end), 0)`,
        totalCount: sql<number>`count(*)`,
      })
      .from(transactions)
      .where(whereClause);

    const totalIncome = roundMoney(Number(row?.totalIncome) || 0);
    const totalExpense = roundMoney(Number(row?.totalExpense) || 0);
    return {
      totalIncome,
      totalExpense,
      balance: roundMoney(totalIncome - totalExpense),
      totalCount: Number(row?.totalCount) || 0,
    };
  },

  /** All transactions of an account without pagination (e.g. budget spent computation). */
  async getAllForAccountFlat(accountId: string): Promise<Transaction[]> {
    return (await db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, accountId))
      .orderBy(desc(transactions.date))) as Transaction[];
  },

  /**
   * Recomputes accounts.balance as derived available balance:
   * initialBalance + income - expense - internalSavingsNet (entries with
   * transactionId == null, excluding opening baselines), rounded to the
   * account's currency precision. Enqueues an accounts update only when
   * the value actually changed.
   */
  async recalculateAccountBalance(accountId: string): Promise<number> {
    const [account] = (await db.select().from(accounts).where(eq(accounts.id, accountId))) as any[];
    if (!account) return 0;

    const currency = account.currency || "XOF";
    const stats = await this.getStatsForAccount(accountId);

    // Internal savings movements (Phase 2): entries without a linked
    // transactionId lock/unlock funds without polluting income/expense.
    const entries = (await db
      .select()
      .from(savingGoalEntries)
      .where(eq(savingGoalEntries.accountId, accountId))) as any[];

    let internalSavingsNet = 0;
    for (const e of entries) {
      if (e.transactionId != null) continue; // legacy entry already backed by a transaction
      if (e.kind === "opening") continue;
      if (e.kind === "reversal" && e.reversesKind === "opening") continue;
      const amt = roundMoney(Number(e.amount) || 0, currency);
      if (e.kind === "contribution") internalSavingsNet += amt;
      else if (e.kind === "withdrawal") internalSavingsNet -= amt;
      else if (e.kind === "reversal") {
        internalSavingsNet += e.reversesKind === "withdrawal" ? amt : -amt;
      }
    }

    // Account-to-account transfers (Phase 3): completed transfers debit
    // sourceAmount from source and credit grossConvertedAmount to destination
    // (any fee is accounted via its distinct fee expense transaction).
    const [transferOutRow] = await db
      .select({
        totalOut: sql<number>`coalesce(sum(${transfers.sourceAmount}), 0)`,
      })
      .from(transfers)
      .where(and(eq(transfers.sourceAccountId, accountId), eq(transfers.status, "completed")));

    const [transferInRow] = await db
      .select({
        totalIn: sql<number>`coalesce(sum(${transfers.grossConvertedAmount}), 0)`,
      })
      .from(transfers)
      .where(and(eq(transfers.destinationAccountId, accountId), eq(transfers.status, "completed")));

    const transferNet = roundMoney(
      (Number(transferInRow?.totalIn) || 0) - (Number(transferOutRow?.totalOut) || 0),
      currency
    );

    const derived = roundMoney(
      Number(account.initialBalance || 0) + stats.balance + transferNet - internalSavingsNet,
      currency
    );
    if (roundMoney(Number(account.balance) || 0, currency) === derived) return derived;

    const [updated] = await db
      .update(accounts)
      .set({
        balance: derived,
        updatedAt: new Date(),
        syncStatus: "pending",
        version: (account.version ?? 1) + 1,
      } as any)
      .where(eq(accounts.id, accountId))
      .returning();
    if (updated) {
      await enqueueSyncEvent("accounts", accountId, "update", updated as any);
    }
    return derived;
  },

  /** Best-effort derived-value maintenance after a transaction mutation. */
  async recalculateSideEffects(accountId: string): Promise<void> {
    try {
      await this.recalculateAccountBalance(accountId);
    } catch (error) {
      console.warn("Failed to recalculate account balance", error);
    }
    try {
      const { budgetRepository } = await import("@/features/budgets/repositories");
      await budgetRepository.recomputeSpentForAccount(accountId);
    } catch (error) {
      console.warn("Failed to recompute budget spent", error);
    }
  },

  async getRecentForAccount(accountId: string, limit: number = 5): Promise<Transaction[]> {
    return (await db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, accountId))
      .orderBy(desc(transactions.date))
      .limit(limit)) as Transaction[];
  },

  async getById(
    transactionId: string,
    options?: GetByIdOptions
  ): Promise<TransactionDetailResult | null> {
    const all = await db
      .select({
        transaction: transactions,
        account: accounts,
        category: categories,
        attachments: attachments,
      })
      .from(transactions)
      .leftJoin(accounts, eq(transactions.accountId, accounts.id))
      .leftJoin(categories, eq(transactions.categoryId, categories.id))
      .leftJoin(attachments, eq(transactions.id, attachments.transactionId))
      .where(eq(transactions.id, transactionId));

    if (!all || all.length === 0) return null;

    const mainTx: TransactionWithRelations = {
      ...all[0].transaction,
      account: all[0].account
        ? {
            id: all[0].account.id,
            userId: all[0].account.userId,
            name: all[0].account.name,
            type: all[0].account.type,
            currency: all[0].account.currency,
          }
        : (undefined as unknown as MiniAccount),
      category: all[0].category
        ? {
            id: all[0].category.id,
            accountId: all[0].category.accountId,
            name: all[0].category.name,
            type: all[0].category.type,
            color: all[0].category.color,
            icon: all[0].category.icon,
            scope: all[0].category.scope,
            stableKey: all[0].category.stableKey,
            isActive: all[0].category.isActive,
          }
        : undefined,
      attachments: [],
    } as TransactionWithRelations;

    all.forEach((row) => {
      if (row.attachments) {
        if (!mainTx.attachments.some((a) => a.id === row.attachments!.id)) {
          mainTx.attachments.push({
            id: row.attachments.id,
            accountId: row.attachments.accountId,
            transactionId: row.attachments.transactionId,
            type: row.attachments.type,
            localUri: row.attachments.localUri,
          });
        }
      }
    });

    // Similar transactions (same category or same account, limit 5 by default)
    const similarLimit = options?.similarLimit ?? 5;
    let similarTransactions: TransactionWithRelations[] = [];

    if (similarLimit > 0) {
      const similarOptions: GetAllTransactionsOptions = {
        limit: similarLimit + 1,
        categoryId: mainTx.categoryId || undefined,
      };
      const similarResult = await this.getPaginatedForAccount(mainTx.accountId, similarOptions);
      similarTransactions = similarResult.data
        .filter((t) => t.id !== mainTx.id)
        .slice(0, similarLimit);
    }

    return {
      transaction: mainTx,
      similarTransactions,
    };
  },

  async delete(transactionId: string, scopeAccountId?: string): Promise<void> {
    const [existing] = (await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, transactionId))) as Transaction[];
    if (scopeAccountId && existing && !isRecordInAccount(existing.accountId, scopeAccountId)) {
      throw new Error("TRANSACTION_ACCOUNT_MISMATCH");
    }
    await db.delete(transactions).where(eq(transactions.id, transactionId));
    await enqueueSyncEvent("transactions", transactionId, "delete", {
      ...(existing ? (existing as any) : { id: transactionId }),
      deletedAt: new Date().toISOString(),
    });
    if (existing) {
      await this.recalculateSideEffects(existing.accountId);
    }
  },
};
