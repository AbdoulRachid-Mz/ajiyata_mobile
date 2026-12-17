import { db } from "@/db";
import { accounts, budgets, categories, transactions } from "@/db/schema";
import type { NewCategory, Category } from "@/types";
import { and, eq, or } from "drizzle-orm";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { generateUUID } from "@/utils/uuid";
import {
  canTransitionScope,
  categoryScopeOf,
  findDuplicateCategory,
  filterVisibleCategories,
  normalizeCategoryName,
  planCategoryRemoval,
  type CategoryScope,
} from "./category-scope";

async function fetchVisibleRows(accountId: string, userId?: string | null): Promise<Category[]> {
  const whereClause = userId
    ? or(
        eq(categories.accountId, accountId),
        and(eq(categories.scope, "user"), eq(categories.userId, userId))
      )
    : eq(categories.accountId, accountId);
  return (await db.select().from(categories).where(whereClause)) as Category[];
}

function assertCanMutate(existing: Category, scopeAccountId?: string): void {
  if (!scopeAccountId) return;
  // User-scope categories are shared across the owner's accounts: the
  // origin accountId must not block mutations from another owned account.
  if (categoryScopeOf(existing) === "user") return;
  if (existing.accountId !== scopeAccountId) {
    throw new Error("CATEGORY_ACCOUNT_MISMATCH");
  }
}

export type CategoryRemovalResult = {
  mode: "deleted" | "disabled" | "reassigned-deleted";
  fallbackCategoryId?: string;
};

export const categoryRepository = {
  async create(newCategory: NewCategory): Promise<Category> {
    const scope = (newCategory.scope as CategoryScope) || "account";

    let userId = newCategory.userId ?? null;
    if (scope === "user" && !userId) {
      const [account] = (await db
        .select()
        .from(accounts)
        .where(eq(accounts.id, newCategory.accountId))) as any[];
      userId = account?.userId ?? null;
      if (!userId) throw new Error("CATEGORY_USER_ID_REQUIRED");
    }

    const visible = await fetchVisibleRows(newCategory.accountId, userId);
    const duplicate = findDuplicateCategory(visible, {
      scope,
      userId,
      accountId: newCategory.accountId,
      name: newCategory.name,
      type: newCategory.type,
    });
    if (duplicate) {
      throw new Error("CATEGORY_DUPLICATE");
    }

    const now = new Date();
    const toInsert: NewCategory = {
      ...newCategory,
      id: newCategory.id || generateUUID(),
      scope: scope as any,
      userId,
      stableKey: newCategory.stableKey ?? null,
      isActive: newCategory.isActive ?? true,
      createdAt: newCategory.createdAt ?? now,
      updatedAt: now,
      syncStatus: "pending",
    } as NewCategory;

    const results = await db
      .insert(categories)
      .values(toInsert as any)
      .returning();
    const created = results[0] as Category;
    await enqueueSyncEvent("categories", created.id, "create", created as any);
    return created;
  },

  async getAllForAccount(accountId: string, userId?: string | null): Promise<Category[]> {
    const rows = await fetchVisibleRows(accountId, userId);
    return filterVisibleCategories(rows, accountId, userId, { activeOnly: true });
  },

  /** Management screen load: visible categories including disabled ones. */
  async getAllIncludingInactive(accountId: string, userId?: string | null): Promise<Category[]> {
    const rows = await fetchVisibleRows(accountId, userId);
    return filterVisibleCategories(rows, accountId, userId, { activeOnly: false });
  },

  async getByType(
    accountId: string,
    type: "income" | "expense",
    userId?: string | null
  ): Promise<Category[]> {
    const rows = await this.getAllForAccount(accountId, userId);
    return rows.filter((c) => c.type === type);
  },

  async getById(categoryId: string): Promise<Category | null> {
    const [category] = await db.select().from(categories).where(eq(categories.id, categoryId));
    return category || null;
  },

  async update(
    categoryId: string,
    updates: Partial<Category>,
    scopeAccountId?: string
  ): Promise<Category> {
    const existing = await this.getById(categoryId);
    if (!existing) throw new Error("CATEGORY_NOT_FOUND");
    assertCanMutate(existing, scopeAccountId);

    if (categoryScopeOf(existing) === "system") {
      const nameChanged =
        updates.name !== undefined &&
        normalizeCategoryName(updates.name) !== normalizeCategoryName(existing.name);
      const typeChanged = updates.type !== undefined && updates.type !== existing.type;
      const scopeChanged = updates.scope !== undefined && updates.scope !== existing.scope;
      if (nameChanged || typeChanged || scopeChanged) {
        throw new Error("SYSTEM_CATEGORY_IMMUTABLE");
      }
    }

    if (updates.name !== undefined || updates.type !== undefined) {
      const visible = await fetchVisibleRows(existing.accountId, existing.userId);
      const duplicate = findDuplicateCategory(visible, {
        scope: categoryScopeOf(existing),
        userId: existing.userId,
        accountId: existing.accountId,
        name: updates.name ?? existing.name,
        type: updates.type ?? existing.type,
        excludeId: existing.id,
      });
      if (duplicate) throw new Error("CATEGORY_DUPLICATE");
    }

    const [updated] = await db
      .update(categories)
      .set({
        ...updates,
        updatedAt: new Date(),
        version: (existing.version ?? 1) + 1,
        syncStatus: "pending",
      } as any)
      .where(eq(categories.id, categoryId))
      .returning();
    const result = updated as Category;
    await enqueueSyncEvent("categories", result.id, "update", result as any);
    return result;
  },

  async setActive(
    categoryId: string,
    isActive: boolean,
    scopeAccountId?: string
  ): Promise<Category> {
    return this.update(categoryId, { isActive } as Partial<Category>, scopeAccountId);
  },

  async changeScope(
    categoryId: string,
    toScope: CategoryScope,
    context: { userId?: string | null; scopeAccountId?: string }
  ): Promise<Category> {
    const existing = await this.getById(categoryId);
    if (!existing) throw new Error("CATEGORY_NOT_FOUND");
    assertCanMutate(existing, context.scopeAccountId);

    const transition = canTransitionScope(categoryScopeOf(existing), toScope, {
      userId: context.userId,
    });
    if (!transition.ok) {
      throw new Error(transition.reason || "INVALID_SCOPE_TRANSITION");
    }

    return this.update(
      categoryId,
      {
        scope: toScope,
        userId: toScope === "user" ? context.userId : null,
      } as Partial<Category>,
      context.scopeAccountId
    );
  },

  async countReferences(categoryId: string): Promise<{ transactions: number; budgets: number }> {
    const txRows = (await db
      .select({ id: transactions.id })
      .from(transactions)
      .where(eq(transactions.categoryId, categoryId))) as any[];
    const budgetRows = (await db
      .select({ id: budgets.id })
      .from(budgets)
      .where(eq(budgets.categoryId, categoryId))) as any[];
    return { transactions: txRows.length, budgets: budgetRows.length };
  },

  /**
   * Safe removal (Phase E): referenced categories are never hard-deleted.
   * - unreferenced -> hard delete (+ tombstone sync event)
   * - referenced + valid fallback -> reassign children, then hard delete
   * - referenced without valid fallback -> disable (hidden, history kept)
   * - system categories -> disable only (they are seeded data)
   */
  async remove(
    categoryId: string,
    scopeAccountId?: string,
    fallbackCategoryId?: string | null
  ): Promise<CategoryRemovalResult> {
    const existing = await this.getById(categoryId);
    if (!existing) throw new Error("CATEGORY_NOT_FOUND");
    assertCanMutate(existing, scopeAccountId);

    if (categoryScopeOf(existing) === "system") {
      await this.setActive(categoryId, false, scopeAccountId);
      return { mode: "disabled" };
    }

    const refs = await this.countReferences(categoryId);
    let fallbackType: string | null = null;
    if (fallbackCategoryId) {
      const fallback = await this.getById(fallbackCategoryId);
      fallbackType = fallback?.type ?? null;
    }

    const plan = planCategoryRemoval({
      transactionRefs: refs.transactions,
      budgetRefs: refs.budgets,
      fallbackCategoryId,
      fallbackType,
      categoryType: existing.type,
      categoryId,
    });

    if (plan.mode === "reassign-then-delete") {
      // Capture exact IDs BEFORE reassignment so we only enqueue moved rows.
      const txIdsToMove = (
        (await db
          .select({ id: transactions.id })
          .from(transactions)
          .where(eq(transactions.categoryId, categoryId))) as Array<{ id: string }>
      ).map((r) => r.id);

      const budgetsToMove = (await db
        .select({ id: budgets.id, accountId: budgets.accountId })
        .from(budgets)
        .where(eq(budgets.categoryId, categoryId))) as Array<{ id: string; accountId: string }>;

      const now = new Date();
      if (txIdsToMove.length > 0) {
        await db
          .update(transactions)
          .set({
            categoryId: plan.fallbackCategoryId,
            updatedAt: now,
            syncStatus: "pending",
          } as any)
          .where(eq(transactions.categoryId, categoryId));
        for (const txId of txIdsToMove) {
          const [moved] = (await db
            .select()
            .from(transactions)
            .where(eq(transactions.id, txId))) as any[];
          if (moved) {
            await enqueueSyncEvent("transactions", moved.id, "update", moved);
          }
        }
      }

      if (budgetsToMove.length > 0) {
        await db
          .update(budgets)
          .set({
            categoryId: plan.fallbackCategoryId,
            updatedAt: now,
            syncStatus: "pending",
          } as any)
          .where(eq(budgets.categoryId, categoryId));
        for (const b of budgetsToMove) {
          const [moved] = (await db.select().from(budgets).where(eq(budgets.id, b.id))) as any[];
          if (moved) {
            await enqueueSyncEvent("budgets", moved.id, "update", moved);
          }
        }
        const affectedAccounts = new Set(budgetsToMove.map((b) => b.accountId));
        const { budgetRepository } = await import("@/features/budgets/repositories");
        for (const accId of affectedAccounts) {
          await budgetRepository.recomputeSpentForAccount(accId).catch(() => undefined);
        }
      }
    }

    if (plan.mode === "disable") {
      await this.setActive(categoryId, false, scopeAccountId);
      return { mode: "disabled" };
    }

    await db.delete(categories).where(eq(categories.id, categoryId));
    await enqueueSyncEvent("categories", categoryId, "delete", {
      ...(existing as any),
      deletedAt: new Date().toISOString(),
    });
    return plan.mode === "reassign-then-delete"
      ? { mode: "reassigned-deleted", fallbackCategoryId: plan.fallbackCategoryId }
      : { mode: "deleted" };
  },
};
