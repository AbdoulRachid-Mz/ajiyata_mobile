import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  FULL_PULL_INTERVAL_MS,
  PULL_OVERLAP_MS,
  processOutbox,
  resolvePullSince,
  toDeletePayload,
  type OutboxEntryLike,
  type OutboxStorePort,
} from "../../src/features/sync/sync-engine.ts";
import {
  isTransientSyncError,
  SyncTimeoutError,
  withTimeout,
} from "../../src/features/sync/sync-errors.ts";
import { COLLAPSE_SUPERSEDED_SQL, orphanedChangesSql } from "../../src/features/sync/outbox-sql.ts";

const entries = (count: number, attempts = 0): OutboxEntryLike[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `e${i}`,
    entity: "transactions",
    entityId: `t${i}`,
    op: "update",
    version: 1,
    attempts,
  }));

function createStore() {
  const calls = { done: [] as string[], rescheduled: [] as string[], dead: [] as string[] };
  const store: OutboxStorePort = {
    markDone: async (id) => void calls.done.push(id),
    reschedule: async (id) => void calls.rescheduled.push(id),
    markDead: async (id) => void calls.dead.push(id),
  };
  return { calls, store };
}

test("losing the network stops the batch and never dead-letters", async () => {
  const { calls, store } = createStore();
  let pushes = 0;
  const result = await processOutbox(
    entries(6, 50),
    {
      push: async () => {
        pushes++;
        throw Object.assign(new Error("offline"), { code: "unavailable" });
      },
    },
    store,
    { concurrency: 2 }
  );
  assert.equal(result.aborted, true);
  assert.equal(pushes, 2);
  assert.deepEqual(calls.dead, []);
  assert.deepEqual(calls.rescheduled, ["e0", "e1"]);
});

test("a refused write is dead-lettered without blocking the others", async () => {
  const { calls, store } = createStore();
  const result = await processOutbox(
    entries(3, 4),
    {
      push: async (entry) => {
        if (entry.id === "e1") {
          throw Object.assign(new Error("denied"), { code: "permission-denied" });
        }
      },
    },
    store
  );
  assert.equal(result.aborted, false);
  assert.deepEqual(calls.dead, ["e1"]);
  assert.deepEqual(calls.done, ["e0", "e2"]);
});

test("concurrency is bounded", async () => {
  const { store } = createStore();
  let running = 0;
  let peak = 0;
  await processOutbox(
    entries(10),
    {
      push: async () => {
        peak = Math.max(peak, ++running);
        await new Promise((resolve) => setTimeout(resolve, 2));
        running--;
      },
    },
    store,
    { concurrency: 3 }
  );
  assert.equal(peak, 3);
});

test("a cloud call that never answers times out as a transient error", async () => {
  await assert.rejects(withTimeout(new Promise(() => {}), 5, "push"), (error) => {
    assert.ok(error instanceof SyncTimeoutError);
    return isTransientSyncError(error);
  });
  assert.equal(await withTimeout(Promise.resolve(1), 50, "push"), 1);
  assert.equal(isTransientSyncError({ code: "auth/network-request-failed" }), true);
  assert.equal(isTransientSyncError({ code: "permission-denied" }), false);
  assert.equal(isTransientSyncError(null), false);
});

test("a deletion is newer than the record it removes", () => {
  const now = new Date("2026-05-02T10:00:00.000Z");
  const payload = toDeletePayload({ id: "t1", updatedAt: "2026-01-01T00:00:00.000Z" }, 3, now);
  assert.equal(payload.updatedAt, now.toISOString());
  assert.equal(payload.deletedAt, now.toISOString());
  assert.equal(payload.version, 4);
});

test("pulls are incremental between two full pulls", () => {
  const now = 1_800_000_000_000;
  assert.equal(resolvePullSince(null, now), null);
  assert.equal(resolvePullSince({ fullAt: now - FULL_PULL_INTERVAL_MS, seen: now }, now), null);
  assert.equal(
    resolvePullSince({ fullAt: now - 1000, seen: now - 10 }, now),
    now - 10 - PULL_OVERLAP_MS
  );
  assert.equal(
    resolvePullSince({ fullAt: now - 1000, seen: 0 }, now),
    now - 1000 - PULL_OVERLAP_MS
  );
});

function outboxDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(`
    CREATE TABLE sync_outbox (id TEXT PRIMARY KEY, entity TEXT, entity_id TEXT, payload TEXT,
      status TEXT DEFAULT 'pending', created_at INTEGER);
    CREATE TABLE users (id TEXT PRIMARY KEY);
    CREATE TABLE accounts (id TEXT PRIMARY KEY, user_id TEXT);
    CREATE TABLE transactions (id TEXT PRIMARY KEY, account_id TEXT, sync_status TEXT);
  `);
  const add = (
    id: string,
    entity: string,
    entityId: string,
    createdAt: number,
    status = "pending",
    payload = {}
  ) =>
    db
      .prepare(
        "INSERT INTO sync_outbox (id, entity, entity_id, payload, status, created_at) VALUES (?,?,?,?,?,?)"
      )
      .run(id, entity, entityId, JSON.stringify(payload), status, createdAt);
  const open = () =>
    (
      db.prepare("SELECT id FROM sync_outbox WHERE status != 'done' ORDER BY id").all() as any[]
    ).map((r) => r.id);
  return { db, add, open };
}

test("collapse keeps only the newest open entry of each record", () => {
  const { db, add, open } = outboxDb();
  add("a1", "transactions", "t1", 100, "failed");
  add("a2", "transactions", "t1", 100);
  add("b1", "transactions", "t2", 100);
  add("c1", "budgets", "t1", 50);
  // An old retry must not overwrite an edit that already reached the cloud.
  add("d1", "transactions", "t3", 100, "failed");
  add("d2", "transactions", "t3", 200, "done");
  db.exec(COLLAPSE_SUPERSEDED_SQL);
  assert.deepEqual(open(), ["a2", "b1", "c1"]);
});

test("orphaned local changes are found for the right owner only", () => {
  const { db, add } = outboxDb();
  db.exec(`
    INSERT INTO accounts VALUES ('a1','u1'), ('a2','u2');
    INSERT INTO transactions VALUES ('t1','a1','pending'), ('t2','a1','pending'),
      ('t3','a1','synced'), ('t4','a2','pending');
  `);
  add("o1", "transactions", "t1", 1);
  add("o2", "transactions", "t2", 1, "done");
  const sql = orphanedChangesSql(
    "transactions",
    "transactions",
    "account_id IN (SELECT id FROM accounts WHERE user_id = ?)"
  );
  assert.deepEqual(
    (db.prepare(sql).all("u1") as any[]).map((r) => r.id),
    ["t2"]
  );
});

test("migration 0011 attributes queued changes to their owner", () => {
  const { db, add } = outboxDb();
  db.exec("INSERT INTO users VALUES ('u1'), ('u2'); INSERT INTO accounts VALUES ('a1','u1');");
  add("o1", "users", "u2", 1);
  add("o2", "categories", "c1", 1, "pending", { userId: "u2" });
  add("o3", "transactions", "t1", 1, "pending", { accountId: "a1" });
  add("o4", "transactions", "t9", 1, "pending", { accountId: "gone" });
  for (const part of fs
    .readFileSync("drizzle/0011_outbox_owner.sql", "utf8")
    .split("--> statement-breakpoint")) {
    db.exec(part);
  }
  const owners = Object.fromEntries(
    (db.prepare("SELECT id, owner_id FROM sync_outbox").all() as any[]).map((r) => [
      r.id,
      r.owner_id,
    ])
  );
  assert.deepEqual(owners, { o1: "u2", o2: "u2", o3: "u1", o4: null });
});
