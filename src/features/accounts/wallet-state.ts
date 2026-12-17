// Pure wallet-stack state (UI Polish Phase 2): separates account DATA
// availability from animation state so transient query emptiness can never
// make loaded wallets disappear.

export type WalletUiState = "loading" | "data" | "empty";

export interface WalletStateInput {
  /** Query pending (no data yet for current key). */
  isPending: boolean;
  /** A user id is known (store hydrated enough to query accounts). */
  hasUser: boolean;
  /** Accounts in the current query result. */
  accountsCount: number;
  /** A previous non-empty snapshot exists (stabilized data). */
  hasSnapshot: boolean;
}

export function resolveWalletUiState(input: WalletStateInput): WalletUiState {
  if (input.accountsCount > 0 || input.hasSnapshot) return "data";
  if (input.isPending || !input.hasUser) return "loading";
  return "empty";
}

/** Index of the active account, clamped into range. */
export function walletCurrentIndex(
  accountsCount: number,
  currentId?: string | null,
  ids: string[] = []
): number {
  if (accountsCount <= 0) return 0;
  const idx = currentId ? ids.indexOf(currentId) : -1;
  if (idx < 0) return 0;
  return Math.min(idx, accountsCount - 1);
}

/** Visible relative positions: previous, front, next, next-next. */
export function walletVisibleRels(accountsCount: number, currentIndex: number): number[] {
  const rels: number[] = [];
  for (const rel of [-1, 0, 1, 2]) {
    const i = currentIndex + rel;
    if (i >= 0 && i < accountsCount) rels.push(rel);
  }
  return rels;
}

/** Next index for a swipe direction, clamped (no wrap). */
export function walletSwipeTarget(
  accountsCount: number,
  currentIndex: number,
  dir: 1 | -1
): number | null {
  const next = currentIndex + dir;
  if (next < 0 || next >= accountsCount) return null;
  return next;
}
