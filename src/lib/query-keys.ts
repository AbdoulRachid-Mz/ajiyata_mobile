/**
 * Central React Query key builders (Phase D: account scoping).
 *
 * Every account-owned query key embeds the accountId (and the accounts
 * list embeds the userId) so caches can never leak across accounts/users
 * and invalidation can target exactly one account scope.
 */
export const queryKeys = {
  accounts: (userId: string, options?: unknown) => ["accounts", userId, options] as const,
  transactions: (accountId: string, options?: unknown) =>
    ["transactions", accountId, options] as const,
  transactionDetail: (transactionId: string, options?: unknown) =>
    ["transactions", "detail", transactionId, options] as const,
  recentTransactions: (accountId: string, limit = 5) =>
    ["transactions", "recent", accountId, limit] as const,
  budgets: (accountId: string, options?: unknown) => ["budgets", accountId, options] as const,
  savingGoals: (accountId: string, options?: unknown) =>
    ["saving-goals", accountId, options] as const,
  savingGoalDetail: (goalId: string, options?: unknown) =>
    ["saving-goals", "detail", goalId, options] as const,
  categories: (accountId: string, userId?: string | null) =>
    ["categories", accountId, userId ?? null] as const,
};

/** Root prefixes invalidated when the current account changes. */
export const ACCOUNT_SCOPED_ROOTS = [
  ["accounts"],
  ["transactions"],
  ["budgets"],
  ["saving-goals"],
  ["categories"],
  ["transfers"],
] as const;

/**
 * Centralized derived-data invalidation after any financial mutation
 * (transaction, transfer, saving goal contribution/withdrawal, category
 * reassignment, account edit).
 */
export async function invalidateFinancialCaches(
  queryClient: { invalidateQueries: (opts: { queryKey: readonly unknown[] }) => Promise<void> },
  accountId?: string | null,
  userId?: string | null
): Promise<void> {
  const tasks: Array<Promise<void>> = [];
  if (userId) {
    tasks.push(queryClient.invalidateQueries({ queryKey: ["accounts", userId] }));
  } else {
    tasks.push(queryClient.invalidateQueries({ queryKey: ["accounts"] }));
  }
  if (accountId) {
    tasks.push(queryClient.invalidateQueries({ queryKey: ["transactions", accountId] }));
    tasks.push(queryClient.invalidateQueries({ queryKey: ["transactions", "recent", accountId] }));
    tasks.push(queryClient.invalidateQueries({ queryKey: ["budgets", accountId] }));
    tasks.push(queryClient.invalidateQueries({ queryKey: ["saving-goals", accountId] }));
    tasks.push(queryClient.invalidateQueries({ queryKey: ["categories", accountId] }));
    tasks.push(queryClient.invalidateQueries({ queryKey: ["transfers", accountId] }));
  } else {
    for (const root of ACCOUNT_SCOPED_ROOTS) {
      tasks.push(queryClient.invalidateQueries({ queryKey: root }));
    }
  }
  await Promise.all(tasks);
}
