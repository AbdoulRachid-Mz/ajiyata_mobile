import {
  INotificationService,
  NotificationData,
  ScheduledNotification,
  ScheduledNotificationInfo,
  LastNotificationRoute,
} from "./index";
import { generateUUID } from "@/utils/uuid";

export class MockNotificationService implements INotificationService {
  private static instance: MockNotificationService;
  /** Scheduled notifications by identifier (mirrors native replace-by-id semantics). */
  readonly scheduled = new Map<string, ScheduledNotification>();
  /** Immediate notifications sent through this mock (test/diagnostic visibility). */
  readonly sent: NotificationData[] = [];

  private constructor() {}

  static getInstance(): MockNotificationService {
    if (!MockNotificationService.instance) {
      MockNotificationService.instance = new MockNotificationService();
    }
    return MockNotificationService.instance;
  }

  async initialize(): Promise<void> {
    console.log("🔕 Notifications désactivées (Expo Go)");
  }

  async sendNotification(notification: NotificationData): Promise<void> {
    this.sent.push(notification);
    console.log("📨 [MOCK] Notification envoyée:", notification.title);
  }

  async scheduleNotification(notification: ScheduledNotification): Promise<string> {
    const identifier = notification.identifier || generateUUID();
    this.scheduled.set(identifier, notification);
    console.log("📅 [MOCK] Notification planifiée:", notification.title, identifier);
    return identifier;
  }

  async cancelNotification(identifier: string): Promise<void> {
    this.scheduled.delete(identifier);
    console.log("❌ [MOCK] Notification annulée:", identifier);
  }

  async cancelAllNotifications(): Promise<void> {
    this.scheduled.clear();
    console.log("🗑️ [MOCK] Toutes les notifications annulées");
  }

  async getAllScheduledNotifications(): Promise<ScheduledNotificationInfo[]> {
    return [...this.scheduled.entries()].map(([identifier, n]) => ({
      identifier,
      data: n.data,
    }));
  }

  async getLastNotificationRoute(): Promise<LastNotificationRoute | null> {
    return null;
  }

  cleanup(): void {
    console.log("🧹 [MOCK] Nettoyage des notifications");
  }
}

// Export singleton
export const notificationService = MockNotificationService.getInstance();
