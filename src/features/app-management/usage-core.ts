import type { AppUsageEvent } from "./types";

export const DEFAULT_SESSION_GAP_MS = 30 * 60 * 1000;
export const USAGE_EVENT_TYPE = "app_opened" as const;

export interface SessionBoundaryInput {
  lastOpenedAt: Date | string | number | null | undefined;
  now: Date;
  /** Time spent in background before the app became active again. */
  backgroundedForMs?: number | null;
  minimumGapMs?: number;
}

function toTime(value: Date | string | number | null | undefined): number | null {
  if (value == null) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.getTime();
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * A session starts on cold launch, or when the app returns to foreground
 * after a meaningful background gap. Re-renders/provider remounts never
 * create a new session because the caller also keeps a process-level guard.
 */
export function shouldStartNewSession(input: SessionBoundaryInput): boolean {
  const last = toTime(input.lastOpenedAt);
  if (last == null) return true;
  const minimumGap = input.minimumGapMs ?? DEFAULT_SESSION_GAP_MS;
  const gap = input.now.getTime() - last;
  if (gap < 0) return true;
  if (gap >= minimumGap) return true;
  if (input.backgroundedForMs != null && input.backgroundedForMs >= minimumGap) return true;
  return false;
}

export interface BuildUsageEventInput {
  id: string;
  userId?: string | null;
  firebaseUid?: string | null;
  installationId: string;
  deviceId: string;
  platform: "android" | "ios" | "web";
  appVersion: string;
  buildNumber?: string | number | null;
  eventType?: AppUsageEvent["eventType"];
  openedAt?: Date;
  createdAt?: Date;
}

export function buildUsageEvent(input: BuildUsageEventInput): AppUsageEvent {
  const openedAt = input.openedAt ?? new Date();
  return {
    id: input.id,
    userId: input.userId ?? null,
    firebaseUid: input.firebaseUid ?? null,
    installationId: input.installationId,
    deviceId: input.deviceId,
    platform: input.platform,
    appVersion: input.appVersion,
    buildNumber: input.buildNumber == null ? null : String(input.buildNumber),
    eventType: input.eventType ?? USAGE_EVENT_TYPE,
    openedAt,
    closedAt: null,
    isSynced: false,
    syncedAt: null,
    syncAttempts: 0,
    lastSyncError: null,
    createdAt: input.createdAt ?? openedAt,
  };
}

/**
 * Minimum remote payload: no financial data, no local user UUID, no raw
 * device model. The Firestore document id is the event UUID, making retries
 * idempotent.
 */
export function usageEventToRemotePayload(event: AppUsageEvent): Record<string, unknown> {
  return {
    eventId: event.id,
    firebaseUid: event.firebaseUid ?? null,
    installationId: event.installationId,
    platform: event.platform,
    appVersion: event.appVersion,
    buildNumber: event.buildNumber ?? null,
    eventType: event.eventType,
    openedAt: event.openedAt,
    closedAt: event.closedAt ?? null,
    createdAt: event.createdAt,
  };
}

export interface UsageAggregate {
  totalOpenings: number;
  uniqueInstallations: number;
  uniqueUsers: number;
  byPlatform: Record<string, number>;
  byVersion: Record<string, number>;
  lastActivity: Date | null;
}

/** Local-only aggregation (device data, never presented as global stats). */
export function aggregateLocalUsage(events: AppUsageEvent[]): UsageAggregate {
  const installations = new Set<string>();
  const users = new Set<string>();
  const byPlatform: Record<string, number> = {};
  const byVersion: Record<string, number> = {};
  let lastActivity: Date | null = null;

  for (const event of events) {
    installations.add(event.installationId);
    if (event.firebaseUid) users.add(event.firebaseUid);
    byPlatform[event.platform] = (byPlatform[event.platform] ?? 0) + 1;
    byVersion[event.appVersion] = (byVersion[event.appVersion] ?? 0) + 1;
    if (!lastActivity || event.openedAt.getTime() > lastActivity.getTime()) {
      lastActivity = event.openedAt;
    }
  }

  return {
    totalOpenings: events.length,
    uniqueInstallations: installations.size,
    uniqueUsers: users.size,
    byPlatform,
    byVersion,
    lastActivity,
  };
}

export function usageBackoffMs(attempts: number): number {
  const base = 60 * 1000;
  const cap = 60 * 60 * 1000;
  return Math.min(cap, base * 2 ** Math.max(0, attempts));
}

// ---------------------------------------------------------------------------
// Aggregated usage sync (one Firestore document per user: users_usages/{uid})
//
// Local session events stay in SQLite as an offline buffer. At sync time the
// pending events are sealed into a numbered batch persisted locally; the
// batch is applied to the per-user aggregate document inside a Firestore
// transaction. The monotone per-user sequence + stable batch id make retries
// safe: if the network response is lost after the server applied the batch,
// the retry sees lastAppliedSequence >= batch.sequence and is a no-op, so
// nothing is ever double counted. The local batch is only ACKed (and its
// events purged) after the transaction confirms application.
// ---------------------------------------------------------------------------

/** Seal a batch once at least this many events are pending... */
export const USAGE_SYNC_MIN_EVENTS = 10;
/** ...or once the oldest pending event is this old (whichever comes first). */
export const USAGE_SYNC_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Hard cap on events sealed into one batch (oldest first). */
export const USAGE_SYNC_MAX_EVENTS_PER_BATCH = 500;
/** Active-day keys older than this (relative to the batch) are pruned remotely. */
export const USAGE_ACTIVE_DAYS_RETENTION_DAYS = 90;

/** Local calendar-day key ("YYYY-MM-DD") used for active-day accounting. */
export function formatLocalDateKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export interface UsageSyncBatch {
  id: string;
  firebaseUid: string;
  /** Monotone per-user sequence, assigned when the batch is sealed locally. */
  sequence: number;
  opens: number;
  sessions: number;
  /** Distinct local days touched by this batch ("YYYY-MM-DD", sorted). */
  activeDays: string[];
  firstSeenAt: Date | null;
  lastOpenAt: Date;
  lastActiveAt: Date;
  byPlatform: Record<string, number>;
  byVersion: Record<string, number>;
  installationId: string;
  platform: string;
  appVersion: string;
  buildNumber: string | null;
  eventIds: string[];
}

/** Builds one sync batch from pending local events (pure, order-independent). */
export function buildUsageSyncBatch(
  events: AppUsageEvent[],
  opts: { batchId: string; firebaseUid: string; sequence: number }
): UsageSyncBatch {
  const sorted = [...events].sort((a, b) => a.openedAt.getTime() - b.openedAt.getTime());
  const byPlatform: Record<string, number> = {};
  const byVersion: Record<string, number> = {};
  const days = new Set<string>();
  let sessions = 0;
  for (const event of sorted) {
    byPlatform[event.platform] = (byPlatform[event.platform] ?? 0) + 1;
    byVersion[event.appVersion] = (byVersion[event.appVersion] ?? 0) + 1;
    days.add(formatLocalDateKey(event.openedAt));
    if (event.eventType === "app_opened" || event.eventType === "app_session") sessions += 1;
  }
  const latest = sorted[sorted.length - 1];
  return {
    id: opts.batchId,
    firebaseUid: opts.firebaseUid,
    sequence: opts.sequence,
    opens: sorted.length,
    sessions,
    activeDays: [...days].sort(),
    firstSeenAt: sorted[0]?.openedAt ?? null,
    lastOpenAt: latest?.openedAt ?? new Date(0),
    lastActiveAt: latest?.openedAt ?? new Date(0),
    byPlatform,
    byVersion,
    installationId: latest?.installationId ?? "unknown",
    platform: latest?.platform ?? "unknown",
    appVersion: latest?.appVersion ?? "unknown",
    buildNumber: latest?.buildNumber ?? null,
    eventIds: sorted.map((e) => e.id),
  };
}

/** Whether pending events should be sealed into a new batch now. */
export function shouldSealUsageBatch(input: {
  pendingCount: number;
  oldestOpenedAt?: Date | null;
  now: Date;
  minEvents?: number;
  maxAgeMs?: number;
}): boolean {
  if (input.pendingCount <= 0) return false;
  if (input.pendingCount >= (input.minEvents ?? USAGE_SYNC_MIN_EVENTS)) return true;
  if (!input.oldestOpenedAt) return false;
  return (
    input.now.getTime() - input.oldestOpenedAt.getTime() >=
    (input.maxAgeMs ?? USAGE_SYNC_MAX_AGE_MS)
  );
}

/** Cumulative per-user aggregate document (`users_usages/{uid}`). */
export interface UsageAggregateDoc {
  firebaseUid: string;
  totalAppOpens: number;
  totalSessions: number;
  totalActiveDays: number;
  activeDays: Record<string, boolean>;
  firstSeenAt: Date | null;
  lastOpenAt: Date | null;
  lastActiveAt: Date | null;
  byPlatform: Record<string, number>;
  byVersion: Record<string, number>;
  installationId: string;
  platform: string;
  appVersion: string;
  buildNumber: string | null;
  lastAppliedBatchId: string;
  lastAppliedSequence: number;
  updatedAt: Date;
}

export type ApplyUsageBatchResult =
  | { applied: true; reason: "applied"; aggregate: UsageAggregateDoc }
  | {
      applied: false;
      reason: "duplicate_sequence" | "stale_sequence";
      aggregate: UsageAggregateDoc;
    };

function pruneActiveDays(days: Record<string, boolean>, reference: Date): Record<string, boolean> {
  const cutoff = new Date(reference.getTime() - USAGE_ACTIVE_DAYS_RETENTION_DAYS * 86_400_000);
  const cutoffKey = formatLocalDateKey(cutoff);
  const kept: Record<string, boolean> = {};
  for (const key of Object.keys(days)) {
    if (key >= cutoffKey) kept[key] = true;
  }
  return kept;
}

function mergeCounts(
  base: Record<string, number>,
  delta: Record<string, number>
): Record<string, number> {
  const merged = { ...base };
  for (const [key, value] of Object.entries(delta)) {
    merged[key] = (merged[key] ?? 0) + value;
  }
  return merged;
}

function minDate(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() <= b.getTime() ? a : b;
}

function maxDate(a: Date | null, b: Date | null): Date | null {
  if (!a) return b;
  if (!b) return a;
  return a.getTime() >= b.getTime() ? a : b;
}

/**
 * Applies one sealed batch to the remote aggregate (mirrors the Firestore
 * transaction in usage.service). A batch whose sequence is not strictly
 * greater than the last applied one is rejected without changing totals —
 * this is what makes lost-response retries and restarts safe.
 */
export function applyUsageSyncBatch(
  existing: UsageAggregateDoc | null,
  batch: UsageSyncBatch,
  now: Date = new Date()
): ApplyUsageBatchResult {
  if (existing && batch.sequence <= existing.lastAppliedSequence) {
    return {
      applied: false,
      reason:
        batch.sequence === existing.lastAppliedSequence ? "duplicate_sequence" : "stale_sequence",
      aggregate: existing,
    };
  }
  const mergedDays: Record<string, boolean> = { ...(existing?.activeDays ?? {}) };
  for (const day of batch.activeDays) mergedDays[day] = true;
  const activeDays = pruneActiveDays(mergedDays, batch.lastActiveAt);
  const aggregate: UsageAggregateDoc = {
    firebaseUid: batch.firebaseUid,
    totalAppOpens: (existing?.totalAppOpens ?? 0) + batch.opens,
    totalSessions: (existing?.totalSessions ?? 0) + batch.sessions,
    totalActiveDays: Object.keys(activeDays).length,
    activeDays,
    firstSeenAt: minDate(existing?.firstSeenAt ?? null, batch.firstSeenAt),
    lastOpenAt: maxDate(existing?.lastOpenAt ?? null, batch.lastOpenAt),
    lastActiveAt: maxDate(existing?.lastActiveAt ?? null, batch.lastActiveAt),
    byPlatform: mergeCounts(existing?.byPlatform ?? {}, batch.byPlatform),
    byVersion: mergeCounts(existing?.byVersion ?? {}, batch.byVersion),
    installationId: batch.installationId,
    platform: batch.platform,
    appVersion: batch.appVersion,
    buildNumber: batch.buildNumber,
    lastAppliedBatchId: batch.id,
    lastAppliedSequence: batch.sequence,
    updatedAt: now,
  };
  return { applied: true, reason: "applied", aggregate };
}
