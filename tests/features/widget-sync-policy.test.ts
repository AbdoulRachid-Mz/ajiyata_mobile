import test from "node:test";
import assert from "node:assert/strict";
import {
  WIDGET_RELEVANT_QUERY_ROOTS,
  isWidgetRelevantQueryKey,
  shouldRefreshWidgetForCacheEvent,
  planWidgetSnapshotSync,
  isOwnerCurrent,
  isSupersededTask,
  WIDGET_SNAPSHOT_DEBOUNCE_MS,
} from "@/features/widgets/widget-sync-policy";
import { invalidateFinancialCaches } from "@/lib/query-keys";

test("widget relevant query roots cover every root the widgets derive from", () => {
  for (const root of [
    "accounts",
    "transactions",
    "transfers",
    "budgets",
    "saving-goals",
    "categories",
  ]) {
    assert.ok((WIDGET_RELEVANT_QUERY_ROOTS as readonly string[]).includes(root));
  }
  assert.ok(WIDGET_SNAPSHOT_DEBOUNCE_MS > 0);
});

test("isWidgetRelevantQueryKey matches only the widget-relevant roots", () => {
  assert.equal(isWidgetRelevantQueryKey(["accounts", "user-1"]), true);
  assert.equal(isWidgetRelevantQueryKey(["accounts"]), true);
  assert.equal(isWidgetRelevantQueryKey(["transactions", "acc-1"]), true);
  assert.equal(isWidgetRelevantQueryKey(["budgets", "acc-1"]), true);
  assert.equal(isWidgetRelevantQueryKey(["saving-goals", "acc-1"]), true);
  assert.equal(isWidgetRelevantQueryKey(["categories", "acc-1"]), true);
  assert.equal(isWidgetRelevantQueryKey(["transfers", "acc-1"]), true);
  assert.equal(isWidgetRelevantQueryKey(["notifications"]), false);
  assert.equal(isWidgetRelevantQueryKey(["user"]), true);
  assert.equal(isWidgetRelevantQueryKey([]), false);
  assert.equal(isWidgetRelevantQueryKey(null), false);
  assert.equal(isWidgetRelevantQueryKey(undefined), false);
  assert.equal(isWidgetRelevantQueryKey(["accounts", 42]), true, "root match only");
});

test("shouldRefreshWidgetForCacheEvent only reacts to added/updated of relevant roots", () => {
  assert.equal(
    shouldRefreshWidgetForCacheEvent({ type: "added", query: { queryKey: ["accounts"] } }),
    true
  );
  assert.equal(
    shouldRefreshWidgetForCacheEvent({ type: "updated", queryKey: ["budgets", "acc-1"] }),
    true
  );
  assert.equal(
    shouldRefreshWidgetForCacheEvent({ type: "removed", query: { queryKey: ["accounts"] } }),
    false
  );
  assert.equal(
    shouldRefreshWidgetForCacheEvent({ type: "observerAdded", query: { queryKey: ["accounts"] } }),
    false
  );
  assert.equal(
    shouldRefreshWidgetForCacheEvent({ type: "added", query: { queryKey: ["notifications"] } }),
    false
  );
  assert.equal(shouldRefreshWidgetForCacheEvent(null), false);
  assert.equal(shouldRefreshWidgetForCacheEvent({}), false);
});

test("planWidgetSnapshotSync encodes identity transitions", () => {
  // No owner: the persisted snapshot must be removed.
  assert.deepEqual(planWidgetSnapshotSync({ ownerId: null, lastNativeOwnerId: null }), {
    clearNative: true,
    rebuild: false,
  });
  // Owner changed since the last native write: clear first, then rebuild.
  assert.deepEqual(planWidgetSnapshotSync({ ownerId: "u1", lastNativeOwnerId: null }), {
    clearNative: true,
    rebuild: true,
  });
  // Same owner: rebuild only.
  assert.deepEqual(planWidgetSnapshotSync({ ownerId: "u1", lastNativeOwnerId: "u1" }), {
    clearNative: false,
    rebuild: true,
  });
});

test("isOwnerCurrent verifies the active store identity", () => {
  assert.equal(isOwnerCurrent("u1", "u1"), true);
  assert.equal(isOwnerCurrent("u1", null), false);
  assert.equal(isOwnerCurrent("u1", "u2"), false);
  assert.equal(isOwnerCurrent(null, "u1"), false);
});

test("isSupersededTask detects queued tasks superseded by a newer task", () => {
  assert.equal(isSupersededTask(1, 2), true);
  assert.equal(isSupersededTask(2, 2), false);
  assert.equal(isSupersededTask(1, 1), false);
});

test("restore invalidates the query roots the widgets derive from", async () => {
  const invalidated: unknown[][] = [];
  const fakeQueryClient = {
    invalidateQueries: async (opts: { queryKey: readonly unknown[] }) => {
      invalidated.push(opts.queryKey as unknown[]);
    },
  };
  await invalidateFinancialCaches(fakeQueryClient as any, null, null);
  const roots = new Set(invalidated.map((key) => key[0]));
  for (const root of [
    "accounts",
    "transactions",
    "transfers",
    "budgets",
    "saving-goals",
    "categories",
  ]) {
    assert.ok(roots.has(root), `restore invalidation missing root ${root}`);
  }
});
