/**
 * Pure account-scope helpers (Phase D), independent from the database so
 * the isolation rules can be unit-tested under Node.
 */

export interface AccountLike {
  id: string;
  userId: string;
  isActive?: boolean | null;
}

export interface AccountOwnedRecord {
  accountId?: string | null;
}

/**
 * Picks the account to hydrate as current for a user:
 * 1) the persisted selection, if it still belongs to this user's accounts;
 * 2) the active account;
 * 3) the first account.
 * Returns null when the user has no account.
 */
export function pickSelectedAccount<T extends AccountLike>(
  accounts: T[],
  selectedAccountId: string | null | undefined
): T | null {
  if (accounts.length === 0) return null;
  if (selectedAccountId) {
    const selected = accounts.find((a) => a.id === selectedAccountId);
    if (selected) return selected;
  }
  return accounts.find((a) => a.isActive) ?? accounts[0];
}

/** True when the account belongs to the given user. */
export function isAccountOwnedBy(
  account: AccountLike | null | undefined,
  userId: string | null | undefined
): boolean {
  return !!account && !!userId && account.userId === userId;
}

/**
 * Scope guard for account-owned records: both ids must be present and
 * equal. Used before update/delete so a record from another account can
 * never be mutated through the wrong account scope.
 */
export function isRecordInAccount(
  recordAccountId: string | null | undefined,
  accountId: string | null | undefined
): boolean {
  return !!recordAccountId && !!accountId && recordAccountId === accountId;
}

/** Keeps only the records of one account (defense in depth over SQL scoping). */
export function filterByAccountId<T extends AccountOwnedRecord>(
  records: T[],
  accountId: string
): T[] {
  if (!accountId) return [];
  return records.filter((r) => r.accountId === accountId);
}
