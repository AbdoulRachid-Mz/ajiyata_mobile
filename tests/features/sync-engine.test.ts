import test from "node:test";
import assert from "node:assert/strict";
import {
  computeBackoffMs,
  decideRemoteAction,
  isDueEntry,
  processOutbox,
  resolveRemoteDocId,
  toSyncPayload,
  type OutboxEntryLike,
  type OutboxStorePort,
} from "../../src/features/sync/sync-engine.ts";

const entry = (overrides: Partial<OutboxEntryLike> & { id: string }): OutboxEntryLike => ({
  entity: "transactions",
  entityId: "tx-1",
  op: "create",
  payload: { id: "tx-1" },
  version: 1,
  attempts: 0,
  status: "pending",
  ...overrides,
});

const createStore = () => {
  const done: string[] = [];
  const rescheduled: Array<{ id: string; next: Date; error: string }> = [];
  const dead: Array<{ id: string; error: string }> = [];
  const store: OutboxStorePort = {
    async markDone(id: string) {
      done.push(id);
    },
    async reschedule(id: string, next: Date, error: string) {
      rescheduled.push({ id, next, error });
    },
    async markDead(id: string, error: string) {
      dead.push({ id, error });
    },
  };
  return { store, done, rescheduled, dead };
};

test("computeBackoffMs grows exponentially and is capped", () => {
  assert.equal(computeBackoffMs(0), 1000);
  assert.equal(computeBackoffMs(1), 2000);
  assert.equal(computeBackoffMs(2), 4000);
  assert.equal(computeBackoffMs(30), 5 * 60 * 1000);
  assert.equal(computeBackoffMs(-1), 1000);
});

test("processOutbox pushes entries and marks them done", async () => {
  const { store, done } = createStore();
  const pushed: string[] = [];
  const pusher = {
    async push(e: OutboxEntryLike) {
      pushed.push(e.id);
    },
  };

  const result = await processOutbox(
    [entry({ id: "o1" }), entry({ id: "o2", entityId: "tx-2" })],
    pusher,
    store
  );

  assert.equal(result.pushed, 2);
  assert.equal(result.retried, 0);
  assert.deepEqual(pushed, ["o1", "o2"]);
  assert.deepEqual(done, ["o1", "o2"]);
});

test("processOutbox collapses duplicates keeping only the newest entry per record", async () => {
  const { store, done } = createStore();
  const pushedOps: string[] = [];
  const pusher = {
    async push(e: OutboxEntryLike) {
      pushedOps.push(e.op);
    },
  };

  const result = await processOutbox(
    [
      entry({ id: "o1", op: "create", version: 1 }),
      entry({ id: "o2", op: "update", version: 2 }),
      entry({ id: "o3", op: "delete", version: 3 }),
    ],
    pusher,
    store
  );

  assert.equal(result.collapsed, 2);
  assert.equal(result.pushed, 1);
  assert.deepEqual(pushedOps, ["delete"]);
  assert.deepEqual([...done].sort(), ["o1", "o2", "o3"]);
});

test("processOutbox reschedules failures with backoff before max attempts", async () => {
  const { store, rescheduled, dead } = createStore();
  const pusher = {
    async push() {
      throw new Error("network down");
    },
  };
  const now = new Date("2026-01-01T00:00:00.000Z");

  const result = await processOutbox([entry({ id: "o1", attempts: 0 })], pusher, store, {
    now,
    maxAttempts: 3,
  });

  assert.equal(result.retried, 1);
  assert.equal(result.deadLettered, 0);
  assert.equal(rescheduled.length, 1);
  assert.equal(rescheduled[0].next.getTime(), now.getTime() + 1000);
  assert.equal(rescheduled[0].error, "network down");
  assert.equal(dead.length, 0);
});

test("processOutbox dead-letters after max attempts", async () => {
  const { store, dead } = createStore();
  const pusher = {
    async push() {
      throw new Error("boom");
    },
  };

  const result = await processOutbox([entry({ id: "o1", attempts: 2 })], pusher, store, {
    maxAttempts: 3,
  });

  assert.equal(result.deadLettered, 1);
  assert.equal(dead.length, 1);
  assert.equal(dead[0].id, "o1");
});

test("processOutbox continues with other entries after a failure", async () => {
  const { store, done } = createStore();
  const pusher = {
    async push(e: OutboxEntryLike) {
      if (e.id === "o1") throw new Error("offline");
    },
  };

  const result = await processOutbox(
    [entry({ id: "o1" }), entry({ id: "o2", entityId: "tx-2" })],
    pusher,
    store
  );

  assert.equal(result.pushed, 1);
  assert.equal(result.retried, 1);
  assert.deepEqual(done, ["o2"]);
});

test("processOutbox is idempotent: re-processing a done batch pushes nothing new remotely", async () => {
  // Simulated remote keyed by entityId (merge-set semantics, like the Firestore adapter).
  const remote = new Map<string, unknown>();
  const applyToRemote = async (e: OutboxEntryLike) => {
    remote.set(e.entityId, e.payload);
  };
  const { store } = createStore();

  const batch = [entry({ id: "o1" })];
  await processOutbox(batch, { push: applyToRemote }, store);
  const afterFirst = new Map(remote);

  // Crash after remote write but before markDone -> entry replayed.
  await processOutbox(batch, { push: applyToRemote }, store);

  assert.deepEqual(remote, afterFirst);
  assert.equal(remote.size, 1);
});

test("processOutbox calls onPushed only after a successful push", async () => {
  const { store } = createStore();
  const settled: string[] = [];
  const pusher = {
    async push(e: OutboxEntryLike) {
      if (e.id === "bad") throw new Error("nope");
    },
  };

  await processOutbox(
    [entry({ id: "good" }), entry({ id: "bad", entityId: "tx-2" })],
    pusher,
    store,
    {
      onPushed: async (e) => {
        settled.push(e.id);
      },
    }
  );

  assert.deepEqual(settled, ["good"]);
});

test("isDueEntry respects status and nextAttemptAt", () => {
  const now = new Date("2026-01-01T12:00:00.000Z");
  assert.equal(isDueEntry(entry({ id: "o1" }), now), true);
  assert.equal(isDueEntry(entry({ id: "o1", status: "done" }), now), false);
  assert.equal(
    isDueEntry(entry({ id: "o1", nextAttemptAt: new Date("2026-01-01T13:00:00.000Z") }), now),
    false
  );
  assert.equal(
    isDueEntry(
      entry({ id: "o1", status: "failed", nextAttemptAt: new Date("2026-01-01T11:00:00.000Z") }),
      now
    ),
    true
  );
});

test("toSyncPayload serializes Dates to ISO strings", () => {
  const payload = toSyncPayload({
    id: "x",
    date: new Date("2026-01-15T00:00:00.000Z"),
    amount: 10,
  });
  assert.equal(payload.date, "2026-01-15T00:00:00.000Z");
  assert.equal(payload.amount, 10);
});

// --- decideRemoteAction ---

const rec = (overrides: Record<string, any>) => ({
  id: "r1",
  version: 1,
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  deletedAt: null,
  syncStatus: "synced",
  ...overrides,
});

test("decideRemoteAction inserts when there is no local row", () => {
  assert.equal(decideRemoteAction(null, rec({})), "insert");
  assert.equal(
    decideRemoteAction(null, rec({ deletedAt: new Date("2026-01-02T00:00:00.000Z") })),
    "skip"
  );
});

test("decideRemoteAction updates when remote version is higher", () => {
  const local = rec({ version: 1 });
  const remote = rec({ version: 2, updatedAt: new Date("2026-01-01T00:00:00.000Z") });
  assert.equal(decideRemoteAction(local, remote), "update");
});

test("decideRemoteAction updates on equal version with newer updatedAt", () => {
  const local = rec({ version: 2, updatedAt: new Date("2026-01-01T00:00:00.000Z") });
  const remote = rec({ version: 2, updatedAt: new Date("2026-01-02T00:00:00.000Z") });
  assert.equal(decideRemoteAction(local, remote), "update");
});

test("decideRemoteAction skips when local is newer or equal", () => {
  const local = rec({ version: 3, updatedAt: new Date("2026-01-03T00:00:00.000Z") });
  const remote = rec({ version: 2, updatedAt: new Date("2026-01-04T00:00:00.000Z") });
  assert.equal(decideRemoteAction(local, remote), "skip");
});

test("decideRemoteAction keeps newer local pending edits (conflict stays local)", () => {
  const local = rec({
    version: 1,
    updatedAt: new Date("2026-01-05T00:00:00.000Z"),
    syncStatus: "pending",
  });
  const remote = rec({ version: 9, updatedAt: new Date("2026-01-01T00:00:00.000Z") });
  assert.equal(decideRemoteAction(local, remote), "skip");
});

test("decideRemoteAction propagates remote tombstones", () => {
  const local = rec({ version: 1, updatedAt: new Date("2026-01-01T00:00:00.000Z") });
  const remote = rec({
    version: 2,
    updatedAt: new Date("2026-01-02T00:00:00.000Z"),
    deletedAt: new Date("2026-01-02T00:00:00.000Z"),
  });
  assert.equal(decideRemoteAction(local, remote), "delete-local");
});

test("decideRemoteAction does not delete a row with a newer local pending edit", () => {
  const local = rec({
    version: 1,
    updatedAt: new Date("2026-01-10T00:00:00.000Z"),
    syncStatus: "pending",
  });
  const remote = rec({
    version: 2,
    updatedAt: new Date("2026-01-02T00:00:00.000Z"),
    deletedAt: new Date("2026-01-02T00:00:00.000Z"),
  });
  assert.equal(decideRemoteAction(local, remote), "skip");
});

test("decideRemoteAction accepts ISO string timestamps", () => {
  const local = rec({ version: 1, updatedAt: "2026-01-01T00:00:00.000Z" });
  const remote = rec({ version: 1, updatedAt: "2026-01-02T00:00:00.000Z" });
  assert.equal(decideRemoteAction(local, remote), "update");
});

test("resolveRemoteDocId keys users by Firebase UID, everything else by local id", () => {
  // After a local data wipe the local UUID changes; the remote profile id must not.
  assert.equal(
    resolveRemoteDocId("users", "new-local-uuid", { firebaseUid: "firebase-uid-9" }),
    "firebase-uid-9"
  );
  assert.equal(
    resolveRemoteDocId("users", "new-local-uuid", { uid: "firebase-uid-9" }),
    "firebase-uid-9"
  );
  assert.equal(
    resolveRemoteDocId("users", "new-local-uuid", { userId: "firebase-uid-9" }),
    "firebase-uid-9"
  );
  assert.equal(resolveRemoteDocId("users", "new-local-uuid", {}), "new-local-uuid");
  assert.equal(
    resolveRemoteDocId("accounts", "acc-local-1", { userId: "firebase-uid-9" }),
    "acc-local-1"
  );
  assert.equal(resolveRemoteDocId("transactions", "tx-1", null), "tx-1");
});
