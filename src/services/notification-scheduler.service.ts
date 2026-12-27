// src/services/notification-scheduler.service.ts
//
// Single notification scheduler. Every notification goes through a stable
// identifier and a reconciliation against what the OS has pending, so restarts
// and re-renders never duplicate anything. It only cancels its own identifiers
// (prefix "ajiya:"), never all of them.

import { notificationService, type ScheduledNotification } from "@/configs/notifications";
import i18n from "@/configs/i18n";
import { Storage } from "@/lib/storage";
import {
  adjustScheduledTimeForQuietHours,
  recordImmediateSend,
  resolveImmediateSendTime,
  type NotificationPolicyState,
} from "@/features/notifications/notification-policy";
import {
  getLastAppActiveAt,
  getNotificationPolicyState,
  saveNotificationPolicyState,
} from "@/features/notifications/notification-policy.repository";
import {
  budgetAlertContent,
  budgetAlertIdentifier,
  budgetAlertLevel,
  contentIdentifier,
  dailyReminderIdentifier,
  EVERY_WEEKDAY,
  goalAchievedContent,
  goalAchievedIdentifier,
  MANAGED_NOTIFICATION_PREFIX,
  parseReminderTime,
  planBudgetAlerts,
  planReconciliation,
  planWeeklyReminder,
  reminderVariantContent,
  savingsReminderIdentifier,
  SAVINGS_REMINDER_TIME,
  SAVINGS_REMINDER_WEEKDAYS,
  VARIANT_COUNTS,
  type BudgetAlertInput,
} from "@/features/notifications/notification-plan";
import {
  localDayKey,
  planRecommendations,
  recommendationContent,
} from "@/features/notifications/notification-recommendations";
import { loadRecommendationContext } from "@/features/notifications/recommendation-context";
import {
  readRecommendationHistory,
  saveRecommendationPlan,
} from "@/features/notifications/recommendation-history.repository";
import { getNotificationSoundConfig } from "@/features/notifications/notification-sound";

const FIRED_KEYS_STORAGE = "ajiya_notif_fired_keys_v1";
const MAX_FIRED_KEYS = 300;

export interface ReconcileOptions {
  /** Master switch: turns off reminders and recommendations. */
  enabled: boolean;
  time: string;
  userId?: string | null;
  accountId?: string | null;
}

type Desired = ScheduledNotification & { identifier: string };

export class NotificationScheduler {
  private static instance: NotificationScheduler;
  private firedCache: Set<string> | null = null;
  /** Read-plan-write sequences must not interleave (caps, fired keys, pending list). */
  private queue: Promise<unknown> = Promise.resolve();

  private constructor() {}

  static getInstance(): NotificationScheduler {
    if (!NotificationScheduler.instance) {
      NotificationScheduler.instance = new NotificationScheduler();
    }
    return NotificationScheduler.instance;
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.queue.then(task, task);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private translate(): (key: string, options?: Record<string, unknown>) => string {
    return i18n.t.bind(i18n) as (key: string, options?: Record<string, unknown>) => string;
  }

  // ---------------------------------------------------------------------
  // Persisted fired-alert dedupe (survives restarts)
  // ---------------------------------------------------------------------

  private async loadFiredKeys(): Promise<Set<string>> {
    if (this.firedCache) return this.firedCache;
    const stored = await Storage.getItem<string[]>(FIRED_KEYS_STORAGE).catch(() => null);
    this.firedCache = new Set(Array.isArray(stored) ? stored : []);
    return this.firedCache;
  }

  private async persistFiredKeys(keys: Set<string>): Promise<void> {
    this.firedCache = new Set([...keys].slice(-MAX_FIRED_KEYS));
    await Storage.setItem(FIRED_KEYS_STORAGE, [...this.firedCache]).catch(() => undefined);
  }

  // ---------------------------------------------------------------------
  // Recurring reminders and recommendations
  // ---------------------------------------------------------------------

  private async apply(prefix: string, desired: Desired[]): Promise<void> {
    const existing = await notificationService.getAllScheduledNotifications();
    const plan = planReconciliation(
      existing.map((n) => n.identifier),
      desired.map((n) => n.identifier),
      prefix
    );
    for (const identifier of plan.toCancel) {
      await notificationService.cancelNotification(identifier);
    }
    const missing = new Set(plan.toSchedule);
    for (const notification of desired) {
      if (missing.has(notification.identifier)) {
        await notificationService.scheduleNotification(notification);
      }
    }
  }

  private weeklyReminder(
    group: "daily_reminder" | "savings_daily",
    input: { baseIdentifier: string; weekdays: number[]; time: string; soundKey: string },
    extra: Pick<Desired, "data" | "categoryIdentifier">
  ): Desired[] {
    const t = this.translate();
    const { hour, minute } = parseReminderTime(input.time);
    return planWeeklyReminder({
      baseIdentifier: input.baseIdentifier,
      weekdays: input.weekdays,
      variantCount: VARIANT_COUNTS[group],
      soundKey: input.soundKey,
      content: (variant) => reminderVariantContent(t, group, variant),
    }).map(({ weekday, ...content }) => ({
      ...content,
      ...extra,
      trigger: { weekday, hour, minute },
    }));
  }

  private async planTips(
    options: ReconcileOptions,
    policyState: NotificationPolicyState,
    soundKey: string
  ): Promise<Desired[]> {
    const t = this.translate();
    const now = new Date();
    const history = await readRecommendationHistory(now);
    const context = options.accountId
      ? await loadRecommendationContext(options.accountId, t, now)
      : { budgets: [], goals: [], topCategory: null, daysSinceLastTransaction: null };
    const planned = planRecommendations({
      now,
      seed: options.userId || "local",
      context,
      quietHours: policyState.policy.quietHours,
      history,
    });
    await saveRecommendationPlan(history, planned);

    return planned.map((item) => {
      const content = recommendationContent(t, item);
      return {
        ...content,
        identifier: contentIdentifier(
          `${MANAGED_NOTIFICATION_PREFIX}tip:${item.day}`,
          content.title,
          content.body,
          soundKey
        ),
        data: { type: "tip", route: item.route },
        categoryIdentifier: "TIPS",
        trigger: { date: item.date },
      };
    });
  }

  /** Aligns what the OS has pending with the preferences, language and data. */
  reconcileAll(options: ReconcileOptions): Promise<void> {
    return this.enqueue(async () => {
      const policyState = await getNotificationPolicyState();
      const { categories, quietHours } = policyState.policy;
      const sound = await getNotificationSoundConfig();
      const soundKey = `${sound.preset}:${sound.customUri ?? ""}`;

      const dailyTime = adjustScheduledTimeForQuietHours(options.time, quietHours).time;
      await this.apply(
        `${MANAGED_NOTIFICATION_PREFIX}daily:`,
        options.enabled && categories.daily_reminder
          ? this.weeklyReminder(
              "daily_reminder",
              {
                baseIdentifier: dailyReminderIdentifier(options.userId, dailyTime),
                weekdays: EVERY_WEEKDAY,
                time: dailyTime,
                soundKey,
              },
              {
                data: { type: "daily_reminder", route: "/(tabs)/dashboard" },
                categoryIdentifier: "DAILY_REMINDER",
              }
            )
          : []
      );

      const savingsTime = adjustScheduledTimeForQuietHours(SAVINGS_REMINDER_TIME, quietHours).time;
      await this.apply(
        `${MANAGED_NOTIFICATION_PREFIX}savings-daily:`,
        options.enabled && categories.savings_reminder
          ? this.weeklyReminder(
              "savings_daily",
              {
                baseIdentifier: `${savingsReminderIdentifier(options.userId)}:${savingsTime}`,
                weekdays: SAVINGS_REMINDER_WEEKDAYS,
                time: savingsTime,
                soundKey,
              },
              {
                data: { type: "savings_reminder", route: "/(tabs)/goals" },
                categoryIdentifier: "SAVINGS_REMINDER",
              }
            )
          : []
      );

      await this.apply(
        `${MANAGED_NOTIFICATION_PREFIX}tip:`,
        options.enabled && categories.tips
          ? await this.planTips(options, policyState, soundKey)
          : []
      );
    });
  }

  /** Cancels only the notifications owned by this scheduler. */
  cancelManagedNotifications(): Promise<void> {
    return this.enqueue(() => this.apply(MANAGED_NOTIFICATION_PREFIX, []));
  }

  // ---------------------------------------------------------------------
  // Alerts (deduplicated, delivered at the first moment the policy allows)
  // ---------------------------------------------------------------------

  /** Returns false when the policy refuses the alert or scheduling fails. */
  private async deliver(
    category: "budget_alerts" | "goal_alerts",
    notification: Omit<Desired, "trigger">
  ): Promise<boolean> {
    const policyState = await getNotificationPolicyState();
    const now = new Date();
    const at = resolveImmediateSendTime(policyState, {
      category,
      now,
      lastAppActiveAt: await getLastAppActiveAt(),
    });
    if (!at) return false;

    const identifier = await notificationService.scheduleNotification({
      ...notification,
      trigger: at.getTime() - now.getTime() < 1000 ? { seconds: 1 } : { date: at },
    });
    if (!identifier) return false;

    await saveNotificationPolicyState(recordImmediateSend(policyState, at));
    const fired = await this.loadFiredKeys();
    fired.add(notification.identifier);
    await this.persistFiredKeys(fired);
    return true;
  }

  /** Drops pending alerts the user already dealt with (limit raised, expense removed…). */
  private async cancelOutdatedBudgetAlerts(budgets: BudgetAlertInput[]): Promise<void> {
    const pending = await notificationService.getAllScheduledNotifications();
    const fired = await this.loadFiredKeys();
    let changed = false;
    for (const { identifier } of pending) {
      const budget = budgets.find((b) =>
        identifier.startsWith(`${MANAGED_NOTIFICATION_PREFIX}budget:${b.id}:`)
      );
      if (!budget) continue;
      const level = budgetAlertLevel(budget.spent, budget.limit);
      if (level && identifier === budgetAlertIdentifier(budget.id, level, budget.periodStart)) {
        continue;
      }
      await notificationService.cancelNotification(identifier);
      changed = fired.delete(identifier) || changed;
    }
    if (changed) await this.persistFiredKeys(fired);
  }

  emitBudgetAlerts(budgets: BudgetAlertInput[]): Promise<string[]> {
    return this.enqueue(async () => {
      await this.cancelOutdatedBudgetAlerts(budgets);
      const t = this.translate();
      const sent: string[] = [];
      for (const alert of planBudgetAlerts(budgets, await this.loadFiredKeys())) {
        const content = budgetAlertContent(t, {
          level: alert.level,
          categoryName: budgets.find((b) => b.id === alert.budgetId)?.categoryName || "",
          percentage: alert.percentage,
          seed: `${alert.identifier}:${localDayKey(new Date())}`,
        });
        const delivered = await this.deliver("budget_alerts", {
          identifier: alert.identifier,
          ...content,
          data: {
            type: alert.level === "exceeded" ? "budget_alert" : "budget_warning",
            budgetId: alert.budgetId,
            route: "/(tabs)/budgets",
          },
          categoryIdentifier: "BUDGET_ALERT",
        });
        if (!delivered) break;
        sent.push(alert.identifier);
      }
      return sent;
    });
  }

  emitGoalAchieved(goal: {
    id: string;
    title: string;
    targetAmount: number;
    amountLabel: string;
  }): Promise<boolean> {
    return this.enqueue(async () => {
      const identifier = goalAchievedIdentifier(goal.id, goal.targetAmount);
      if ((await this.loadFiredKeys()).has(identifier)) return false;
      const content = goalAchievedContent(this.translate(), {
        goalTitle: goal.title,
        amountLabel: goal.amountLabel,
        seed: `${identifier}:${localDayKey(new Date())}`,
      });
      return this.deliver("goal_alerts", {
        identifier,
        ...content,
        data: { type: "goal_achieved", goalId: goal.id, route: "/(tabs)/goals" },
        categoryIdentifier: "GOAL_ACHIEVED",
      });
    });
  }
}

export const notificationScheduler = NotificationScheduler.getInstance();
