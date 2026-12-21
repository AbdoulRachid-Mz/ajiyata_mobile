import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  DEFAULT_SESSION_GAP_MS,
  USAGE_SYNC_MAX_AGE_MS,
  USAGE_SYNC_MIN_EVENTS,
  aggregateLocalUsage,
  applyUsageSyncBatch,
  buildUsageEvent,
  buildUsageSyncBatch,
  formatLocalDateKey,
  shouldSealUsageBatch,
  shouldStartNewSession,
  usageBackoffMs,
  usageEventToRemotePayload,
  type UsageAggregateDoc,
  type UsageSyncBatch,
} from "../../src/features/app-management/usage-core.ts";

const NOW = new Date("2026-12-18T12:00:00.000Z");

test("shouldStartNewSession detects cold start and foreground gaps", () => {
  assert.equal(shouldStartNewSession({ lastOpenedAt: null, now: NOW }), true);
  assert.equal(
    shouldStartNewSession({
      lastOpenedAt: new Date(NOW.getTime() - 60_000),
      now: NOW,
    }),
    false
  );
  assert.equal(
    shouldStartNewSession({
      lastOpenedAt: new Date(NOW.getTime() - DEFAULT_SESSION_GAP_MS),
      now: NOW,
    }),
    true
  );
  assert.equal(
    shouldStartNewSession({
      lastOpenedAt: new Date(NOW.getTime() + 60_000),
      now: NOW,
    }),
    true
  );
  assert.equal(
    shouldStartNewSession({
      lastOpenedAt: new Date(NOW.getTime() - 1_000),
      now: NOW,
      backgroundedForMs: DEFAULT_SESSION_GAP_MS,
    }),
    true
  );
  assert.equal(
    shouldStartNewSession({
      lastOpenedAt: new Date(NOW.getTime() - 1_000),
      now: NOW,
      backgroundedForMs: 5_000,
    }),
    false
  );
  assert.equal(
    shouldStartNewSession({
      lastOpenedAt: NOW.toISOString(),
      now: new Date(NOW.getTime() + 10_000),
      minimumGapMs: 5_000,
    }),
    true
  );
});

test("buildUsageEvent fills safe local defaults", () => {
  const event = buildUsageEvent({
    id: "event-1",
    userId: "local-user",
    firebaseUid: "firebase-1",
    installationId: "install-1",
    deviceId: "device-1",
    platform: "android",
    appVersion: "2.0.0",
    buildNumber: 12,
    openedAt: NOW,
  });
  assert.equal(event.eventType, "app_opened");
  assert.equal(event.buildNumber, "12");
  assert.equal(event.isSynced, false);
  assert.equal(event.syncAttempts, 0);
  assert.equal(event.closedAt, null);
  assert.equal(event.createdAt.getTime(), NOW.getTime());
});

test("remote usage payload is minimal and contains no local identifiers", () => {
  const event = buildUsageEvent({
    id: "event-1",
    userId: "local-user-uuid",
    firebaseUid: "firebase-1",
    installationId: "install-1",
    deviceId: "device-1",
    platform: "ios",
    appVersion: "2.0.0",
    openedAt: NOW,
    createdAt: NOW,
  });
  const payload = usageEventToRemotePayload(event);
  assert.deepEqual(Object.keys(payload).sort(), [
    "appVersion",
    "buildNumber",
    "closedAt",
    "createdAt",
    "eventId",
    "eventType",
    "firebaseUid",
    "installationId",
    "openedAt",
    "platform",
  ]);
  assert.equal("userId" in payload, false);
  assert.equal("deviceId" in payload, false);
  assert.equal(payload.eventId, event.id);
  assert.equal(payload.firebaseUid, "firebase-1");
});

test("aggregateLocalUsage computes local-only counts", () => {
  const events = [
    buildUsageEvent({
      id: "e1",
      firebaseUid: "u1",
      installationId: "i1",
      deviceId: "d1",
      platform: "android",
      appVersion: "2.0.0",
      openedAt: new Date("2026-12-18T08:00:00Z"),
    }),
    buildUsageEvent({
      id: "e2",
      firebaseUid: "u1",
      installationId: "i1",
      deviceId: "d1",
      platform: "android",
      appVersion: "2.1.0",
      openedAt: new Date("2026-12-18T10:00:00Z"),
    }),
    buildUsageEvent({
      id: "e3",
      firebaseUid: null,
      installationId: "i2",
      deviceId: "d2",
      platform: "ios",
      appVersion: "2.0.0",
      openedAt: new Date("2026-12-18T09:00:00Z"),
    }),
  ];
  const aggregate = aggregateLocalUsage(events);
  assert.equal(aggregate.totalOpenings, 3);
  assert.equal(aggregate.uniqueInstallations, 2);
  assert.equal(aggregate.uniqueUsers, 1);
  assert.deepEqual(aggregate.byPlatform, { android: 2, ios: 1 });
  assert.deepEqual(aggregate.byVersion, { "2.0.0": 2, "2.1.0": 1 });
  assert.equal(aggregate.lastActivity?.toISOString(), "2026-12-18T10:00:00.000Z");

  assert.deepEqual(aggregateLocalUsage([]), {
    totalOpenings: 0,
    uniqueInstallations: 0,
    uniqueUsers: 0,
    byPlatform: {},
    byVersion: {},
    lastActivity: null,
  });
});

test("usageBackoffMs grows exponentially with a one hour cap", () => {
  assert.equal(usageBackoffMs(0), 60_000);
  assert.equal(usageBackoffMs(1), 120_000);
  assert.equal(usageBackoffMs(2), 240_000);
  assert.equal(usageBackoffMs(100), 60 * 60 * 1000);
  assert.equal(usageBackoffMs(-3), 60_000);
});

function localEvent(id: string, uid: string | null, day: number, hour: number) {
  return buildUsageEvent({
    id,
    firebaseUid: uid,
    installationId: "install-1",
    deviceId: "device-1",
    platform: "android",
    appVersion: "2.0.0",
    openedAt: new Date(2026, 11, day, hour),
    createdAt: new Date(2026, 11, day, hour),
  });
}

test("offline opens group into one sealed batch with shared active days", () => {
  const events = [
    localEvent("e3", "uid-a", 19, 9),
    localEvent("e1", "uid-a", 18, 8),
    localEvent("e2", "uid-a", 18, 20),
  ];
  const batch = buildUsageSyncBatch(events, {
    batchId: "batch-1",
    firebaseUid: "uid-a",
    sequence: 1,
  });
  assert.equal(batch.opens, 3);
  assert.equal(batch.sessions, 3);
  assert.deepEqual(batch.activeDays, ["2026-12-18", "2026-12-19"]);
  assert.deepEqual(batch.eventIds, ["e1", "e2", "e3"]);
  assert.equal(batch.firstSeenAt?.getTime(), new Date(2026, 11, 18, 8).getTime());
  assert.equal(formatLocalDateKey(new Date(2026, 0, 5, 23)), "2026-01-05");
});

test("batch sealing respects the minimum-events and maximum-age thresholds", () => {
  const now = new Date(2026, 11, 18, 12);
  assert.equal(shouldSealUsageBatch({ pendingCount: 0, now }), false);
  assert.equal(
    shouldSealUsageBatch({ pendingCount: USAGE_SYNC_MIN_EVENTS - 1, now, oldestOpenedAt: now }),
    false
  );
  assert.equal(
    shouldSealUsageBatch({ pendingCount: USAGE_SYNC_MIN_EVENTS, now, oldestOpenedAt: now }),
    true
  );
  const old = new Date(now.getTime() - USAGE_SYNC_MAX_AGE_MS);
  assert.equal(shouldSealUsageBatch({ pendingCount: 1, now, oldestOpenedAt: old }), true);
});

test("applying a batch twice after a lost response never double counts", () => {
  const batch = buildUsageSyncBatch(
    [localEvent("e1", "uid-a", 18, 8), localEvent("e2", "uid-a", 18, 9)],
    {
      batchId: "batch-1",
      firebaseUid: "uid-a",
      sequence: 1,
    }
  );
  const first = applyUsageSyncBatch(null, batch, NOW);
  assert.equal(first.applied, true);
  assert.equal(first.aggregate.totalAppOpens, 2);
  assert.equal(first.aggregate.lastAppliedBatchId, "batch-1");

  // Same batch retried (server applied it, response was lost): no-op.
  const retry = applyUsageSyncBatch(first.aggregate, batch, NOW);
  assert.equal(retry.applied, false);
  assert.equal(retry.reason, "duplicate_sequence");
  assert.equal(retry.aggregate.totalAppOpens, 2);

  // An older sequence arriving late is rejected as stale.
  const stale = applyUsageSyncBatch(first.aggregate, { ...batch, id: "batch-0", sequence: 0 }, NOW);
  assert.equal(stale.applied, false);
  assert.equal(stale.reason, "stale_sequence");
});

test("successive batches accumulate and prune old active days", () => {
  const b1 = buildUsageSyncBatch([localEvent("e1", "uid-a", 18, 8)], {
    batchId: "b1",
    firebaseUid: "uid-a",
    sequence: 1,
  });
  const a1 = applyUsageSyncBatch(null, b1, NOW).aggregate;
  const b2 = buildUsageSyncBatch([localEvent("e2", "uid-a", 19, 8)], {
    batchId: "b2",
    firebaseUid: "uid-a",
    sequence: 2,
  });
  const a2 = applyUsageSyncBatch(a1, b2, NOW).aggregate;
  assert.equal(a2.totalAppOpens, 2);
  assert.equal(a2.totalActiveDays, 2);
  assert.equal(a2.lastAppliedSequence, 2);

  // A batch far in the future prunes active-day keys older than the window.
  const future = buildUsageSyncBatch(
    [
      buildUsageEvent({
        id: "e3",
        firebaseUid: "uid-a",
        installationId: "install-1",
        deviceId: "device-1",
        platform: "android",
        appVersion: "2.0.0",
        openedAt: new Date(2027, 6, 1, 8),
      }),
    ],
    { batchId: "b3", firebaseUid: "uid-a", sequence: 3 }
  );
  const a3 = applyUsageSyncBatch(a2, future, NOW).aggregate;
  assert.equal(a3.activeDays["2026-12-18"], undefined);
  assert.equal(a3.activeDays["2027-07-01"], true);
  assert.equal(a3.totalActiveDays, 1);
});

test("two accounts aggregate independently and opens collapse into few writes", () => {
  // Simulated remote store: one document per user, written once per applied batch.
  const remote = new Map<string, UsageAggregateDoc>();
  let writes = 0;
  const applyToRemote = (batch: UsageSyncBatch) => {
    const result = applyUsageSyncBatch(remote.get(batch.firebaseUid) ?? null, batch, NOW);
    if (result.applied) {
      remote.set(batch.firebaseUid, result.aggregate);
      writes += 1;
    }
    return result;
  };

  // 50 offline opens for uid-a, sealed in batches of 10.
  const eventsA = Array.from({ length: 50 }, (_, i) => localEvent(`a${i}`, "uid-a", 18, 8));
  for (let seq = 1; seq <= 5; seq += 1) {
    const chunk = eventsA.slice((seq - 1) * 10, seq * 10);
    applyToRemote(
      buildUsageSyncBatch(chunk, { batchId: `a-batch-${seq}`, firebaseUid: "uid-a", sequence: seq })
    );
  }
  // Re-applying the last batch (restart before local ACK) writes nothing.
  const lastBatch = buildUsageSyncBatch(eventsA.slice(40), {
    batchId: "a-batch-5",
    firebaseUid: "uid-a",
    sequence: 5,
  });
  assert.equal(applyToRemote(lastBatch).applied, false);

  // uid-b is fully isolated.
  applyToRemote(
    buildUsageSyncBatch([localEvent("b1", "uid-b", 18, 8)], {
      batchId: "b-batch-1",
      firebaseUid: "uid-b",
      sequence: 1,
    })
  );

  assert.equal(remote.size, 2, "one aggregate document per user, never per open");
  assert.equal(writes, 6, "50 opens for uid-a produced only 5 remote writes");
  assert.equal(remote.get("uid-a")?.totalAppOpens, 50);
  assert.equal(remote.get("uid-b")?.totalAppOpens, 1);
  assert.equal(remote.get("uid-a")?.firebaseUid, "uid-a");
});

test("usage service never enqueues into the business sync outbox", () => {
  const source = fs.readFileSync("src/features/app-management/usage.service.ts", "utf8");
  assert.equal(/syncOutbox|enqueueSyncEvent|sync_outbox/.test(source), false);
  // Aggregated model: one transaction on users_usages/{uid}, never per-event docs.
  assert.match(source, /runTransaction\(firestore/);
  assert.match(source, /doc\(firestore, "users_usages", uid\)/);
  assert.equal(/doc\(firestore, "users_usages", event\.id\)/.test(source), false);
  assert.match(source, /usageSyncBatches/);
});
