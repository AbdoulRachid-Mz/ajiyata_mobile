// src/hooks/use-daily-reminders.ts
//
// Thin wrapper over the single NotificationScheduler (Phase G):
// reconciliation is idempotent across restarts and re-renders — the
// effect simply asks the scheduler to match the desired daily reminder
// (stable identifier), with no in-memory id to lose and no cancel on
// unmount (the reminder must survive).

import { useEffect } from "react";
import { notificationScheduler } from "@/services/notification-scheduler.service";
import { useAppStore } from "@/stores/app-store";
import { isExpoGo } from "@/configs/notifications";

export const useDailyReminders = () => {
  const reminderEnabled = useAppStore((s) => s.reminderEnabled);
  const reminderTime = useAppStore((s) => s.reminderTime);
  const userId = useAppStore((s) => s.currentUser?.id ?? null);

  useEffect(() => {
    if (isExpoGo) return;
    void notificationScheduler
      .reconcileDailyReminder({ enabled: reminderEnabled, time: reminderTime, userId })
      .catch((error) => console.error("Daily reminder reconciliation failed:", error));
  }, [reminderEnabled, reminderTime, userId]);
};
