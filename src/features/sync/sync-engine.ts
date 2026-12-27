/**
 * Pure sync engine: outbox processing (idempotent push, retry with
 * exponential backoff, dedupe/collapse, dead-letter) and remote->local
 * merge decisions (last-writer-wins by version then updatedAt, tombstones).
 *
 * No db / firebase imports here: the store and the pusher are injected,
 * which keeps this logic unit-testable under Node (see tests/features/sync-engine.test.ts).
 */

import { isTransientSyncError } from "./sync-errors";

export interface OutboxEntryLike {
  id: string;
  entity: string;
  entityId: string;
  op: string; // create | update | delete
  payload?: unknown;
  version: number;
  attempts: number;
  status?: string | null;
  nextAttemptAt?: Date | string | number | null;
  createdAt?: Date | string | number | null;
}

export interface OutboxStorePort {
  markDone(id: string): Promise<void>;
  /** Requeue for a later attempt (status goes back to pending). */
  reschedule(id: string, nextAttemptAt: Date, error: string): Promise<void>;
  /** Terminal failure after max attempts (dead letter, stays visible in status UI). */
  markDead(id: string, error: string): Promise<void>;
}

export interface SyncPusher<E extends OutboxEntryLike = OutboxEntryLike> {
  push(entry: E): Promise<void>;
}

export interface ProcessOutboxOptions {
  /** Max push attempts before an entry goes to the dead letter state. */
  maxAttempts?: number;
  baseDelayMs?: number;
  capDelayMs?: number;
  now?: Date;
  /** Records pushed in parallel (always distinct records). Default 1. */
  concurrency?: number;
  /** Called after a successful push (e.g. flip the local row to syncStatus=synced). */
  onPushed?: (entry: OutboxEntryLike) => Promise<void>;
}

export interface ProcessOutboxResult {
  pushed: number;
  retried: number;
  deadLettered: number;
  /** Superseded duplicates collapsed into the newest entry for the same record. */
  collapsed: number;
  /** True when the cloud became unreachable: the remaining entries were left untouched. */
  aborted: boolean;
}

const DEFAULT_MAX_ATTEMPTS = 5;
const DEFAULT_BASE_DELAY_MS = 1000;
const DEFAULT_CAP_DELAY_MS = 5 * 60 * 1000;

/** Exponential backoff: base * 2^attempt, capped. Deterministic (no jitter) for testability. */
export function computeBackoffMs(
  attempt: number,
  baseDelayMs: number = DEFAULT_BASE_DELAY_MS,
  capDelayMs: number = DEFAULT_CAP_DELAY_MS
): number {
  const exponent = Math.max(0, attempt);
  return Math.min(capDelayMs, baseDelayMs * 2 ** exponent);
}

function toTime(value: Date | string | number | null | undefined): number {
  if (value == null) return 0;
  if (value instanceof Date) return value.getTime();
  if (typeof value === "number") return value;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

/** True when an entry should be attempted now (pending, or failed with a due retry time). */
export function isDueEntry(entry: OutboxEntryLike, now: Date = new Date()): boolean {
  const status = entry.status ?? "pending";
  if (status === "done") return false;
  if (!entry.nextAttemptAt) return status === "pending" || status === "failed";
  return toTime(entry.nextAttemptAt) <= now.getTime();
}

/** JSON-safe deep copy of a local record for the outbox payload (Dates -> ISO strings). */
export function toSyncPayload(record: unknown): Record<string, unknown> {
  if (record == null || typeof record !== "object") return {};
  return JSON.parse(JSON.stringify(record)) as Record<string, unknown>;
}

/**
 * Tombstone payload: the deletion is itself an edit, so it carries its own
 * timestamp and version. Keeping the row's old `updatedAt` would let an older
 * edit from another device win against the deletion.
 */
export function toDeletePayload(
  payload: Record<string, unknown>,
  baseVersion: number,
  now: Date = new Date()
): Record<string, unknown> {
  const deletedAt = typeof payload.deletedAt === "string" ? payload.deletedAt : now.toISOString();
  return { ...payload, deletedAt, updatedAt: deletedAt, version: baseVersion + 1 };
}

/**
 * Remote document id for a pushed entity. Every entity is keyed by its local
 * id EXCEPT `users`: the canonical profile document is `users/{firebaseUid}`,
 * so a fresh local UUID after a data wipe (or on a second device) can never
 * spawn a duplicate profile document for the same Firebase identity.
 */
export function resolveRemoteDocId(
  entity: string,
  entityId: string,
  payload?: Record<string, unknown> | null
): string {
  if (entity !== "users") return entityId;
  const source = payload ?? {};
  for (const key of ["firebaseUid", "uid", "userId"] as const) {
    const value = source[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return entityId;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * Pushes due outbox entries through the injected pusher.
 *
 * Idempotency contract: pushing the same entry twice must be safe. The
 * Firestore adapter writes docs keyed by entityId with merge semantics, so
 * a re-push after a crash between "remote write" and "markDone" simply
 * overwrites the same remote doc with the same payload.
 *
 * Entries for the same (entity, entityId) are collapsed to the newest one
 * (entries are assumed oldest-first): superseded entries are marked done
 * without a network call because the newest payload is a full-record
 * snapshot (or a delete tombstone).
 */
export async function processOutbox<E extends OutboxEntryLike>(
  entries: E[],
  pusher: SyncPusher<E>,
  store: OutboxStorePort,
  options: ProcessOutboxOptions = {}
): Promise<ProcessOutboxResult> {
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const capDelayMs = options.capDelayMs ?? DEFAULT_CAP_DELAY_MS;
  const now = options.now ?? new Date();

  const result: ProcessOutboxResult = {
    pushed: 0,
    retried: 0,
    deadLettered: 0,
    collapsed: 0,
    aborted: false,
  };
  if (entries.length === 0) return result;

  // Collapse duplicates: keep the last entry per entity+entityId.
  const latestByKey = new Map<string, E>();
  for (const entry of entries) {
    latestByKey.set(`${entry.entity}:${entry.entityId}`, entry);
  }
  const survivors: E[] = [];
  for (const entry of entries) {
    if (latestByKey.get(`${entry.entity}:${entry.entityId}`) === entry) {
      survivors.push(entry);
    } else {
      await store.markDone(entry.id);
      result.collapsed++;
    }
  }

  const pushOne = async (entry: E): Promise<void> => {
    try {
      await pusher.push(entry);
    } catch (error) {
      const message = errorMessage(error);
      const transient = isTransientSyncError(error);
      if (transient) result.aborted = true;
      const attemptsAfter = (entry.attempts ?? 0) + 1;
      if (!transient && attemptsAfter >= maxAttempts) {
        await store.markDead(entry.id, message);
        result.deadLettered++;
      } else {
        const nextAttemptAt = new Date(
          now.getTime() + computeBackoffMs(entry.attempts ?? 0, baseDelayMs, capDelayMs)
        );
        await store.reschedule(entry.id, nextAttemptAt, message);
        result.retried++;
      }
      return;
    }

    await store.markDone(entry.id);
    result.pushed++;
    // Best-effort local settle: never fail the push because of it.
    await options.onPushed?.(entry).catch(() => undefined);
  };

  const concurrency = Math.max(1, options.concurrency ?? 1);
  for (let i = 0; i < survivors.length && !result.aborted; i += concurrency) {
    await Promise.all(survivors.slice(i, i + concurrency).map(pushOne));
  }

  return result;
}

/** Overlap re-read on incremental pulls, to absorb clock skew between writers. */
export const PULL_OVERLAP_MS = 5 * 60 * 1000;
/** A full pull is still made this often, as a safety net. */
export const FULL_PULL_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export interface PullCursor {
  /** Start of the last full pull of this entity (ms). */
  fullAt: number;
  /** Highest server `syncedAt` seen (ms), 0 when nothing was ever received. */
  seen: number;
}

/** Lower bound for an incremental pull, or null when a full pull is due. */
export function resolvePullSince(
  cursor: PullCursor | null | undefined,
  now: number = Date.now()
): number | null {
  if (!cursor?.fullAt || now - cursor.fullAt >= FULL_PULL_INTERVAL_MS) return null;
  // Nothing received yet: whatever appears next was written after the full pull.
  return Math.max(0, (cursor.seen || cursor.fullAt) - PULL_OVERLAP_MS);
}

// ---------------------------------------------------------------------------
// Remote -> local merge decisions (used by pull / controlled restore import)
// ---------------------------------------------------------------------------

export interface SyncRecordLike {
  id: string;
  version?: number | null;
  updatedAt?: Date | string | number | null;
  deletedAt?: Date | string | number | null;
  syncStatus?: string | null;
}

export type MergeAction = "insert" | "update" | "skip" | "delete-local";

/**
 * Decides what to do with a remote record given the local row.
 *
 * Rules (last-writer-wins):
 * - no local row: insert (unless the remote row is a tombstone -> skip).
 * - remote tombstone (deletedAt set): delete local, unless a newer local
 *   pending edit exists (local edit wins / resurrection conflict, kept local).
 * - local pending edit newer than or as new as the remote: skip (keep local).
 * - higher remote version wins; equal version -> later updatedAt wins.
 * - otherwise skip.
 */
export function decideRemoteAction(
  local: SyncRecordLike | null,
  remote: SyncRecordLike
): MergeAction {
  const remoteDeleted = remote.deletedAt != null;
  if (!local) {
    return remoteDeleted ? "skip" : "insert";
  }

  const localTime = toTime(local.updatedAt);
  const remoteTime = toTime(remote.updatedAt);
  const localVersion = local.version ?? 0;
  const remoteVersion = remote.version ?? 0;
  const localPending = local.syncStatus === "pending";

  if (remoteDeleted) {
    if (localPending && localTime > remoteTime) return "skip";
    if (remoteVersion >= localVersion || remoteTime >= localTime) return "delete-local";
    return "skip";
  }

  if (localPending && localTime >= remoteTime) return "skip";
  if (remoteVersion > localVersion) return "update";
  if (remoteVersion === localVersion && remoteTime > localTime) return "update";
  return "skip";
}
