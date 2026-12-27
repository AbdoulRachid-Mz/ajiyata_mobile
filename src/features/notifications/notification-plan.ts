/**
 * Pure notification planning (Phase G): stable identifiers, reminder-time
 * parsing, budget alert levels and reconciliation plans. No expo-notifications
 * or storage imports — the scheduler service applies these plans, which
 * keeps restart/re-render dedupe logic unit-testable under Node.
 */

export type TranslateFn = (key: string, options?: Record<string, unknown>) => string;

import { selectNotificationVariant } from "./notification-variant";

export const DEFAULT_REMINDER_TIME = "08:00";
export const SAVINGS_REMINDER_TIME = "20:00";
export const MANAGED_NOTIFICATION_PREFIX = "ajiya:";

export interface ParsedReminderTime {
  hour: number;
  minute: number;
  /** Normalized "HH:mm" used inside stable identifiers. */
  normalized: string;
}

/** Parses "H:mm"/"HH:mm"; invalid input falls back to the 08:00 default. */
export function parseReminderTime(value: string | null | undefined): ParsedReminderTime {
  const fallback: ParsedReminderTime = { hour: 8, minute: 0, normalized: DEFAULT_REMINDER_TIME };
  if (!value) return fallback;
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(value.trim());
  if (!match) return fallback;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (!Number.isInteger(hour) || hour < 0 || hour > 23) return fallback;
  if (!Number.isInteger(minute) || minute < 0 || minute > 59) return fallback;
  return {
    hour,
    minute,
    normalized: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

export function dailyReminderIdentifier(userId: string | null | undefined, time: string): string {
  const { normalized } = parseReminderTime(time);
  return `${MANAGED_NOTIFICATION_PREFIX}daily:${userId || "local"}:${normalized}`;
}

export function savingsReminderIdentifier(userId: string | null | undefined): string {
  return `${MANAGED_NOTIFICATION_PREFIX}savings-daily:${userId || "local"}`;
}

export type BudgetAlertLevel = "warning" | "exceeded";

export function budgetAlertLevel(spent: number, limit: number): BudgetAlertLevel | null {
  if (!Number.isFinite(spent) || !Number.isFinite(limit) || limit <= 0) return null;
  if (spent > limit) return "exceeded";
  if (spent >= limit * 0.8) return "warning";
  return null;
}

function periodKey(periodStart: Date | string | number): string {
  const date = periodStart instanceof Date ? periodStart : new Date(periodStart);
  if (Number.isNaN(date.getTime())) return "unknown";
  return date.toISOString().slice(0, 10);
}

export function budgetAlertIdentifier(
  budgetId: string,
  level: BudgetAlertLevel,
  periodStart: Date | string | number
): string {
  return `${MANAGED_NOTIFICATION_PREFIX}budget:${budgetId}:${level}:${periodKey(periodStart)}`;
}

export function goalAchievedIdentifier(goalId: string, targetAmount: number): string {
  const target = Math.round((Number(targetAmount) || 0) * 100);
  return `${MANAGED_NOTIFICATION_PREFIX}goal-done:${goalId}:${target}`;
}

/** Weekdays (0 = Sunday) of the savings reminder: regular without being daily. */
export const SAVINGS_REMINDER_WEEKDAYS = [1, 3, 6];
export const EVERY_WEEKDAY = [0, 1, 2, 3, 4, 5, 6];

export interface PlannedNotification {
  /** `<base>:<slot>:<content hash>`: any wording or sound change yields a new id. */
  identifier: string;
  title: string;
  body: string;
}

/**
 * Reconciliation only compares identifiers, so the content is part of them:
 * switching language, sound or figures replaces the pending notification.
 */
export function contentIdentifier(base: string, ...content: string[]): string {
  let hash = 2166136261;
  for (const char of content.join("\u0000")) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  }
  return `${base}:${(hash >>> 0).toString(36)}`;
}

/**
 * One weekly notification per weekday instead of a single daily one, whose
 * wording the OS would repeat forever. They keep firing even if the app is
 * not opened for weeks.
 */
export function planWeeklyReminder(input: {
  baseIdentifier: string;
  weekdays: number[];
  variantCount: number;
  soundKey: string;
  content: (variant: number) => NotificationContent;
}): (PlannedNotification & { weekday: number })[] {
  const offset = selectNotificationVariant(input.baseIdentifier, input.variantCount);
  return input.weekdays.map((weekday, index) => {
    const content = input.content(((offset + index) % input.variantCount) + 1);
    return {
      weekday,
      ...content,
      identifier: contentIdentifier(
        `${input.baseIdentifier}:w${weekday}`,
        content.title,
        content.body,
        input.soundKey
      ),
    };
  });
}

export interface ReconciliationPlan {
  toSchedule: string[];
  toCancel: string[];
}

/**
 * Idempotent reconciliation: schedule desired ids that are missing, cancel
 * only OUR managed ids (prefix) that are no longer desired. Foreign
 * notifications (other prefixes) are never touched — no cancelAll.
 */
export function planReconciliation(
  existingIds: string[],
  desiredIds: string[],
  managedPrefix: string
): ReconciliationPlan {
  const existing = new Set(existingIds);
  const desired = new Set(desiredIds);
  return {
    toSchedule: desiredIds.filter((id) => !existing.has(id)),
    toCancel: existingIds.filter((id) => id.startsWith(managedPrefix) && !desired.has(id)),
  };
}

export interface BudgetAlertInput {
  id: string;
  categoryName?: string | null;
  spent: number;
  limit: number;
  periodStart: Date | string | number;
}

export interface PlannedBudgetAlert {
  identifier: string;
  budgetId: string;
  level: BudgetAlertLevel;
  percentage: number;
}

/**
 * Alerts to emit now: level reached and identifier not already fired.
 * Persisting fired identifiers (scheduler) makes re-renders/restarts safe.
 */
export function planBudgetAlerts(
  budgets: BudgetAlertInput[],
  firedIdentifiers: Set<string>
): PlannedBudgetAlert[] {
  const planned: PlannedBudgetAlert[] = [];
  for (const budget of budgets) {
    const level = budgetAlertLevel(budget.spent, budget.limit);
    if (!level) continue;
    const identifier = budgetAlertIdentifier(budget.id, level, budget.periodStart);
    if (firedIdentifiers.has(identifier)) continue;
    planned.push({
      identifier,
      budgetId: budget.id,
      level,
      // "exceeded" wordings announce the overrun, "warning" ones the usage.
      percentage: Math.max(
        1,
        Math.round((budget.spent / budget.limit) * 100) - (level === "exceeded" ? 100 : 0)
      ),
    });
  }
  return planned;
}

// ---------------------------------------------------------------------------
// Localized content builders (keys already present in all locales)
// ---------------------------------------------------------------------------

export interface NotificationContent {
  title: string;
  body: string;
}

/** Number of wordings available per message (see `notifications.variants`). */
export const VARIANT_COUNTS: Record<string, number> = { daily_reminder: 5, savings_daily: 4 };
const DEFAULT_VARIANT_COUNT = 2;

function translatedOrFallback(
  t: TranslateFn,
  key: string,
  fallbackKey: string,
  vars?: Record<string, unknown>
): string {
  const value = t(key, vars);
  if (typeof value === "string" && value.length > 0 && value !== key) return value;
  return t(fallbackKey, vars);
}

function variantContent(
  t: TranslateFn,
  variantGroup: string,
  seed: string | undefined,
  vars?: Record<string, unknown>
): NotificationContent {
  if (!seed) {
    return {
      title: t(`notifications.variants.${variantGroup}.variant_1.title`, vars),
      body: t(`notifications.variants.${variantGroup}.variant_1.body`, vars),
    };
  }
  const index =
    selectNotificationVariant(seed, VARIANT_COUNTS[variantGroup] ?? DEFAULT_VARIANT_COUNT) + 1;
  const key = `notifications.variants.${variantGroup}.variant_${index}`;
  const base = `notifications.variants.${variantGroup}.variant_1`;
  return {
    title: translatedOrFallback(t, `${key}.title`, `${base}.title`, vars),
    body: translatedOrFallback(t, `${key}.body`, `${base}.body`, vars),
  };
}

/** Content of a given variant (1-based), falling back to the first one. */
export function reminderVariantContent(
  t: TranslateFn,
  group: "daily_reminder" | "savings_daily",
  variant: number
): NotificationContent {
  const base = `notifications.variants.${group}`;
  return {
    title: translatedOrFallback(t, `${base}.variant_${variant}.title`, `${base}.variant_1.title`),
    body: translatedOrFallback(t, `${base}.variant_${variant}.body`, `${base}.variant_1.body`),
  };
}

export function dailyReminderContent(t: TranslateFn, seed?: string): NotificationContent {
  if (
    !seed ||
    t("notifications.variants.daily_reminder.variant_1.title") ===
      "notifications.variants.daily_reminder.variant_1.title"
  ) {
    return {
      title: t("notifications.daily_reminder.title"),
      body: t("notifications.daily_reminder.body"),
    };
  }
  return variantContent(t, "daily_reminder", seed);
}

export function savingsDailyContent(t: TranslateFn, seed?: string): NotificationContent {
  if (
    !seed ||
    t("notifications.variants.savings_daily.variant_1.title") ===
      "notifications.variants.savings_daily.variant_1.title"
  ) {
    return {
      title: t("notifications.savings_daily.title"),
      body: t("notifications.savings_daily.body"),
    };
  }
  return variantContent(t, "savings_daily", seed);
}

export function budgetAlertContent(
  t: TranslateFn,
  input: { level: BudgetAlertLevel; categoryName: string; percentage: number; seed?: string }
): NotificationContent {
  const baseKey =
    input.level === "exceeded" ? "notifications.budget_alert" : "notifications.budget_warning";
  const vars = { categoryName: input.categoryName, percentage: input.percentage };
  const group = input.level === "exceeded" ? "budget_alert" : "budget_warning";
  if (
    input.seed &&
    t(`notifications.variants.${group}.variant_1.title`) !==
      `notifications.variants.${group}.variant_1.title`
  ) {
    return variantContent(t, group, input.seed, vars);
  }
  return {
    title: t(`${baseKey}.title`),
    body: t(`${baseKey}.body`, vars),
  };
}

export function goalAchievedContent(
  t: TranslateFn,
  input: { goalTitle: string; amountLabel: string; seed?: string }
): NotificationContent {
  const vars = { goalTitle: input.goalTitle, amount: input.amountLabel };
  if (
    input.seed &&
    t("notifications.variants.goal_achieved.variant_1.title") !==
      "notifications.variants.goal_achieved.variant_1.title"
  ) {
    return variantContent(t, "goal_achieved", input.seed, vars);
  }
  return {
    title: t("notifications.goal_achieved.title"),
    body: t("notifications.goal_achieved.body", vars),
  };
}
