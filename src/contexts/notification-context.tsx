// src/contexts/notification-context.tsx

import {
  isExpoGo,
  notificationService,
  type INotificationService,
  type NotificationData,
  type ScheduledNotification,
} from "@/configs/notifications";
import { useAppStore } from "@/stores/app-store";
import { notificationScheduler } from "@/services/notification-scheduler.service";
import { markAppActive } from "@/features/notifications/notification-policy.repository";
import { AppState } from "react-native";
import {
  createContext,
  ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
  useCallback,
} from "react";
import { useRouter } from "expo-router";

interface NotificationContextType {
  isInitialized: boolean;
  isEnabled: boolean;
  isExpoGo: boolean;
  sendNotification: (notification: NotificationData) => Promise<void>;
  scheduleNotification: (notification: ScheduledNotification) => Promise<string>;
  cancelNotification: (identifier: string) => Promise<void>;
  cancelAllNotifications: () => Promise<void>;
  setEnabled: (enabled: boolean) => void;
}

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export const useNotifications = () => {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error("useNotifications must be used within a NotificationProvider");
  }
  return context;
};

export const NotificationProvider = ({ children }: { children: ReactNode }) => {
  const { currentUser, reminderEnabled, reminderTime } = useAppStore();
  const router = useRouter();
  const [isInitialized, setIsInitialized] = useState(false);
  const [isEnabled, setIsEnabled] = useState(true);
  const coldStartHandledRef = useRef(false);
  const service: INotificationService = notificationService;

  // Initialisation
  useEffect(() => {
    const init = async () => {
      if (isExpoGo) {
        console.log("⚠️ Mode Expo Go - Notifications mockées");
        setIsInitialized(true);
        return;
      }

      if (currentUser) {
        await service.initialize();
        setIsInitialized(true);
      }
    };

    init();

    return () => {
      service.cleanup();
    };
  }, [currentUser]);

  // Boot reconciliation (Phase G): after init and whenever the reminder
  // settings/user change, align scheduled notifications with the desired
  // state using stable identifiers (no duplicates after restart).
  useEffect(() => {
    if (!isInitialized || isExpoGo) return;
    void notificationScheduler
      .reconcileAll({
        enabled: reminderEnabled,
        time: reminderTime,
        userId: currentUser?.id ?? null,
      })
      .catch((error) => console.error("Notification reconciliation failed:", error));
  }, [isInitialized, reminderEnabled, reminderTime, currentUser?.id]);

  // Gestion des clics sur les notifications
  useEffect(() => {
    if (isExpoGo) return;

    // Écouter les événements de navigation depuis les notifications
    const handler = (event: any) => {
      const { route, params } = event.detail;
      console.log("🧭 Navigation depuis notification:", route, params);
      if (params) {
        router.push({ pathname: route, params } as any);
      } else {
        router.push(route as any);
      }
    };

    globalThis.addEventListener?.("notification-navigation", handler);

    return () => {
      globalThis.removeEventListener?.("notification-navigation", handler);
    };
  }, [router]);

  // S'assurer que le handler est configuré au niveau racine
  // Le handler est déjà configuré dans notifications.native.ts

  // Cold start (Phase L): notification qui a lancé l'app → navigation unique
  useEffect(() => {
    if (!isInitialized || isExpoGo || coldStartHandledRef.current) return;
    coldStartHandledRef.current = true;
    void service
      .getLastNotificationRoute()
      .then((last) => {
        if (!last?.route) return;
        if (last.params) {
          router.push({ pathname: last.route, params: last.params } as any);
        } else {
          router.push(last.route as any);
        }
      })
      .catch(() => undefined);
  }, [isInitialized, router, service]);

  // Resume (Phase L): revenir au premier plan réconcilie les rappels and
  // records recent app activity so immediate alerts respect the anti-spam
  // "recent activity" window.
  useEffect(() => {
    if (!isInitialized || isExpoGo) return;
    void markAppActive();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void markAppActive();
      void notificationScheduler
        .reconcileAll({
          enabled: reminderEnabled,
          time: reminderTime,
          userId: currentUser?.id ?? null,
        })
        .catch(() => undefined);
    });
    return () => subscription.remove();
  }, [isInitialized, reminderEnabled, reminderTime, currentUser?.id]);

  const setEnabled = useCallback((enabled: boolean) => {
    setIsEnabled(enabled);
    if (!enabled) {
      // Phase G: disable only OUR managed notifications, never cancelAll.
      void notificationScheduler.cancelManagedNotifications();
    } else {
      const state = useAppStore.getState();
      void notificationScheduler.reconcileAll({
        enabled: state.reminderEnabled,
        time: state.reminderTime,
        userId: state.currentUser?.id ?? null,
      });
    }
  }, []);

  const value: NotificationContextType = {
    isInitialized,
    isEnabled,
    isExpoGo,
    sendNotification: useCallback(
      async (notification: NotificationData) => {
        if (!isEnabled) return;
        await service.sendNotification(notification);
      },
      [isEnabled]
    ),
    scheduleNotification: useCallback(
      async (notification: ScheduledNotification) => {
        if (!isEnabled) return "";
        return await service.scheduleNotification(notification);
      },
      [isEnabled]
    ),
    cancelNotification: useCallback(async (identifier: string) => {
      await service.cancelNotification(identifier);
    }, []),
    cancelAllNotifications: useCallback(async () => {
      // Kept name for compatibility; Phase G semantics: cancel only the
      // scheduler-managed identifiers, never every scheduled notification.
      await notificationScheduler.cancelManagedNotifications();
    }, []),
    setEnabled,
  };

  return <NotificationContext.Provider value={value}>{children}</NotificationContext.Provider>;
};
