import { Storage } from "@/lib/storage";
import { db } from "@/db";
import { restorePoints } from "@/db/schema";
import { inArray } from "drizzle-orm";
import {
  applyAutoRestoreFailure,
  applyAutoRestoreSkipped,
  applyAutoRestoreSuccess,
  computeNextDueAt,
  disableAutoRestore,
  enableAutoRestore,
  evaluateAutoRestoreDue,
  getAutoRestorePeriodKey,
  normalizeAutoRestoreConfig,
  setAutoRestoreFrequency,
  type AutoRestoreConfig,
  type AutoRestoreFrequency,
} from "./auto-restore-policy";
import { createLocalRestorePoint } from "./restore.service";

const AUTO_RESTORE_CONFIG_PREFIX = "ajiya_auto_restore_v1";
const AUTO_RESTORE_LOCK_PREFIX = "ajiya_auto_restore_lock_v1";
const LOCK_TTL_MS = 5 * 60 * 1000;

type AutoRestoreScope = {
  userId?: string | null;
  firebaseUid?: string | null;
  deviceId?: string | null;
};

function scopeKey(userId?: string | null): string {
  return userId && userId.trim() ? userId.trim() : "guest";
}

function configKey(userId?: string | null): string {
  return `${AUTO_RESTORE_CONFIG_PREFIX}:${scopeKey(userId)}`;
}

function lockKey(userId?: string | null): string {
  return `${AUTO_RESTORE_LOCK_PREFIX}:${scopeKey(userId)}`;
}

export async function getAutoRestoreConfig(userId?: string | null): Promise<AutoRestoreConfig> {
  const raw = await Storage.getItem<unknown>(configKey(userId));
  return normalizeAutoRestoreConfig(raw);
}

export async function saveAutoRestoreConfig(
  userId: string | null | undefined,
  config: AutoRestoreConfig
): Promise<AutoRestoreConfig> {
  const normalized = normalizeAutoRestoreConfig(config);
  await Storage.setItem(configKey(userId), normalized);
  return normalized;
}

export async function setAutoRestoreEnabled(
  userId: string | null | undefined,
  enabled: boolean,
  now: Date = new Date()
): Promise<AutoRestoreConfig> {
  const current = await getAutoRestoreConfig(userId);
  const next = enabled ? enableAutoRestore(current, now) : disableAutoRestore(current);
  return saveAutoRestoreConfig(userId, next);
}

export async function updateAutoRestoreFrequency(
  userId: string | null | undefined,
  frequency: AutoRestoreFrequency,
  now: Date = new Date()
): Promise<AutoRestoreConfig> {
  const current = await getAutoRestoreConfig(userId);
  const next = setAutoRestoreFrequency(current, frequency, now);
  return saveAutoRestoreConfig(userId, next);
}

async function acquireLock(userId?: string | null, now: Date = new Date()): Promise<boolean> {
  const key = lockKey(userId);
  const existing = await Storage.getItem<{ at?: string }>(key);
  const at = existing?.at ? new Date(existing.at) : null;
  if (at && !Number.isNaN(at.getTime()) && now.getTime() - at.getTime() < LOCK_TTL_MS) {
    return false;
  }
  await Storage.setItem(key, { at: now.toISOString() });
  return true;
}

async function releaseLock(userId?: string | null): Promise<void> {
  await Storage.removeItem(lockKey(userId));
}

async function hasRestoreInProgress(): Promise<boolean> {
  try {
    const rows = (await db
      .select({ id: restorePoints.id, status: restorePoints.status })
      .from(restorePoints)
      .where(inArray(restorePoints.status, ["restoring", "validating", "creating"]))) as Array<{
      id: string;
      status: string;
    }>;
    // "creating" can be a legitimate cloud upload; block only local-sensitive states.
    return rows.some((row) => row.status === "restoring" || row.status === "validating");
  } catch {
    return false;
  }
}

export type AutoRestoreRunResult = {
  ran: boolean;
  reason: string;
  config: AutoRestoreConfig;
  restorePointId?: string | null;
};

export async function runAutoRestoreIfDue(
  scope: AutoRestoreScope,
  options?: { now?: Date; force?: boolean }
): Promise<AutoRestoreRunResult> {
  const now = options?.now ?? new Date();
  const userId = scope.userId ?? null;
  const config = await getAutoRestoreConfig(userId);

  const restoreInProgress = await hasRestoreInProgress();
  const decision = evaluateAutoRestoreDue({
    config,
    now,
    restoreInProgress,
  });

  const periodKey =
    decision.periodKey ??
    (decision.dueAt ? getAutoRestorePeriodKey(decision.dueAt, config.frequency) : null);

  if (!options?.force) {
    if (!decision.shouldRun) {
      // Keep nextDueAt populated for enabled configs that were never scheduled.
      if (config.enabled && !config.nextDueAt) {
        const next = {
          ...config,
          nextDueAt: config.lastSuccessAt
            ? computeNextDueAt(config.lastSuccessAt, config.frequency)
            : now.toISOString(),
        };
        await saveAutoRestoreConfig(userId, next);
        return { ran: false, reason: decision.reason, config: next };
      }
      if (decision.reason === "already_created_for_period" && periodKey) {
        const next = applyAutoRestoreSkipped(config, {
          at: now,
          reason: decision.reason,
          nextDueAt: computeNextDueAt(decision.dueAt ?? now, config.frequency),
        });
        await saveAutoRestoreConfig(userId, next);
        return { ran: false, reason: decision.reason, config: next };
      }
      return { ran: false, reason: decision.reason, config };
    }
    if (
      config.lastStatus === "success" &&
      config.lastPeriodKey &&
      periodKey &&
      config.lastPeriodKey === periodKey
    ) {
      const next = applyAutoRestoreSkipped(config, {
        at: now,
        reason: "already_created_for_period",
        nextDueAt: computeNextDueAt(decision.dueAt ?? now, config.frequency),
      });
      await saveAutoRestoreConfig(userId, next);
      return { ran: false, reason: "already_created_for_period", config: next };
    }
  }

  const locked = await acquireLock(userId, now);
  if (!locked) {
    return { ran: false, reason: "locked", config };
  }

  try {
    // Re-read after lock to avoid duplicate work across app starts.
    const latest = await getAutoRestoreConfig(userId);
    const latestDecision = evaluateAutoRestoreDue({
      config: latest,
      now,
      restoreInProgress: await hasRestoreInProgress(),
    });
    const latestPeriodKey =
      latestDecision.periodKey ??
      (latestDecision.dueAt
        ? getAutoRestorePeriodKey(latestDecision.dueAt, latest.frequency)
        : null);

    if (!options?.force) {
      if (!latestDecision.shouldRun) {
        return { ran: false, reason: latestDecision.reason, config: latest };
      }
      if (
        latest.lastStatus === "success" &&
        latest.lastPeriodKey &&
        latestPeriodKey &&
        latest.lastPeriodKey === latestPeriodKey
      ) {
        return { ran: false, reason: "already_created_for_period", config: latest };
      }
    }

    const created = await createLocalRestorePoint({
      userId: scope.userId ?? null,
      firebaseUid: scope.firebaseUid ?? null,
      deviceId: scope.deviceId ?? null,
      isAutomatic: true,
      name: "Auto backup",
      description: `Automatic restore point (${latest.frequency})`,
    });

    const success = applyAutoRestoreSuccess(latest, {
      completedAt: new Date(),
      periodKey: latestPeriodKey,
    });
    await saveAutoRestoreConfig(userId, success);
    return { ran: true, reason: "created", config: success, restorePointId: created.record.id };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const latest = await getAutoRestoreConfig(userId);
    const failed = applyAutoRestoreFailure(latest, { attemptedAt: now, error: message });
    await saveAutoRestoreConfig(userId, failed);
    return { ran: false, reason: "failed", config: failed };
  } finally {
    await releaseLock(userId);
  }
}
