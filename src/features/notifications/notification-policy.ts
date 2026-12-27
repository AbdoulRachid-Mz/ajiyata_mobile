// Central notification frequency / quiet-hours / category policy (pure).
// Applied by the single notification scheduler before scheduling or emitting.

import { parseReminderTime } from "./notification-plan";

export type NotificationCategory =
  | "daily_reminder"
  | "savings_reminder"
  | "budget_alerts"
  | "goal_alerts"
  | "sync"
  | "tips";

export interface NotificationCategoryPrefs {
  daily_reminder: boolean;
  savings_reminder: boolean;
  budget_alerts: boolean;
  goal_alerts: boolean;
  sync: boolean;
  tips: boolean;
}

export interface QuietHoursConfig {
  enabled: boolean;
  /** Local time "HH:mm" inclusive start. Overnight ranges supported. */
  start: string;
  /** Local time "HH:mm" exclusive end. */
  end: string;
}

export interface NotificationFrequencyPolicy {
  maxPerDay: number;
  maxPerWeek: number;
  /** Minimum gap between two non-scheduled (immediate) notifications. */
  minIntervalMinutes: number;
  /** Skip immediate notifications if the user was active in-app recently. */
  recentActivityMinutes: number;
  categories: NotificationCategoryPrefs;
  quietHours: QuietHoursConfig;
}

export interface NotificationPolicyState {
  schemaVersion: 1;
  policy: NotificationFrequencyPolicy;
  /** Epoch ms timestamps of emitted immediate notifications (bounded). */
  recentSends: number[];
}

export const NOTIFICATION_POLICY_STORAGE_KEY = "ajiya_notif_policy_v1";
export const MAX_RECENT_SENDS = 100;

export const DEFAULT_NOTIFICATION_POLICY: NotificationFrequencyPolicy = {
  maxPerDay: 4,
  maxPerWeek: 14,
  minIntervalMinutes: 60,
  recentActivityMinutes: 15,
  categories: {
    daily_reminder: true,
    savings_reminder: true,
    budget_alerts: true,
    goal_alerts: true,
    sync: false,
    tips: true,
  },
  quietHours: {
    enabled: true,
    start: "22:00",
    end: "07:00",
  },
};

export function defaultNotificationPolicyState(): NotificationPolicyState {
  return { schemaVersion: 1, policy: clonePolicy(DEFAULT_NOTIFICATION_POLICY), recentSends: [] };
}

export function clonePolicy(policy: NotificationFrequencyPolicy): NotificationFrequencyPolicy {
  return {
    ...policy,
    categories: { ...policy.categories },
    quietHours: { ...policy.quietHours },
  };
}

export function normalizePolicyState(raw: unknown): NotificationPolicyState {
  const base = defaultNotificationPolicyState();
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<NotificationPolicyState>;
  const p = (r.policy ?? {}) as Partial<NotificationFrequencyPolicy>;
  const clamp = (value: unknown, fallback: number, min: number, max: number) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };
  return {
    schemaVersion: 1,
    policy: {
      maxPerDay: clamp(p.maxPerDay, base.policy.maxPerDay, 1, 12),
      maxPerWeek: clamp(p.maxPerWeek, base.policy.maxPerWeek, 1, 40),
      minIntervalMinutes: clamp(p.minIntervalMinutes, base.policy.minIntervalMinutes, 5, 1440),
      recentActivityMinutes: clamp(
        p.recentActivityMinutes,
        base.policy.recentActivityMinutes,
        0,
        240
      ),
      categories: {
        daily_reminder: p.categories?.daily_reminder ?? base.policy.categories.daily_reminder,
        savings_reminder: p.categories?.savings_reminder ?? base.policy.categories.savings_reminder,
        budget_alerts: p.categories?.budget_alerts ?? base.policy.categories.budget_alerts,
        goal_alerts: p.categories?.goal_alerts ?? base.policy.categories.goal_alerts,
        sync: p.categories?.sync ?? base.policy.categories.sync,
        tips: p.categories?.tips ?? base.policy.categories.tips,
      },
      quietHours: {
        enabled:
          p.quietHours?.enabled === undefined
            ? base.policy.quietHours.enabled
            : p.quietHours.enabled === true,
        start: parseReminderTime(p.quietHours?.start ?? base.policy.quietHours.start).normalized,
        end: parseReminderTime(p.quietHours?.end ?? base.policy.quietHours.end).normalized,
      },
    },
    recentSends: Array.isArray(r.recentSends)
      ? r.recentSends
          .filter((v) => typeof v === "number" && Number.isFinite(v))
          .slice(-MAX_RECENT_SENDS)
      : [],
  };
}

export function minutesOfDay(time: string): number {
  const parsed = parseReminderTime(time);
  return parsed.hour * 60 + parsed.minute;
}

/** Whether local time `now` falls inside quiet hours. Supports overnight. */
export function isQuietHour(now: Date, quiet: QuietHoursConfig): boolean {
  if (!quiet.enabled) return false;
  const start = minutesOfDay(quiet.start);
  const end = minutesOfDay(quiet.end);
  if (start === end) return false;
  const current = now.getHours() * 60 + now.getMinutes();
  if (start < end) return current >= start && current < end;
  return current >= start || current < end;
}

/**
 * If a scheduled local reminder falls inside quiet hours, move it to the end
 * of quiet hours (preserves the user's chosen default outside quiet hours).
 */
export function adjustScheduledTimeForQuietHours(
  time: string,
  quiet: QuietHoursConfig
): { time: string; adjusted: boolean } {
  const parsed = parseReminderTime(time);
  if (!quiet.enabled) return { time: parsed.normalized, adjusted: false };
  const start = minutesOfDay(quiet.start);
  const end = minutesOfDay(quiet.end);
  if (start === end) return { time: parsed.normalized, adjusted: false };
  const current = parsed.hour * 60 + parsed.minute;
  const inQuiet =
    start < end ? current >= start && current < end : current >= start || current < end;
  if (!inQuiet) return { time: parsed.normalized, adjusted: false };
  const endParsed = parseReminderTime(quiet.end);
  return { time: endParsed.normalized, adjusted: true };
}

export function startOfLocalDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
}

/** Monday-start local week. */
export function startOfLocalWeek(now: Date): Date {
  const day = now.getDay();
  const diff = (day + 6) % 7;
  const start = startOfLocalDay(now);
  start.setDate(start.getDate() - diff);
  return start;
}

export interface ImmediatePolicyInput {
  category: NotificationCategory;
  now?: Date;
  lastAppActiveAt?: number | null;
  /** True bypasses frequency caps (test/manual actions only if allowed). */
  bypassCaps?: boolean;
}

export interface ImmediatePolicyDecision {
  allowed: boolean;
  reason:
    | "allowed"
    | "category_disabled"
    | "quiet_hours"
    | "recent_activity"
    | "min_interval"
    | "daily_cap"
    | "weekly_cap";
}

/**
 * Central guard for immediate notifications. Scheduled daily reminders are
 * reconciled separately (category enabled + quiet-hours-adjusted time).
 */
export function evaluateImmediatePolicy(
  state: NotificationPolicyState,
  input: ImmediatePolicyInput
): ImmediatePolicyDecision {
  const now = input.now ?? new Date();
  const { policy } = state;
  if (!policy.categories[input.category]) {
    return { allowed: false, reason: "category_disabled" };
  }
  if (isQuietHour(now, policy.quietHours)) {
    return { allowed: false, reason: "quiet_hours" };
  }
  if (
    policy.recentActivityMinutes > 0 &&
    typeof input.lastAppActiveAt === "number" &&
    now.getTime() - input.lastAppActiveAt < policy.recentActivityMinutes * 60_000
  ) {
    return { allowed: false, reason: "recent_activity" };
  }
  if (input.bypassCaps) return { allowed: true, reason: "allowed" };

  const dayStart = startOfLocalDay(now).getTime();
  const weekStart = startOfLocalWeek(now).getTime();
  const last = state.recentSends[state.recentSends.length - 1];
  if (typeof last === "number") {
    const gapMs = policy.minIntervalMinutes * 60_000;
    if (now.getTime() - last < gapMs) {
      return { allowed: false, reason: "min_interval" };
    }
  }
  const todayCount = state.recentSends.filter((t) => t >= dayStart).length;
  if (todayCount >= policy.maxPerDay) {
    return { allowed: false, reason: "daily_cap" };
  }
  const weekCount = state.recentSends.filter((t) => t >= weekStart).length;
  if (weekCount >= policy.maxPerWeek) {
    return { allowed: false, reason: "weekly_cap" };
  }
  return { allowed: true, reason: "allowed" };
}

/** An alert postponed longer than this would describe an outdated situation. */
export const MAX_ALERT_DELAY_MS = 24 * 60 * 60 * 1000;
/** Local hour at which alerts resume the day after a cap was reached. */
const NEXT_DAY_HOUR = 9;

function endOfQuietHours(from: Date, quiet: QuietHoursConfig): Date {
  const end = minutesOfDay(quiet.end);
  const result = startOfLocalDay(from);
  result.setHours(Math.floor(end / 60), end % 60);
  if (result.getTime() <= from.getTime()) result.setDate(result.getDate() + 1);
  return result;
}

/**
 * Earliest moment an alert may be delivered, or null when its category is off
 * or the wait would exceed MAX_ALERT_DELAY_MS.
 *
 * Alerts are computed while the app is open, i.e. always inside the "recent
 * activity" window: refusing them there would mean never sending any, so they
 * are postponed to the end of the blocking window instead.
 */
export function resolveImmediateSendTime(
  state: NotificationPolicyState,
  input: ImmediatePolicyInput
): Date | null {
  const now = input.now ?? new Date();
  const { policy } = state;
  let at = now;
  if (typeof input.lastAppActiveAt === "number") {
    const quietUntil = input.lastAppActiveAt + policy.recentActivityMinutes * 60_000;
    if (quietUntil > at.getTime()) at = new Date(quietUntil);
  }

  for (let step = 0; step < 10; step++) {
    if (at.getTime() - now.getTime() > MAX_ALERT_DELAY_MS) return null;
    const { reason } = evaluateImmediatePolicy(state, { category: input.category, now: at });
    switch (reason) {
      case "allowed":
        return at;
      case "quiet_hours":
        at = endOfQuietHours(at, policy.quietHours);
        break;
      case "min_interval":
        at = new Date(
          state.recentSends[state.recentSends.length - 1] + policy.minIntervalMinutes * 60_000
        );
        break;
      case "daily_cap":
        at = startOfLocalDay(at);
        at.setDate(at.getDate() + 1);
        at.setHours(NEXT_DAY_HOUR);
        break;
      default:
        return null;
    }
  }
  return null;
}

export function recordImmediateSend(
  state: NotificationPolicyState,
  now: Date = new Date()
): NotificationPolicyState {
  const recentSends = [...state.recentSends, now.getTime()].slice(-MAX_RECENT_SENDS);
  return { ...state, recentSends };
}

// Re-exported for callers/tests of the policy module.
export { selectNotificationVariant } from "./notification-variant";

export function updateCategoryPref(
  policy: NotificationFrequencyPolicy,
  category: NotificationCategory,
  enabled: boolean
): NotificationFrequencyPolicy {
  return { ...clonePolicy(policy), categories: { ...policy.categories, [category]: enabled } };
}

export function updatePolicyNumbers(
  policy: NotificationFrequencyPolicy,
  patch: Partial<
    Pick<
      NotificationFrequencyPolicy,
      "maxPerDay" | "maxPerWeek" | "minIntervalMinutes" | "recentActivityMinutes"
    >
  >
): NotificationFrequencyPolicy {
  const normalized = normalizePolicyState({ policy: { ...policy, ...patch } }).policy;
  return normalized;
}

export function updateQuietHours(
  policy: NotificationFrequencyPolicy,
  patch: Partial<QuietHoursConfig>
): NotificationFrequencyPolicy {
  return normalizePolicyState({
    policy: { ...policy, quietHours: { ...policy.quietHours, ...patch } },
  }).policy;
}
