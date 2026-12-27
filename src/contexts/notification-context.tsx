// src/contexts/notification-context.tsx

import { notificationService } from "@/configs/notifications";
import { onNotificationTarget } from "@/features/notifications/notification-navigation";
import { markAppActive } from "@/features/notifications/notification-policy.repository";
import { notificationScheduler } from "@/services/notification-scheduler.service";
import { useAppStore } from "@/stores/app-store";
import { useRouter } from "expo-router";
import { createContext, ReactNode, useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState } from "react-native";

interface NotificationContextType {
  /** Permission granted and listeners attached: notifications can be scheduled. */
  isReady: boolean;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotifications must be used within a NotificationProvider");
  }
  return context;
};

export async function reconcileNotifications(): Promise<void> {
  const state = useAppStore.getState();
  if (!state.currentUser) return;
  await notificationScheduler
    .reconcileAll({
      enabled: state.reminderEnabled,
      time: state.reminderTime,
      userId: state.currentUser.id,
      accountId: state.currentAccount?.id ?? null,
    })
    .catch((error) => console.error("Notification reconciliation failed:", error));
}

export const NotificationProvider = ({ children }: { children: ReactNode }) => {
  const userId = useAppStore((s) => s.currentUser?.id ?? null);
  const accountId = useAppStore((s) => s.currentAccount?.id ?? null);
  const reminderEnabled = useAppStore((s) => s.reminderEnabled);
  const reminderTime = useAppStore((s) => s.reminderTime);
  const { i18n } = useTranslation();
  const router = useRouter();
  const [isReady, setIsReady] = useState(false);

  // One session per signed-in user. Resuming re-checks the permission, which
  // may have been granted from the system settings in the meantime.
  useEffect(() => {
    if (!userId) return;
    let active = true;

    const start = async () => {
      await markAppActive();
      const ready = await notificationService.initialize();
      if (!active) return;
      setIsReady(ready);
      if (!ready) return;
      void notificationService.clearBadge();
      await reconcileNotifications();
    };

    void start();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void start();
    });

    return () => {
      active = false;
      subscription.remove();
      notificationService.cleanup();
      setIsReady(false);
      // Signed out or switched profile: pending texts may quote private data.
      void notificationScheduler.cancelManagedNotifications().catch(() => undefined);
    };
  }, [userId]);

  useEffect(() => {
    if (isReady) void reconcileNotifications();
  }, [isReady, reminderEnabled, reminderTime, accountId, i18n.language]);

  useEffect(
    () =>
      onNotificationTarget(({ route, params }) => {
        router.push((params ? { pathname: route, params } : route) as any);
      }),
    [router]
  );

  const value = useMemo(() => ({ isReady }), [isReady]);
  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
};
