import { firestore } from "@/configs/firebase/config";
import { db } from "@/db";
import { usageSyncBatches, usersUsages } from "@/db/schema";
import { generateUUID } from "@/utils/uuid";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { doc, runTransaction, Timestamp } from "firebase/firestore";
import {
  USAGE_SYNC_MAX_EVENTS_PER_BATCH,
  applyUsageSyncBatch,
  buildUsageEvent,
  buildUsageSyncBatch,
  shouldSealUsageBatch,
  shouldStartNewSession,
  usageBackoffMs,
  type UsageAggregateDoc,
  type UsageSyncBatch,
} from "./usage-core";
import { getInstallationId, getInstalledAppInfo } from "./app-info";
import { Storage } from "@/lib/storage";
import type { AppUsageEvent } from "./types";

const STORAGE_KEY_LAST_OPEN = "ajiya_usage_last_open_at";
let sessionRecordedInProcess = false;

export interface RecordUsageContext {
  userId?: string | null;
  firebaseUid?: string | null;
  force?: boolean;
  now?: Date;
  backgroundedForMs?: number | null;
}

/**
 * Records an app_opened event when a new session begins (cold start or
 * foreground return after a meaningful gap). Process-level guard prevents
 * re-render/provider remounts from creating duplicate events. The event is
 * only stored locally (offline buffer); it reaches Firestore later, grouped
 * into an aggregated batch (see syncPendingUsageAggregates).
 */
export async function recordAppSessionIfNeeded(
  ctx: RecordUsageContext = {}
): Promise<AppUsageEvent | null> {
  const now = ctx.now ?? new Date();
  if (sessionRecordedInProcess && !ctx.force) {
    const last = await Storage.getItem<string>(STORAGE_KEY_LAST_OPEN);
    const lastDate = last ? new Date(last) : null;
    if (
      !shouldStartNewSession({
        lastOpenedAt: lastDate,
        now,
        backgroundedForMs: ctx.backgroundedForMs ?? null,
      })
    ) {
      return null;
    }
  }

  const last = await Storage.getItem<string>(STORAGE_KEY_LAST_OPEN);
  const lastDate = last ? new Date(last) : null;
  const isNew = ctx.force
    ? true
    : shouldStartNewSession({
        lastOpenedAt: lastDate,
        now,
        backgroundedForMs: ctx.backgroundedForMs ?? null,
      });
  if (!isNew && sessionRecordedInProcess) return null;

  try {
    const [deviceId, installationId] = await Promise.all([
      Storage.getCurrentDeviceId().catch(() => "unknown-device"),
      getInstallationId(),
    ]);
    const info = getInstalledAppInfo();
    const event = buildUsageEvent({
      id: generateUUID(),
      userId: ctx.userId ?? null,
      firebaseUid: ctx.firebaseUid ?? null,
      installationId,
      deviceId,
      platform: info.platform,
      appVersion: info.version,
      buildNumber: info.buildNumber,
      openedAt: now,
      createdAt: now,
    });
    await db.insert(usersUsages).values({
      id: event.id,
      userId: event.userId,
      firebaseUid: event.firebaseUid,
      installationId: event.installationId,
      deviceId: event.deviceId,
      platform: event.platform,
      appVersion: event.appVersion,
      buildNumber: event.buildNumber,
      eventType: event.eventType,
      openedAt: event.openedAt,
      closedAt: null,
      isSynced: false,
      syncedAt: null,
      syncAttempts: 0,
      lastSyncError: null,
      createdAt: event.createdAt,
    });
    sessionRecordedInProcess = true;
    await Storage.setItem(STORAGE_KEY_LAST_OPEN, now.toISOString());
    return event;
  } catch (error) {
    console.warn("Failed to record app usage session", error);
    return null;
  }
}

/** Test/reset helper for the in-process guard. */
export function resetUsageSessionGuardForTests(): void {
  sessionRecordedInProcess = false;
}

export interface UploadUsageResult {
  /** Batches applied (and locally ACKed) during this call: 0 or 1. */
  uploaded: number;
  failed: number;
  /** Pending events deliberately left unsealed (below the sync threshold). */
  skipped: number;
}

type UsageEventRow = typeof usersUsages.$inferSelect;
type UsageBatchRow = typeof usageSyncBatches.$inferSelect;

function rowToEvent(row: UsageEventRow, uid: string): AppUsageEvent {
  return {
    id: row.id,
    userId: row.userId,
    firebaseUid: uid,
    installationId: row.installationId,
    deviceId: row.deviceId,
    platform: row.platform,
    appVersion: row.appVersion,
    buildNumber: row.buildNumber,
    eventType: row.eventType,
    openedAt: row.openedAt,
    closedAt: row.closedAt,
    isSynced: row.isSynced,
    syncedAt: row.syncedAt,
    syncAttempts: row.syncAttempts,
    lastSyncError: row.lastSyncError,
    createdAt: row.createdAt,
  };
}

function batchRowToBatch(row: UsageBatchRow): UsageSyncBatch {
  return {
    id: row.id,
    firebaseUid: row.firebaseUid,
    sequence: row.sequence,
    opens: row.opens,
    sessions: row.sessions,
    activeDays: row.activeDays ?? [],
    firstSeenAt: row.firstSeenAt,
    lastOpenAt: row.lastOpenAt,
    lastActiveAt: row.lastActiveAt,
    byPlatform: row.byPlatform ?? {},
    byVersion: row.byVersion ?? {},
    installationId: row.installationId,
    platform: row.platform,
    appVersion: row.appVersion,
    buildNumber: row.buildNumber,
    eventIds: row.eventIds ?? [],
  };
}

function firestoreDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  const maybe = value as { toDate?: unknown };
  if (typeof maybe.toDate === "function") {
    const converted = (maybe.toDate as () => Date)();
    return converted instanceof Date ? converted : null;
  }
  return null;
}

function aggregateFromFirestore(data: Record<string, unknown>, uid: string): UsageAggregateDoc {
  const counts = (value: unknown): Record<string, number> =>
    value && typeof value === "object" ? (value as Record<string, number>) : {};
  const daysRaw = data.activeDays;
  const activeDays: Record<string, boolean> =
    daysRaw && typeof daysRaw === "object" ? (daysRaw as Record<string, boolean>) : {};
  return {
    firebaseUid: uid,
    totalAppOpens: Number(data.totalAppOpens) || 0,
    totalSessions: Number(data.totalSessions) || 0,
    totalActiveDays: Number(data.totalActiveDays) || 0,
    activeDays,
    firstSeenAt: firestoreDate(data.firstSeenAt),
    lastOpenAt: firestoreDate(data.lastOpenAt),
    lastActiveAt: firestoreDate(data.lastActiveAt),
    byPlatform: counts(data.byPlatform),
    byVersion: counts(data.byVersion),
    installationId: typeof data.installationId === "string" ? data.installationId : "unknown",
    platform: typeof data.platform === "string" ? data.platform : "unknown",
    appVersion: typeof data.appVersion === "string" ? data.appVersion : "unknown",
    buildNumber: typeof data.buildNumber === "string" ? data.buildNumber : null,
    lastAppliedBatchId: typeof data.lastAppliedBatchId === "string" ? data.lastAppliedBatchId : "",
    lastAppliedSequence: Number(data.lastAppliedSequence) || 0,
    updatedAt: firestoreDate(data.updatedAt) ?? new Date(),
  };
}

function aggregateToFirestore(agg: UsageAggregateDoc): Record<string, unknown> {
  const ts = (d: Date | null) => (d ? Timestamp.fromDate(d) : null);
  return {
    firebaseUid: agg.firebaseUid,
    totalAppOpens: agg.totalAppOpens,
    totalSessions: agg.totalSessions,
    totalActiveDays: agg.totalActiveDays,
    activeDays: agg.activeDays,
    firstSeenAt: ts(agg.firstSeenAt),
    lastOpenAt: ts(agg.lastOpenAt),
    lastActiveAt: ts(agg.lastActiveAt),
    byPlatform: agg.byPlatform,
    byVersion: agg.byVersion,
    installationId: agg.installationId,
    platform: agg.platform,
    appVersion: agg.appVersion,
    buildNumber: agg.buildNumber,
    lastAppliedBatchId: agg.lastAppliedBatchId,
    lastAppliedSequence: agg.lastAppliedSequence,
    updatedAt: Timestamp.fromDate(agg.updatedAt),
  };
}

/**
 * Aggregated, idempotent usage sync. Pending local events are sealed into
 * ONE numbered batch (persisted in SQLite before any network call) and
 * applied to the single per-user document `users_usages/{uid}` inside a
 * Firestore transaction that rejects already-applied sequences. Only after
 * the transaction confirms application (including the "lost response, then
 * retry" case, which resolves as already-applied) is the batch locally
 * ACKed and its events purged. Batches are processed sequentially: a pending
 * batch is always retried as-is before any new batch is sealed. Events stay
 * fully offline-capable and no document is created per app open.
 */
export async function syncPendingUsageAggregates(
  firebaseUid: string | null | undefined,
  options: { now?: Date; maxEventsPerBatch?: number } = {}
): Promise<UploadUsageResult> {
  const uid = firebaseUid?.trim();
  if (!uid || uid === "local") return { uploaded: 0, failed: 0, skipped: 0 };
  const now = options.now ?? new Date();
  const maxEvents = options.maxEventsPerBatch ?? USAGE_SYNC_MAX_EVENTS_PER_BATCH;

  let batch: UsageSyncBatch | null = null;
  let batchAttempts = 0;
  try {
    // 1) Reuse the pending batch if one was sealed by an earlier attempt.
    const pendingRows = (await db
      .select()
      .from(usageSyncBatches)
      .where(and(eq(usageSyncBatches.firebaseUid, uid), eq(usageSyncBatches.state, "pending")))
      .orderBy(asc(usageSyncBatches.sequence))
      .limit(1)) as UsageBatchRow[];

    if (pendingRows[0]) {
      batch = batchRowToBatch(pendingRows[0]);
      batchAttempts = pendingRows[0].attempts;
      if (batchAttempts > 0) {
        const lastAttemptAt = pendingRows[0].updatedAt?.getTime() ?? 0;
        if (now.getTime() - lastAttemptAt < usageBackoffMs(batchAttempts)) {
          return { uploaded: 0, failed: 0, skipped: batch.opens };
        }
      }
    } else {
      // 2) Seal a new batch from pending events once the threshold is met.
      const eventRows = (await db
        .select()
        .from(usersUsages)
        .where(
          and(
            eq(usersUsages.isSynced, false),
            or(eq(usersUsages.firebaseUid, uid), isNull(usersUsages.firebaseUid))
          )
        )
        .orderBy(asc(usersUsages.openedAt))
        .limit(maxEvents)) as UsageEventRow[];
      if (eventRows.length === 0) return { uploaded: 0, failed: 0, skipped: 0 };
      if (
        !shouldSealUsageBatch({
          pendingCount: eventRows.length,
          oldestOpenedAt: eventRows[0]?.openedAt ?? null,
          now,
        })
      ) {
        return { uploaded: 0, failed: 0, skipped: eventRows.length };
      }
      const latestRows = (await db
        .select({ sequence: usageSyncBatches.sequence })
        .from(usageSyncBatches)
        .where(eq(usageSyncBatches.firebaseUid, uid))
        .orderBy(desc(usageSyncBatches.sequence))
        .limit(1)) as Array<{ sequence: number }>;
      const sequence = (latestRows[0]?.sequence ?? 0) + 1;
      batch = buildUsageSyncBatch(
        eventRows.map((row) => rowToEvent(row, uid)),
        { batchId: generateUUID(), firebaseUid: uid, sequence }
      );
      await db.insert(usageSyncBatches).values({
        id: batch.id,
        firebaseUid: batch.firebaseUid,
        sequence: batch.sequence,
        state: "pending",
        opens: batch.opens,
        sessions: batch.sessions,
        activeDays: batch.activeDays,
        firstSeenAt: batch.firstSeenAt,
        lastOpenAt: batch.lastOpenAt,
        lastActiveAt: batch.lastActiveAt,
        byPlatform: batch.byPlatform,
        byVersion: batch.byVersion,
        installationId: batch.installationId,
        platform: batch.platform,
        appVersion: batch.appVersion,
        buildNumber: batch.buildNumber,
        eventIds: batch.eventIds,
        attempts: 0,
        lastError: null,
        ackedAt: null,
        createdAt: now,
        updatedAt: now,
      });
      batchAttempts = 0;
    }

    // 3) Apply the batch to users_usages/{uid} in a transaction. Sequences
    //    already applied remotely resolve as a no-op (lost-response retry).
    const aggregateRef = doc(firestore, "users_usages", uid);
    const sealedBatch = batch;
    await runTransaction(firestore, async (tx) => {
      const snap = await tx.get(aggregateRef);
      const existing = snap.exists() ? aggregateFromFirestore(snap.data(), uid) : null;
      const result = applyUsageSyncBatch(existing, sealedBatch, now);
      if (result.applied) {
        tx.set(aggregateRef, aggregateToFirestore(result.aggregate));
      }
    });

    // 4) Local ACK: mark the batch acked, purge its events, and prune acked
    //    batches keeping only the latest (the sequence watermark).
    await db
      .update(usageSyncBatches)
      .set({ state: "acked", ackedAt: now, updatedAt: now, lastError: null })
      .where(eq(usageSyncBatches.id, sealedBatch.id));
    if (sealedBatch.eventIds.length > 0) {
      await db.delete(usersUsages).where(inArray(usersUsages.id, sealedBatch.eventIds));
    }
    const ackedRows = (await db
      .select({ id: usageSyncBatches.id })
      .from(usageSyncBatches)
      .where(and(eq(usageSyncBatches.firebaseUid, uid), eq(usageSyncBatches.state, "acked")))
      .orderBy(desc(usageSyncBatches.sequence))) as Array<{ id: string }>;
    if (ackedRows.length > 1) {
      await db.delete(usageSyncBatches).where(
        inArray(
          usageSyncBatches.id,
          ackedRows.slice(1).map((r) => r.id)
        )
      );
    }
    return { uploaded: 1, failed: 0, skipped: 0 };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (batch) {
      try {
        await db
          .update(usageSyncBatches)
          .set({
            attempts: batchAttempts + 1,
            lastError: message.slice(0, 500),
            updatedAt: now,
          })
          .where(eq(usageSyncBatches.id, batch.id));
      } catch {
        // Best-effort bookkeeping; the pending batch is retried next sync.
      }
    }
    return { uploaded: 0, failed: 1, skipped: 0 };
  }
}

/** Backward-compatible alias (previous per-event upload entry point). */
export const uploadPendingUsageEvents = syncPendingUsageAggregates;

/** Local-only pending event count (unsealed + sealed-but-unacked events). */
export async function getPendingUsageCount(): Promise<number> {
  try {
    const rows = (await db
      .select({ id: usersUsages.id })
      .from(usersUsages)
      .where(eq(usersUsages.isSynced, false))) as Array<{ id: string }>;
    return rows.length;
  } catch {
    return 0;
  }
}
