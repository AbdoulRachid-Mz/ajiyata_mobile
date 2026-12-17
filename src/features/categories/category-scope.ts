/**
 * Pure hybrid-category rules (Phase E), independent from the database so
 * visibility, duplicate, scope-transition, removal and seeding decisions
 * can be unit-tested under Node.
 *
 * Scopes:
 * - system: seeded per account with a stable i18n key; labels resolve by
 *   key at display time (the persisted name is only a canonical fallback).
 * - user: owned by a user, visible on every account of that user.
 * - account: visible only on its own account.
 */

export type CategoryScope = "system" | "user" | "account";
export type CategoryType = "income" | "expense";

export interface CategoryLike {
  id: string;
  accountId: string;
  scope?: CategoryScope | string | null;
  stableKey?: string | null;
  userId?: string | null;
  name: string;
  type: CategoryType | string;
  isActive?: boolean | null;
}

export function normalizeCategoryName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function categoryScopeOf(category: CategoryLike): CategoryScope {
  const scope = category.scope;
  return scope === "system" || scope === "user" ? scope : "account";
}

/** True when the category is visible on the given account for the given user. */
export function isCategoryVisibleToAccount(
  category: CategoryLike,
  accountId: string,
  userId?: string | null
): boolean {
  if (!accountId) return false;
  const scope = categoryScopeOf(category);
  if (scope === "user") {
    return !!userId && category.userId === userId;
  }
  // system rows are seeded per account; account rows are local to accountId.
  return category.accountId === accountId;
}

export function filterVisibleCategories<T extends CategoryLike>(
  categories: T[],
  accountId: string,
  userId?: string | null,
  options?: { activeOnly?: boolean }
): T[] {
  return categories.filter((c) => {
    if (!isCategoryVisibleToAccount(c, accountId, userId)) return false;
    if (options?.activeOnly && c.isActive === false) return false;
    return true;
  });
}

export interface CategoryCandidate {
  scope?: CategoryScope | string | null;
  userId?: string | null;
  accountId?: string;
  name: string;
  type: CategoryType | string;
  excludeId?: string;
}

/**
 * Duplicate = same type and same normalized name among categories visible
 * to the candidate's scope (own account rows, plus the owner's user rows
 * for user scope). Inactive rows do not block creation.
 */
export function findDuplicateCategory<T extends CategoryLike>(
  existing: T[],
  candidate: CategoryCandidate
): T | null {
  const normalized = normalizeCategoryName(candidate.name);
  const scope = (candidate.scope as CategoryScope) || "account";

  for (const category of existing) {
    if (candidate.excludeId && category.id === candidate.excludeId) continue;
    if (category.isActive === false) continue;
    if (category.type !== candidate.type) continue;
    if (normalizeCategoryName(category.name) !== normalized) continue;

    if (scope === "user") {
      const categoryScope = categoryScopeOf(category);
      const sameUser =
        categoryScope === "user" && !!candidate.userId && category.userId === candidate.userId;
      const sameAccount = category.accountId === candidate.accountId;
      if (sameUser || sameAccount) return category;
    } else if (category.accountId === candidate.accountId) {
      return category;
    }
  }
  return null;
}

/**
 * Display label: system categories resolve their stableKey translation at
 * display time (falling back to the persisted canonical name when the
 * translation is missing); user/account categories show their own name.
 */
export function resolveCategoryLabel(
  category: Pick<CategoryLike, "name" | "scope" | "stableKey">,
  t: (key: string) => string
): string {
  if (categoryScopeOf(category as CategoryLike) === "system" && category.stableKey) {
    const translated = t(category.stableKey);
    if (translated && translated !== category.stableKey) return translated;
  }
  return category.name;
}

export interface ScopeTransitionResult {
  ok: boolean;
  reason?: "SYSTEM_IMMUTABLE" | "SAME_SCOPE" | "USER_ID_REQUIRED";
}

/**
 * Allowed transitions: account <-> user. System categories are immutable
 * in scope (and identity fields are guarded separately in the repository).
 */
export function canTransitionScope(
  from: CategoryScope | string | null | undefined,
  to: CategoryScope,
  context: { userId?: string | null }
): ScopeTransitionResult {
  const current: CategoryScope = from === "system" || from === "user" ? from : "account";
  if (current === "system") return { ok: false, reason: "SYSTEM_IMMUTABLE" };
  if (to === "system") return { ok: false, reason: "SYSTEM_IMMUTABLE" };
  if (current === to) return { ok: false, reason: "SAME_SCOPE" };
  if (to === "user" && !context.userId) return { ok: false, reason: "USER_ID_REQUIRED" };
  return { ok: true };
}

export interface CategoryRemovalInput {
  transactionRefs: number;
  budgetRefs: number;
  /** Optional replacement category (must match type and not be the category itself). */
  fallbackCategoryId?: string | null;
  fallbackType?: CategoryType | string | null;
  categoryType?: CategoryType | string | null;
  categoryId?: string;
}

export type CategoryRemovalPlan =
  | { mode: "delete" }
  | { mode: "disable"; reason: "REFERENCED" }
  | { mode: "reassign-then-delete"; fallbackCategoryId: string }
  | { mode: "disable"; reason: "INVALID_FALLBACK" };

/**
 * Safe removal: a referenced category is never hard-deleted (history must
 * survive). With a valid same-type fallback it reassigns then deletes,
 * otherwise it disables the category (hidden from pickers, kept for joins).
 */
export function planCategoryRemoval(input: CategoryRemovalInput): CategoryRemovalPlan {
  const referenced = input.transactionRefs > 0 || input.budgetRefs > 0;
  if (!referenced) return { mode: "delete" };

  const fallback = input.fallbackCategoryId;
  const fallbackValid =
    !!fallback &&
    fallback !== input.categoryId &&
    (!input.categoryType || !input.fallbackType || input.fallbackType === input.categoryType);

  if (fallbackValid) return { mode: "reassign-then-delete", fallbackCategoryId: fallback };
  if (fallback) return { mode: "disable", reason: "INVALID_FALLBACK" };
  return { mode: "disable", reason: "REFERENCED" };
}

/** Idempotent seeding plan: defaults whose stableKey is not already present. */
export function planMissingSystemCategories<T extends { translationKey: string }>(
  existingStableKeys: Iterable<string | null | undefined>,
  defaults: T[]
): T[] {
  const present = new Set<string>();
  for (const key of existingStableKeys) {
    if (key) present.add(key);
  }
  return defaults.filter((d) => !present.has(d.translationKey));
}
