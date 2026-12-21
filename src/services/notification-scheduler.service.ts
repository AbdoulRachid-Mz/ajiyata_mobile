// src/services/notification-scheduler.service.ts
//
// Single notification scheduler (Phase G). All scheduling flows through
// stable identifiers + reconciliation against the actually scheduled
// notifications, so app restarts and re-renders never duplicate.
// Immediate budget/goal alerts are deduplicated with persisted fired keys.
// This service NEVER calls cancelAll: it only cancels its own managed
// identifiers (prefix "ajiya:").

import { notificationService } from "@/configs/notifications";
import i18n from "@/configs/i18n";
import { Storage } from "@/lib/storage";
import {
  adjustScheduledTimeForQuietHours,
  evaluateImmediatePolicy,
  recordImmediateSend,
  type NotificationPolicyState,
} from "@/features/notifications/notification-policy";
import {
  getLastAppActiveAt,
  getNotificationPolicyState,
  saveNotificationPolicyState,
} from "@/features/notifications/notification-policy.repository";
import {
  budgetAlertContent,
  dailyReminderContent,
  dailyReminderIdentifier,
  goalAchievedContent,
  goalAchievedIdentifier,
  parseReminderTime,
  planBudgetAlerts,
  planReconciliation,
  savingsDailyContent,
  savingsReminderIdentifier,
  SAVINGS_REMINDER_TIME,
  type BudgetAlertInput,
} from "@/features/notifications/notification-plan";

const FIRED_KEYS_STORAGE = "ajiya_notif_fired_keys_v1";
const MAX_FIRED_KEYS = 300;
const MANAGED_PREFIX = "ajiya:";

export interface DailyReminderOptions {
  enabled: boolean;
  time: string;
  userId?: string | null;
}

function daySeed(identifier: string, now = new Date()): string {
  return `${identifier}:${now.toISOString().slice(0, 10)}`;
}

export class NotificationScheduler {
  private static instance: NotificationScheduler;
  private firedCache: Set<string> | null = null;

  private constructor() {}

  static getInstance(): NotificationScheduler {
    if (!NotificationScheduler.instance) {
      NotificationScheduler.instance = new NotificationScheduler();
    }
    return NotificationScheduler.instance;
  }

  private translate(): (key: string, options?: Record<string, unknown>) => string {
    return i18n.t.bind(i18n) as (key: string, options?: Record<string, unknown>) => string;
  }

  // ---------------------------------------------------------------------
  // Persisted fired-alert dedupe (survives restarts)
  // ---------------------------------------------------------------------

  private async loadFiredKeys(): Promise<Set<string>> {
    if (this.firedCache) return this.firedCache;
    try {
      const stored = await Storage.getItem<string[]>(FIRED_KEYS_STORAGE);
      this.firedCache = new Set(Array.isArray(stored) ? stored : []);
    } catch {
      this.firedCache = new Set();
    }
    return this.firedCache;
  }

  private async persistFiredKeys(keys: Set<string>): Promise<void> {
    try {
      const trimmed = [...keys].slice(-MAX_FIRED_KEYS);
      this.firedCache = new Set(trimmed);
      await Storage.setItem(FIRED_KEYS_STORAGE, trimmed);
    } catch {
      this.firedCache = keys;
    }
  }

  private async markFired(identifier: string): Promise<void> {
    const fired = await this.loadFiredKeys();
    fired.add(identifier);
    await this.persistFiredKeys(fired);
  }

  // ---------------------------------------------------------------------
  // Central frequency policy (single source for all notification flows)
  // ---------------------------------------------------------------------

  async getPolicyState(): Promise<NotificationPolicyState> {
    return getNotificationPolicyState();
  }

  async savePolicyState(state: NotificationPolicyState): Promise<NotificationPolicyState> {
    return saveNotificationPolicyState(state);
  }

  // ---------------------------------------------------------------------
  // Reconciliation (daily reminders)
  // ---------------------------------------------------------------------

  async reconcileDailyReminder(
    options: DailyReminderOptions & { policyState?: NotificationPolicyState }
  ): Promise<string | null> {
    const policyState = options.policyState ?? (await this.getPolicyState());
    const enabled = options.enabled && policyState.policy.categories.daily_reminder;
    const adjusted = adjustScheduledTimeForQuietHours(options.time, policyState.policy.quietHours);
    const parsed = parseReminderTime(adjusted.time);
    const desired = enabled ? [dailyReminderIdentifier(options.userId, parsed.normalized)] : [];

    const existing = await notificationService.getAllScheduledNotifications();
    const plan = planReconciliation(
      existing.map((n) => n.identifier),
      desired,
      `${MANAGED_PREFIX}daily:`
    );

    for (const identifier of plan.toCancel) {
      await notificationService.cancelNotification(identifier);
    }
    for (const identifier of plan.toSchedule) {
      const t = this.translate();
      const content = dailyReminderContent(t, daySeed(identifier));
      await notificationService.scheduleNotification({
        identifier,
        title: content.title,
        body: content.body,
        data: { type: "daily_reminder", route: "/(tabs)/dashboard" },
        categoryIdentifier: "DAILY_REMINDER",
        trigger: { hour: parsed.hour, minute: parsed.minute, repeats: true },
      });
    }
    return desired[0] ?? null;
  }

  async reconcileSavingsReminder(options: {
    enabled: boolean;
    userId?: string | null;
    policyState?: NotificationPolicyState;
  }): Promise<string | null> {
    const policyState = options.policyState ?? (await this.getPolicyState());
    const enabled = options.enabled && policyState.policy.categories.savings_reminder;
    const desired = enabled ? [savingsReminderIdentifier(options.userId)] : [];
    const existing = await notificationService.getAllScheduledNotifications();
    const plan = planReconciliation(
      existing.map((n) => n.identifier),
      desired,
      `${MANAGED_PREFIX}savings-daily:`
    );

    for (const identifier of plan.toCancel) {
      await notificationService.cancelNotification(identifier);
    }
    for (const identifier of plan.toSchedule) {
      const t = this.translate();
      const content = savingsDailyContent(t, daySeed(identifier));
      const adjusted = adjustScheduledTimeForQuietHours(
        SAVINGS_REMINDER_TIME,
        policyState.policy.quietHours
      );
      const parsed = parseReminderTime(adjusted.time);
      await notificationService.scheduleNotification({
        identifier,
        title: content.title,
        body: content.body,
        data: { type: "savings_reminder", route: "/(tabs)/goals" },
        categoryIdentifier: "SAVINGS_REMINDER",
        trigger: { hour: parsed.hour, minute: parsed.minute, repeats: true },
      });
    }
    return desired[0] ?? null;
  }

  /** Boot/reconnect reconciliation for all managed daily reminders. */
  async reconcileAll(options: DailyReminderOptions): Promise<void> {
    const policyState = await this.getPolicyState();
    await this.reconcileDailyReminder({ ...options, policyState });
    await this.reconcileSavingsReminder({
      enabled: options.enabled,
      userId: options.userId,
      policyState,
    });
  }

  /** Cancels only notifications owned by this scheduler (never cancelAll). */
  async cancelManagedNotifications(): Promise<void> {
    const existing = await notificationService.getAllScheduledNotifications();
    for (const scheduled of existing) {
      if (scheduled.identifier.startsWith(MANAGED_PREFIX)) {
        await notificationService.cancelNotification(scheduled.identifier);
      }
    }
  }

  // ---------------------------------------------------------------------
  // Immediate alerts (deduplicated)
  // ---------------------------------------------------------------------

  private async allowImmediate(
    category: "budget_alerts" | "goal_alerts"
  ): Promise<{ policyState: NotificationPolicyState; allowed: boolean }> {
    const policyState = await this.getPolicyState();
    const lastAppActiveAt = await getLastAppActiveAt();
    const decision = evaluateImmediatePolicy(policyState, {
      category,
      lastAppActiveAt,
    });
    return { policyState, allowed: decision.allowed };
  }

  async emitBudgetAlerts(budgets: BudgetAlertInput[]): Promise<string[]> {
    const fired = await this.loadFiredKeys();
    const planned = planBudgetAlerts(budgets, fired);
    const t = this.translate();
    const sent: string[] = [];
    let { policyState, allowed } = await this.allowImmediate("budget_alerts");
    if (!allowed) return sent;

    for (const alert of planned) {
      if (!allowed) break;
      const budget = budgets.find((b) => b.id === alert.budgetId);
      const content = budgetAlertContent(t, {
        level: alert.level,
        categoryName: budget?.categoryName || "",
        percentage: alert.percentage,
        seed: daySeed(alert.identifier),
      });
      await notificationService.sendNotification({
        identifier: alert.identifier,
        title: content.title,
        body: content.body,
        data: {
          type: alert.level === "exceeded" ? "budget_alert" : "budget_warning",
          budgetId: alert.budgetId,
          route: "/(tabs)/budgets",
        },
        categoryIdentifier: "BUDGET_ALERT",
      });
      policyState = recordImmediateSend(policyState);
      await saveNotificationPolicyState(policyState);
      await this.markFired(alert.identifier);
      sent.push(alert.identifier);

      // Re-evaluate central policy between alerts (caps/min interval).
      const next = await this.allowImmediate("budget_alerts");
      allowed = next.allowed;
    }
    return sent;
  }

  async emitGoalAchieved(goal: {
    id: string;
    title: string;
    targetAmount: number;
    amountLabel: string;
  }): Promise<boolean> {
    const identifier = goalAchievedIdentifier(goal.id, goal.targetAmount);
    const fired = await this.loadFiredKeys();
    if (fired.has(identifier)) return false;

    const { policyState, allowed } = await this.allowImmediate("goal_alerts");
    if (!allowed) return false;

    const t = this.translate();
    const content = goalAchievedContent(t, {
      goalTitle: goal.title,
      amountLabel: goal.amountLabel,
      seed: daySeed(identifier),
    });
    await notificationService.sendNotification({
      identifier,
      title: content.title,
      body: content.body,
      data: { type: "goal_achieved", goalId: goal.id, route: "/(tabs)/goals" },
      categoryIdentifier: "GOAL_ACHIEVED",
    });
    await saveNotificationPolicyState(recordImmediateSend(policyState));
    await this.markFired(identifier);
    return true;
  }

  // ---------------------------------------------------------------------
  // Legacy wrappers (kept for compatibility with older call sites)
  // ---------------------------------------------------------------------

  /** @deprecated Use reconcileDailyReminder */
  async scheduleBudgetReminder(hour: number = 20, minute: number = 0): Promise<string> {
    const time = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    const id = await this.reconcileDailyReminder({ enabled: true, time, userId: "local" });
    return id ?? "";
  }

  /** @deprecated Use reconcileSavingsReminder */
  async scheduleSavingsReminder(
    _dayOfWeek: number = 1,
    _hour: number = 18,
    _minute: number = 0
  ): Promise<string> {
    const id = await this.reconcileSavingsReminder({ enabled: true, userId: "local" });
    return id ?? "";
  }

  /** @deprecated Use emitBudgetAlerts */
  async sendBudgetAlert(
    budgetId: string,
    categoryName: string,
    spent: number,
    limit: number
  ): Promise<void> {
    await this.emitBudgetAlerts([
      { id: budgetId, categoryName, spent, limit, periodStart: new Date() },
    ]);
  }

  /** @deprecated Use emitGoalAchieved */
  async sendGoalAchieved(goalId: string, goalTitle: string, amount: number): Promise<void> {
    await this.emitGoalAchieved({
      id: goalId,
      title: goalTitle,
      targetAmount: amount,
      amountLabel: String(amount),
    }).catch(() => undefined);
  }
}

export const notificationScheduler = NotificationScheduler.getInstance();
