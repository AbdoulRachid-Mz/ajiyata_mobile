// Pure filtering rules for widget snapshot refresh triggers.

/** Query roots that can change what the widgets derive from SQLite. */
export const WIDGET_RELEVANT_QUERY_ROOTS = [
  "accounts",
  "transactions",
  "transfers",
  "budgets",
  "saving-goals",
  "categories",
  "user",
] as const;

const RELEVANT_ROOTS = new Set<string>(WIDGET_RELEVANT_QUERY_ROOTS);

export interface WidgetCacheEventLike {
  type?: string | null;
  /** TanStack Query cache events carry the query under `query.queryKey`. */
  query?: { queryKey?: readonly unknown[] | null } | null;
  /** Accepted too so small test doubles stay simple. */
  queryKey?: readonly unknown[] | null;
}

export function isWidgetRelevantQueryKey(queryKey: readonly unknown[] | null | undefined): boolean {
  if (!Array.isArray(queryKey) || queryKey.length === 0) return false;
  const root = queryKey[0];
  return typeof root === "string" && RELEVANT_ROOTS.has(root);
}

export function shouldRefreshWidgetForCacheEvent(
  event: WidgetCacheEventLike | null | undefined
): boolean {
  if (!event) return false;
  if (event.type !== "added" && event.type !== "updated") return false;
  return isWidgetRelevantQueryKey(event.query?.queryKey ?? event.queryKey);
}

/** Coalesces bursts of relevant cache updates into one SQLite rebuild. */
export const WIDGET_SNAPSHOT_DEBOUNCE_MS = 500;

/**
 * Pure helpers describing what a widget snapshot task must do, so identity
 * transitions and stale-task handling can be unit-tested without the native
 * module, SQLite or React.
 */

/** True when the requested owner is still the active store user. */
export function isOwnerCurrent(ownerId: string | null, currentUserId: string | null): boolean {
  return !!ownerId && ownerId === currentUserId;
}

/** A task is superseded when a newer task was requested in the meantime. */
export function isSupersededTask(taskId: number, latestTaskId: number): boolean {
  return taskId !== latestTaskId;
}

export interface WidgetSnapshotSyncPlan {
  /** Remove the persisted native snapshot before (re)building. */
  clearNative: boolean;
  /** Rebuild from the current SQLite data for the requested owner. */
  rebuild: boolean;
}

/**
 * Plan a snapshot task against the last owner known to the native layer.
 * Without an owner the snapshot must be cleared; with a changed owner the
 * previous snapshot is cleared first so a failed rebuild leaves widgets
 * empty rather than stale for another account.
 */
export function planWidgetSnapshotSync(input: {
  ownerId: string | null;
  lastNativeOwnerId: string | null;
}): WidgetSnapshotSyncPlan {
  if (!input.ownerId) return { clearNative: true, rebuild: false };
  if (input.lastNativeOwnerId !== input.ownerId) {
    return { clearNative: true, rebuild: true };
  }
  return { clearNative: false, rebuild: true };
}
