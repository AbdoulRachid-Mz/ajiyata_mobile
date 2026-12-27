import { resolvePage } from "@/lib/pagination";
import { db } from "@/db";
import {
  accounts,
  attachments,
  budgets,
  categories,
  savingGoalEntries,
  savingGoals,
  transactions,
  transfers,
} from "@/db/schema";
import type {
  Account,
  AccountQueryResult,
  AccountStats,
  GetAllAccountsOptions,
  NewAccount,
} from "@/types";
import { and, eq, ne, or } from "drizzle-orm";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { syncTouch } from "@/features/sync/touch";
import { seedSystemCategoriesForAccount } from "@/features/categories/seeding";
import { isAccountOwnedBy } from "./account-scope";
import { roundMoney, sumMoney } from "@/lib/finance/money";

export const accountRepository = {
  async create(newAccount: NewAccount): Promise<Account> {
    const [created] = await db.insert(accounts).values(newAccount).returning();
    const result = created as Account;
    await enqueueSyncEvent("accounts", result.id, "create", result as any);
    // Hybrid categories (Phase E): every new account gets its system
    // categories seeded idempotently (previously only onboarding did).
    try {
      const seedDomain =
        result.type === "business" || result.type === "family" ? result.type : "personal";
      await seedSystemCategoriesForAccount(result.id, seedDomain, result.deviceId);
    } catch (error) {
      console.warn("Failed to seed system categories for new account", error);
    }
    return result;
  },

  async getAllForUser(userId: string, options?: GetAllAccountsOptions): Promise<Account[]> {
    const res = await this.getPaginatedForUser(userId, options);
    return res.data;
  },

  async getPaginatedForUser(
    userId: string,
    options?: GetAllAccountsOptions
  ): Promise<AccountQueryResult> {
    const { page, limit } = resolvePage(options);

    const conditions = [eq(accounts.userId, userId)];

    if (options?.type) {
      conditions.push(eq(accounts.type, options.type as typeof accounts.type._.data));
    }

    const all = (await db
      .select()
      .from(accounts)
      .where(and(...conditions))) as Account[];

    const total = all.length;
    const totalPages = Math.ceil(total / limit) || 1;
    const startIndex = (page - 1) * limit;
    const paginatedData = all.slice(startIndex, startIndex + limit);

    let stats: AccountStats | undefined;
    if (options?.includeStats !== false) {
      // Available balance is maintained per account in accounts.balance
      // (initial + income - expense + transferNet - internalSavingsNet).
      const availableBalance = sumMoney(all.map((a) => Number(a.balance) || 0));

      const goalRows = (await db
        .select({ currentAmount: savingGoals.currentAmount })
        .from(savingGoals)
        .innerJoin(accounts, eq(savingGoals.accountId, accounts.id))
        .where(eq(accounts.userId, userId))) as Array<{ currentAmount: number }>;
      const lockedSavings = sumMoney(goalRows.map((g) => Number(g.currentAmount) || 0));

      stats = {
        totalBalance: availableBalance,
        activeAccountsCount: total,
        lockedSavings,
        totalWealth: roundMoney(availableBalance + lockedSavings),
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

  async getById(accountId: string): Promise<Account | null> {
    const [account] = (await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, accountId))) as Account[];
    return account || null;
  },

  async update(accountId: string, updates: Partial<Account>): Promise<Account | null> {
    const [updated] = await db
      .update(accounts)
      .set({ ...updates, ...syncTouch(accounts) } as any)
      .where(eq(accounts.id, accountId))
      .returning();
    const result = updated as Account | null;
    if (result) {
      await enqueueSyncEvent("accounts", result.id, "update", result as any);
    }
    return result;
  },

  /**
   * Secure scoped deletion (Phase D): only the given user's account and
   * its own children are removed. Tombstone (delete) sync events are
   * enqueued for every child row and the account itself BEFORE the local
   * rows are deleted, so deletions propagate to other devices on sync.
   * Throws when the account does not belong to the user.
   */
  async deleteScoped(accountId: string, userId: string): Promise<Account> {
    const [account] = (await db
      .select()
      .from(accounts)
      .where(eq(accounts.id, accountId))) as Account[];
    if (!isAccountOwnedBy(account, userId)) {
      throw new Error("ACCOUNT_NOT_OWNED");
    }

    // Preserve shared USER-scoped categories by reassigning their origin
    // accountId to another account owned by the user (if one exists).
    const otherAccounts = (await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.userId, userId), ne(accounts.id, accountId)))) as Account[];
    const fallbackAccount = otherAccounts.find((a) => a.isActive) ?? otherAccounts[0] ?? null;

    if (fallbackAccount) {
      const userCats = (await db
        .select()
        .from(categories)
        .where(and(eq(categories.accountId, accountId), eq(categories.scope, "user")))) as any[];
      for (const cat of userCats) {
        const [reassigned] = await db
          .update(categories)
          .set({
            accountId: fallbackAccount.id,
            updatedAt: new Date(),
            version: (cat.version ?? 1) + 1,
            syncStatus: "pending",
          } as any)
          .where(eq(categories.id, cat.id))
          .returning();
        if (reassigned) {
          await enqueueSyncEvent("categories", cat.id, "update", reassigned as any);
        }
      }
    }

    const childQueries: Array<{ entity: string; table: any; where: any }> = [
      { entity: "attachments", table: attachments, where: eq(attachments.accountId, accountId) },
      {
        entity: "savingGoalEntries",
        table: savingGoalEntries,
        where: eq(savingGoalEntries.accountId, accountId),
      },
      {
        entity: "transfers",
        table: transfers,
        where: or(
          eq(transfers.sourceAccountId, accountId),
          eq(transfers.destinationAccountId, accountId)
        ),
      },
      { entity: "transactions", table: transactions, where: eq(transactions.accountId, accountId) },
      { entity: "budgets", table: budgets, where: eq(budgets.accountId, accountId) },
      { entity: "savingGoals", table: savingGoals, where: eq(savingGoals.accountId, accountId) },
      {
        entity: "categories",
        table: categories,
        where: fallbackAccount
          ? and(eq(categories.accountId, accountId), ne(categories.scope, "user"))
          : eq(categories.accountId, accountId),
      },
    ];

    const nowIso = new Date().toISOString();
    for (const { entity, table, where } of childQueries) {
      const rows = (await db.select().from(table).where(where)) as any[];
      for (const row of rows) {
        await enqueueSyncEvent(entity, row.id, "delete", { ...row, deletedAt: nowIso });
      }
    }
    await enqueueSyncEvent("accounts", account.id, "delete", {
      ...(account as any),
      deletedAt: nowIso,
    });

    for (const { table, where } of childQueries) {
      await db.delete(table).where(where);
    }
    await db.delete(accounts).where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));

    return account;
  },
};
