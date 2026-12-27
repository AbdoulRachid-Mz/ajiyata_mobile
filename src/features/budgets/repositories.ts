import { resolvePage } from "@/lib/pagination";
import { db } from "@/db";
import { accounts, budgets, categories, transactions } from "@/db/schema";
import type {
  Budget,
  BudgetQueryResult,
  BudgetStats,
  BudgetWithRelations,
  GetAllBudgetsOptions,
  MiniAccount,
  MiniCategory,
  NewBudget,
} from "@/types";
import { and, eq } from "drizzle-orm";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { syncTouch } from "@/features/sync/touch";
import { isRecordInAccount } from "@/features/accounts/account-scope";
import {
  computeBudgetSpent,
  deriveBudgetStatus,
  validateBudgetInput,
} from "@/lib/finance/budget-calc";
import { roundMoney, sumMoney } from "@/lib/finance/money";

export const budgetRepository = {
  async create(newBudget: NewBudget): Promise<Budget> {
    const validation = validateBudgetInput({
      limit: roundMoney(Number(newBudget.limit) || 0),
      startDate: newBudget.startDate,
      endDate: newBudget.endDate,
    });
    if (!validation.ok) {
      throw new Error(validation.reason || "INVALID_BUDGET");
    }
    const results = await db
      .insert(budgets)
      .values({
        ...newBudget,
        limit: roundMoney(Number(newBudget.limit) || 0),
        spent: roundMoney(Number(newBudget.spent) || 0),
      } as NewBudget)
      .returning();
    const created = results[0] as Budget;
    await enqueueSyncEvent("budgets", created.id, "create", created as any);
    await this.recomputeSpentForAccount(created.accountId).catch(() => undefined);
    return created;
  },

  async getAllForAccount(
    accountId: string,
    options?: GetAllBudgetsOptions
  ): Promise<BudgetWithRelations[]> {
    const result = await this.getPaginatedForAccount(accountId, options);
    return result.data;
  },

  async getPaginatedForAccount(
    accountId: string,
    options?: GetAllBudgetsOptions
  ): Promise<BudgetQueryResult> {
    const { page, limit } = resolvePage(options);

    const conditions = [eq(budgets.accountId, accountId)];

    if (options?.period) {
      conditions.push(eq(budgets.period, options.period as any));
    }
    if (options?.status) {
      conditions.push(eq(budgets.status, options.status as any));
    }

    const rows = await db
      .select({
        budgets: budgets,
        account: accounts,
        category: categories,
      })
      .from(budgets)
      .innerJoin(accounts, eq(budgets.accountId, accounts.id))
      .leftJoin(categories, eq(budgets.categoryId, categories.id))
      .where(and(...conditions));

    let mapped: BudgetWithRelations[] = rows.map(
      (row) =>
        ({
          ...row.budgets,
          account: {
            id: row.account.id,
            userId: row.account.userId,
            name: row.account.name,
            type: row.account.type,
            currency: row.account.currency,
          } as MiniAccount,
          category: row.category
            ? ({
                id: row.category.id,
                accountId: row.category.accountId,
                name: row.category.name,
                type: row.category.type,
                color: row.category.color,
                icon: row.category.icon,
                scope: row.category.scope,
                stableKey: row.category.stableKey,
                isActive: row.category.isActive,
              } as MiniCategory)
            : undefined,
        }) as BudgetWithRelations
    );

    if (options?.search && options.search.trim() !== "") {
      const s = options.search.trim().toLowerCase();
      mapped = mapped.filter((b) => b.category?.name?.toLowerCase().includes(s));
    }

    const total = mapped.length;
    const totalPages = Math.ceil(total / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginatedData = mapped.slice(startIndex, startIndex + limit);

    let stats: BudgetStats | undefined;
    if (options?.includeStats !== false) {
      // Full-scope stats (all budgets of the account, not just the page).
      const totalLimit = sumMoney(mapped.map((b) => Number(b.limit) || 0));
      const totalSpent = sumMoney(mapped.map((b) => Number(b.spent) || 0));
      const exceededCount = mapped.filter(
        (b) => (Number(b.spent) || 0) > (Number(b.limit) || 0)
      ).length;

      stats = {
        totalLimit,
        totalSpent,
        remaining: Math.max(0, roundMoney(totalLimit - totalSpent)),
        exceededCount,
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

  async update(budgetId: string, data: Partial<Budget>, scopeAccountId?: string): Promise<Budget> {
    if (scopeAccountId || data.accountId) {
      const [existing] = (await db
        .select()
        .from(budgets)
        .where(eq(budgets.id, budgetId))) as Budget[];
      const expected = scopeAccountId ?? data.accountId;
      if (existing && expected && !isRecordInAccount(existing.accountId, expected)) {
        throw new Error("BUDGET_ACCOUNT_MISMATCH");
      }
    }
    const results = await db
      .update(budgets)
      .set({
        ...data,
        ...(data.limit !== undefined ? { limit: roundMoney(Number(data.limit) || 0) } : {}),
        ...(data.spent !== undefined ? { spent: roundMoney(Number(data.spent) || 0) } : {}),
        ...syncTouch(budgets),
      } as any)
      .where(eq(budgets.id, budgetId))
      .returning();
    const updated = results[0] as Budget;
    if (updated) {
      await enqueueSyncEvent("budgets", updated.id, "update", updated as any);
      await this.recomputeSpentForAccount(updated.accountId).catch(() => undefined);
      return (await this.getByIdInternal(updated.id)) ?? updated;
    }
    return updated;
  },

  async getByIdInternal(budgetId: string): Promise<Budget | null> {
    const [row] = (await db.select().from(budgets).where(eq(budgets.id, budgetId))) as Budget[];
    return row || null;
  },

  async delete(budgetId: string, scopeAccountId?: string): Promise<void> {
    const [existing] = (await db
      .select()
      .from(budgets)
      .where(eq(budgets.id, budgetId))) as Budget[];
    if (scopeAccountId && existing && !isRecordInAccount(existing.accountId, scopeAccountId)) {
      throw new Error("BUDGET_ACCOUNT_MISMATCH");
    }
    await db.delete(budgets).where(eq(budgets.id, budgetId));
    await enqueueSyncEvent("budgets", budgetId, "delete", {
      ...(existing ? (existing as any) : { id: budgetId }),
      deletedAt: new Date().toISOString(),
    });
  },

  /**
   * Recomputes `spent` + derived status for every budget of an account
   * from its expense transactions (account/category/period/currency).
   * Only changed rows are written (and enqueued). Called after every
   * transaction mutation so budgets never go stale.
   */
  async recomputeSpentForAccount(accountId: string): Promise<void> {
    const [account] = (await db.select().from(accounts).where(eq(accounts.id, accountId))) as any[];
    if (!account) return;

    const accountBudgets = (await db
      .select()
      .from(budgets)
      .where(eq(budgets.accountId, accountId))) as Budget[];
    if (accountBudgets.length === 0) return;

    const txs = (await db
      .select()
      .from(transactions)
      .where(eq(transactions.accountId, accountId))) as any[];

    for (const budget of accountBudgets) {
      const spent = computeBudgetSpent(txs, budget, account.currency);
      const status = deriveBudgetStatus(spent, budget);
      if (roundMoney(Number(budget.spent) || 0) === spent && budget.status === status) {
        continue;
      }
      const [updated] = await db
        .update(budgets)
        .set({
          spent,
          status,
          updatedAt: new Date(),
          syncStatus: "pending",
          version: (budget.version ?? 1) + 1,
        } as any)
        .where(eq(budgets.id, budget.id))
        .returning();
      if (updated) {
        await enqueueSyncEvent("budgets", budget.id, "update", updated as any);
      }
    }
  },
};
