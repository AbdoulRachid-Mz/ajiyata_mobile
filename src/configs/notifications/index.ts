import Constants, { ExecutionEnvironment } from "expo-constants";

// Déterminer si on est dans Expo Go
export const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

// Exporter les types communs
export interface NotificationData {
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: string;
  badge?: number;
  categoryIdentifier?: string;
  /** Stable identifier (Phase G): scheduling with the same id replaces instead of duplicating. */
  identifier?: string;
}

export interface ScheduledNotification extends NotificationData {
  trigger: {
    seconds?: number;
    repeats?: boolean;
    date?: Date;
    hour?: number;
    minute?: number;
    /** 0 = Sunday. With `hour`: repeats weekly instead of daily. */
    weekday?: number;
  };
}

export interface ScheduledNotificationInfo {
  identifier: string;
  data?: Record<string, unknown>;
}

// Interface du service
export interface INotificationService {
  /** Resolves to whether notifications may be displayed (permission granted). */
  initialize(): Promise<boolean>;
  sendNotification(notification: NotificationData): Promise<void>;
  /** Resolves to the identifier, or an empty string when scheduling failed. */
  scheduleNotification(notification: ScheduledNotification): Promise<string>;
  cancelNotification(identifier: string): Promise<void>;
  cancelAllNotifications(): Promise<void>;
  getAllScheduledNotifications(): Promise<ScheduledNotificationInfo[]>;
  /** Resets the app icon badge once the user is back in the app. */
  clearBadge(): Promise<void>;
  cleanup(): void;
}

// Exporter les services
import { notificationService as mockNotificationService } from "./notifications.mock";
export { mockNotificationService };

let notificationService: INotificationService;

if (isExpoGo) {
  notificationService = mockNotificationService;
} else {
  // Dynamically import native service to avoid loading expo-notifications in Expo Go
  notificationService = require("./notifications.native").notificationService;
}

export { notificationService };

// Export native service (for type purposes)
export type { NativeNotificationService } from "./notifications.native";
