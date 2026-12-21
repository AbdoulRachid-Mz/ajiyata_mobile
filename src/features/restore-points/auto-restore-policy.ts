// Pure scheduling/idempotency rules for automatic local restore points.
// No IO, no React, no native APIs: unit-testable.

export type AutoRestoreFrequency = "every_2_days" | "weekly" | "monthly";

export const AUTO_RESTORE_FREQUENCIES: readonly AutoRestoreFrequency[] = [
  "every_2_days",
  "weekly",
  "monthly",
] as const;

export const DEFAULT_AUTO_RESTORE_FREQUENCY: AutoRestoreFrequency = "weekly";

export interface AutoRestoreConfig {
  enabled: boolean;
  frequency: AutoRestoreFrequency;
  /** ISO timestamp of the last successful automatic restore point. */
  lastSuccessAt: string | null;
  /** ISO timestamp of the last attempt (success or failure). */
  lastAttemptAt: string | null;
  /** ISO timestamp of the next due run (computed from last success). */
  nextDueAt: string | null;
  /** Status of the last attempt. */
  lastStatus: "idle" | "success" | "failed" | "skipped";
  lastError: string | null;
  /** Idempotency key of the last successful automatic backup period. */
  lastPeriodKey: string | null;
}

export const DEFAULT_AUTO_RESTORE_CONFIG: AutoRestoreConfig = {
  enabled: false,
  frequency: DEFAULT_AUTO_RESTORE_FREQUENCY,
  lastSuccessAt: null,
  lastAttemptAt: null,
  nextDueAt: null,
  lastStatus: "idle",
  lastError: null,
  lastPeriodKey: null,
};

export function isAutoRestoreFrequency(value: unknown): value is AutoRestoreFrequency {
  return value === "every_2_days" || value === "weekly" || value === "monthly";
}

export function normalizeAutoRestoreConfig(raw: unknown): AutoRestoreConfig {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_AUTO_RESTORE_CONFIG };
  const value = raw as Partial<AutoRestoreConfig>;
  const frequency = isAutoRestoreFrequency(value.frequency)
    ? value.frequency
    : DEFAULT_AUTO_RESTORE_FREQUENCY;
  const lastStatus =
    value.lastStatus === "success" ||
    value.lastStatus === "failed" ||
    value.lastStatus === "skipped"
      ? value.lastStatus
      : "idle";

  return {
    enabled: value.enabled === true,
    frequency,
    lastSuccessAt: typeof value.lastSuccessAt === "string" ? value.lastSuccessAt : null,
    lastAttemptAt: typeof value.lastAttemptAt === "string" ? value.lastAttemptAt : null,
    nextDueAt: typeof value.nextDueAt === "string" ? value.nextDueAt : null,
    lastStatus,
    lastError: typeof value.lastError === "string" ? value.lastError : null,
    lastPeriodKey: typeof value.lastPeriodKey === "string" ? value.lastPeriodKey : null,
  };
}

function toValidDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

/** Adds calendar days in local time (keeps local day boundary stable). */
export function addDays(date: Date, days: number): Date {
  const out = new Date(date);
  out.setDate(out.getDate() + days);
  return out;
}

/** Adds calendar months in local time, clamping to end-of-month. */
export function addMonths(date: Date, months: number): Date {
  const year = date.getFullYear();
  const month = date.getMonth() + months;
  const day = date.getDate();
  const hour = date.getHours();
  const minute = date.getMinutes();
  const second = date.getSeconds();
  const ms = date.getMilliseconds();
  const first = new Date(year, month, 1, hour, minute, second, ms);
  const lastDay = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  first.setDate(Math.min(day, lastDay));
  return first;
}

export function computeNextDueAt(
  from: Date | string,
  frequency: AutoRestoreFrequency
): string | null {
  const base = toValidDate(from);
  if (!base) return null;
  const next =
    frequency === "every_2_days"
      ? addDays(base, 2)
      : frequency === "weekly"
        ? addDays(base, 7)
        : addMonths(base, 1);
  return next.toISOString();
}

/**
 * Idempotency period key. A given due period should create at most one
 * automatic restore point per scope.
 */
export function getAutoRestorePeriodKey(
  dueAt: Date | string,
  frequency: AutoRestoreFrequency
): string | null {
  const date = toValidDate(dueAt);
  if (!date) return null;
  const day = startOfLocalDay(date);
  if (frequency === "monthly") {
    const y = day.getFullYear();
    const m = String(day.getMonth() + 1).padStart(2, "0");
    return `monthly:${y}-${m}`;
  }
  const y = day.getFullYear();
  const m = String(day.getMonth() + 1).padStart(2, "0");
  const d = String(day.getDate()).padStart(2, "0");
  return `${frequency}:${y}-${m}-${d}`;
}

export interface AutoRestoreDueInput {
  config: AutoRestoreConfig;
  now?: Date | string;
  /** True while a restore is running or local data is being replaced. */
  restoreInProgress?: boolean;
  /** True while a sync-critical operation should block auto backup. */
  syncInProgress?: boolean;
  /** Existing automatic restore point period keys (successful/known). */
  existingPeriodKeys?: readonly string[];
}

export interface AutoRestoreDueDecision {
  shouldRun: boolean;
  reason:
    | "disabled"
    | "restore_in_progress"
    | "sync_in_progress"
    | "not_due"
    | "already_created_for_period"
    | "due";
  dueAt: string | null;
  periodKey: string | null;
}

export function evaluateAutoRestoreDue(input: AutoRestoreDueInput): AutoRestoreDueDecision {
  const config = normalizeAutoRestoreConfig(input.config);
  const now = toValidDate(input.now ?? new Date()) ?? new Date();
  const dueAt =
    config.nextDueAt ??
    (config.lastSuccessAt ? computeNextDueAt(config.lastSuccessAt, config.frequency) : null);
  const periodKey = dueAt ? getAutoRestorePeriodKey(dueAt, config.frequency) : null;

  if (!config.enabled) {
    return { shouldRun: false, reason: "disabled", dueAt, periodKey };
  }
  if (input.restoreInProgress) {
    return { shouldRun: false, reason: "restore_in_progress", dueAt, periodKey };
  }
  if (input.syncInProgress) {
    return { shouldRun: false, reason: "sync_in_progress", dueAt, periodKey };
  }
  if (!dueAt) {
    // Enabled but never successfully backed up: schedule from "now" is handled by caller.
    return {
      shouldRun: true,
      reason: "due",
      dueAt: now.toISOString(),
      periodKey: getAutoRestorePeriodKey(now, config.frequency),
    };
  }
  if (now.getTime() < new Date(dueAt).getTime()) {
    return { shouldRun: false, reason: "not_due", dueAt, periodKey };
  }
  if (periodKey && input.existingPeriodKeys?.includes(periodKey)) {
    return { shouldRun: false, reason: "already_created_for_period", dueAt, periodKey };
  }
  return { shouldRun: true, reason: "due", dueAt, periodKey };
}

export function applyAutoRestoreSuccess(
  config: AutoRestoreConfig,
  input: { completedAt: Date | string; periodKey: string | null }
): AutoRestoreConfig {
  const completedAt = toValidDate(input.completedAt) ?? new Date();
  const normalized = normalizeAutoRestoreConfig(config);
  return {
    ...normalized,
    lastSuccessAt: completedAt.toISOString(),
    lastAttemptAt: completedAt.toISOString(),
    nextDueAt: computeNextDueAt(completedAt, normalized.frequency),
    lastStatus: "success",
    lastError: null,
    lastPeriodKey: input.periodKey ?? normalized.lastPeriodKey,
  };
}

export function applyAutoRestoreFailure(
  config: AutoRestoreConfig,
  input: { attemptedAt: Date | string; error: string }
): AutoRestoreConfig {
  const attemptedAt = toValidDate(input.attemptedAt) ?? new Date();
  const normalized = normalizeAutoRestoreConfig(config);
  return {
    ...normalized,
    lastAttemptAt: attemptedAt.toISOString(),
    // Do not advance nextDueAt on failure: it remains due for retry.
    nextDueAt:
      normalized.nextDueAt ??
      (normalized.lastSuccessAt
        ? computeNextDueAt(normalized.lastSuccessAt, normalized.frequency)
        : attemptedAt.toISOString()),
    lastStatus: "failed",
    lastError: input.error.slice(0, 500),
  };
}

export function applyAutoRestoreSkipped(
  config: AutoRestoreConfig,
  input: { at: Date | string; reason: string; nextDueAt?: string | null }
): AutoRestoreConfig {
  const at = toValidDate(input.at) ?? new Date();
  const normalized = normalizeAutoRestoreConfig(config);
  return {
    ...normalized,
    lastAttemptAt: at.toISOString(),
    lastStatus: "skipped",
    lastError: input.reason.slice(0, 500),
    nextDueAt: input.nextDueAt === undefined ? normalized.nextDueAt : input.nextDueAt,
  };
}

export function enableAutoRestore(
  config: AutoRestoreConfig,
  now: Date | string = new Date()
): AutoRestoreConfig {
  const normalized = normalizeAutoRestoreConfig(config);
  const base = toValidDate(now) ?? new Date();
  const nextDueAt =
    normalized.nextDueAt ??
    (normalized.lastSuccessAt
      ? computeNextDueAt(normalized.lastSuccessAt, normalized.frequency)
      : base.toISOString());
  return {
    ...normalized,
    enabled: true,
    nextDueAt,
    lastError: null,
    lastStatus: normalized.lastStatus === "failed" ? "idle" : normalized.lastStatus,
  };
}

export function disableAutoRestore(config: AutoRestoreConfig): AutoRestoreConfig {
  return { ...normalizeAutoRestoreConfig(config), enabled: false };
}

export function setAutoRestoreFrequency(
  config: AutoRestoreConfig,
  frequency: AutoRestoreFrequency,
  now: Date | string = new Date()
): AutoRestoreConfig {
  const normalized = normalizeAutoRestoreConfig(config);
  const base = toValidDate(normalized.lastSuccessAt) ?? toValidDate(now) ?? new Date();
  return {
    ...normalized,
    frequency,
    nextDueAt: computeNextDueAt(base, frequency),
  };
}
