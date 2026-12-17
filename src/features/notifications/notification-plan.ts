/**
 * Pure notification planning (Phase G): stable identifiers, reminder-time
 * parsing, budget alert levels and reconciliation plans. No expo-notifications
 * or storage imports — the scheduler service applies these plans, which
 * keeps restart/re-render dedupe logic unit-testable under Node.
 */

export type TranslateFn = (key: string, options?: Record<string, unknown>) => string;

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
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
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
      percentage: Math.round((budget.spent / budget.limit) * 100),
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

export function dailyReminderContent(t: TranslateFn): NotificationContent {
  return {
    title: t("notifications.daily_reminder.title"),
    body: t("notifications.daily_reminder.body"),
  };
}

export function savingsDailyContent(t: TranslateFn): NotificationContent {
  return {
    title: t("notifications.savings_daily.title"),
    body: t("notifications.savings_daily.body"),
  };
}

export function budgetAlertContent(
  t: TranslateFn,
  input: { level: BudgetAlertLevel; categoryName: string; percentage: number }
): NotificationContent {
  const baseKey =
    input.level === "exceeded" ? "notifications.budget_alert" : "notifications.budget_warning";
  return {
    title: t(`${baseKey}.title`),
    body: t(`${baseKey}.body`, {
      categoryName: input.categoryName,
      percentage: input.percentage,
    }),
  };
}

export function goalAchievedContent(
  t: TranslateFn,
  input: { goalTitle: string; amountLabel: string }
): NotificationContent {
  return {
    title: t("notifications.goal_achieved.title"),
    body: t("notifications.goal_achieved.body", {
      goalTitle: input.goalTitle,
      amount: input.amountLabel,
    }),
  };
}
