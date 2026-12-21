/**
 * Server-side usage aggregation for Ajiya Ta (aggregated model).
 *
 * The mobile client maintains ONE document per user, `users_usages/{uid}`,
 * applying locally sealed batches inside a Firestore transaction guarded by
 * a monotone per-user sequence (`lastAppliedSequence`). This function keeps
 * the global dashboard statistics in sync with that document:
 *
 *   - It triggers on `users_usages/{uid}` writes (never writes back to that
 *     collection, so there is no trigger loop).
 *   - A per-user processed marker (`usage_processed/{uid}`) stores the last
 *     sequence and cumulative snapshot already folded into the globals.
 *     Only the delta between the new cumulative totals and the marker is
 *     added, inside one transaction, so at-least-once delivery and retries
 *     cannot double count.
 *
 * Writes only to server-owned documents:
 *   - `app_statistics/global` (totals, breakdowns, last activity)
 *   - `app_settings/global` mirrors (totalInstallations, totalActiveUsers,
 *     lastStatisticsUpdate) consumed by the Admin dashboard
 *   - `usage_processed/{uid}` idempotency markers (one per user, bounded)
 *
 * NOTE: source only. Deployment requires the project owner to configure
 * Firebase Blaze billing, install dependencies and run `firebase deploy`.
 * Until deployed, per-user aggregate documents still accumulate correctly;
 * only the global mirrors lag.
 */
import { initializeApp } from "firebase-admin/app";
import { FieldValue, Timestamp, getFirestore } from "firebase-admin/firestore";
import { onDocumentWritten } from "firebase-functions/v2/firestore";

initializeApp();

const REGION = process.env.FUNCTIONS_REGION || "us-central1";

function asDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (
    typeof value === "object" &&
    value !== null &&
    "toDate" in value &&
    typeof (value as { toDate: unknown }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate();
  }
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }
  return null;
}

function asInt(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function asCountMap(value: unknown): Record<string, number> {
  if (!value || typeof value !== "object") return {};
  const out: Record<string, number> = {};
  for (const [key, v] of Object.entries(value as Record<string, unknown>)) {
    const n = asInt(v);
    if (n > 0) out[key] = n;
  }
  return out;
}

function deltaMap(
  current: Record<string, number>,
  previous: Record<string, number>
): Record<string, number> {
  const delta: Record<string, number> = {};
  for (const [key, value] of Object.entries(current)) {
    const d = value - (previous[key] ?? 0);
    if (d > 0) delta[key] = d;
  }
  return delta;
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

function maxCounts(a: Record<string, number>, b: Record<string, number>): Record<string, number> {
  const out = { ...a };
  for (const [key, value] of Object.entries(b)) {
    out[key] = Math.max(out[key] ?? 0, value);
  }
  return out;
}

export const aggregateUsageEvents = onDocumentWritten(
  {
    document: "users_usages/{uid}",
    region: REGION,
  },
  async (event) => {
    const uid = event.params.uid;
    const after = event.data?.after;
    if (!after || !after.exists) return; // deletes are ignored (append-only analytics)

    const data = after.data() as Record<string, any> | undefined;
    if (!data) return;

    const sequence = asInt(data.lastAppliedSequence);
    if (sequence < 1) return;
    const totalOpens = asInt(data.totalAppOpens);
    const totalSessions = asInt(data.totalSessions);
    const byPlatformNow = asCountMap(data.byPlatform);
    const byVersionNow = asCountMap(data.byVersion);
    const lastActiveAt = asDate(data.lastActiveAt) ?? asDate(data.lastOpenAt);
    const now = Timestamp.now();

    const db = getFirestore();
    const processedRef = db.collection("usage_processed").doc(uid);
    const statsRef = db.collection("app_statistics").doc("global");
    const settingsRef = db.collection("app_settings").doc("global");

    await db.runTransaction(async (tx) => {
      const [processedSnap, statsSnap] = await Promise.all([
        tx.get(processedRef),
        tx.get(statsRef),
      ]);

      const prev = processedSnap.exists ? (processedSnap.data() as Record<string, any>) : null;
      const prevSequence = prev ? asInt(prev.lastSequence) : 0;
      if (sequence <= prevSequence) return; // already folded into the globals

      const prevOpens = prev ? asInt(prev.totalAppOpens) : 0;
      const prevSessions = prev ? asInt(prev.totalSessions) : 0;
      const prevPlatform = prev ? asCountMap(prev.byPlatform) : {};
      const prevVersion = prev ? asCountMap(prev.byVersion) : {};

      const opensDelta = Math.max(0, totalOpens - prevOpens);
      const sessionsDelta = Math.max(0, totalSessions - prevSessions);
      const platformDelta = deltaMap(byPlatformNow, prevPlatform);
      const versionDelta = deltaMap(byVersionNow, prevVersion);
      const isNewUser = !prev;

      const stats = statsSnap.exists ? (statsSnap.data() as Record<string, any>) : {};
      const prevLastActivity = asDate(stats.lastActivityAt);
      const lastActivityAt =
        lastActiveAt && (!prevLastActivity || lastActiveAt.getTime() > prevLastActivity.getTime())
          ? Timestamp.fromDate(lastActiveAt)
          : stats.lastActivityAt;

      tx.set(
        statsRef,
        {
          totalAppOpens: FieldValue.increment(opensDelta),
          totalSessions: FieldValue.increment(sessionsDelta),
          // Kept for backward compatibility with existing dashboard fields.
          totalEvents: FieldValue.increment(opensDelta),
          byPlatform: mergeCounts(asCountMap(stats.byPlatform), platformDelta),
          byVersion: mergeCounts(asCountMap(stats.byVersion), versionDelta),
          ...(lastActivityAt ? { lastActivityAt } : {}),
          updatedAt: now,
          // First processed batch for this user: count the user (and, as an
          // approximation in the aggregated model, one installation).
          ...(isNewUser ? { totalActiveUsers: FieldValue.increment(1) } : {}),
          ...(isNewUser ? { totalInstallations: FieldValue.increment(1) } : {}),
        },
        { merge: true }
      );

      tx.set(
        settingsRef,
        {
          lastStatisticsUpdate: now,
          ...(isNewUser ? { totalInstallations: FieldValue.increment(1) } : {}),
          ...(isNewUser ? { totalActiveUsers: FieldValue.increment(1) } : {}),
        },
        { merge: true }
      );

      tx.set(processedRef, {
        firebaseUid: uid,
        lastSequence: sequence,
        totalAppOpens: Math.max(prevOpens, totalOpens),
        totalSessions: Math.max(prevSessions, totalSessions),
        byPlatform: maxCounts(prevPlatform, byPlatformNow),
        byVersion: maxCounts(prevVersion, byVersionNow),
        lastActiveAt: lastActiveAt ? Timestamp.fromDate(lastActiveAt) : now,
        updatedAt: now,
      });
    });
  }
);
