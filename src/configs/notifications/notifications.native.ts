// src/configs/notifications/notifications.native.ts

import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { Platform } from "react-native";
import i18n from "@/configs/i18n";
import {
  INotificationService,
  NotificationData,
  ScheduledNotification,
  ScheduledNotificationInfo,
} from "./index";
import {
  setupNotificationHandler,
  setupNotificationCategories,
  setupAndroidChannels,
} from "./handler";
import { openNotificationTarget } from "@/features/notifications/notification-navigation";
import { resolveNotificationSoundOption } from "@/features/notifications/notification-sound";

// Configuration du handler
setupNotificationHandler();

export class NativeNotificationService implements INotificationService {
  private static instance: NativeNotificationService;
  private responseListener: { remove(): void } | null = null;
  private handledResponse: string | null = null;
  private permissionRequested = false;
  private isInitialized: boolean = false;

  private constructor() {}

  static getInstance(): NativeNotificationService {
    if (!NativeNotificationService.instance) {
      NativeNotificationService.instance = new NativeNotificationService();
    }
    return NativeNotificationService.instance;
  }

  /**
   * Initialise le service de notifications
   */
  async initialize(): Promise<boolean> {
    // expo-notifications cannot schedule local notifications on the web.
    if (Platform.OS === "web") return false;
    if (this.isInitialized) return true;

    try {
      await setupAndroidChannels();
      await setupNotificationCategories();

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;

      // Ask once per launch; later calls only pick up a change made in the system settings.
      if (existingStatus !== "granted" && !this.permissionRequested) {
        this.permissionRequested = true;
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== "granted") {
        return false;
      }

      this.addListeners();
      this.isInitialized = true;
      await this.handleLaunchNotification();

      // Never awaited: registration needs the network and must not delay local reminders.
      void this.registerForPushNotifications();
      return true;
    } catch (error) {
      console.error("❌ Erreur lors de l'initialisation des notifications:", error);
      return this.isInitialized;
    }
  }

  /**
   * Enregistre l'appareil pour les notifications push
   */
  private async registerForPushNotifications(): Promise<void> {
    if (!Device.isDevice) {
      console.log("⚠️ Les notifications push ne sont pas supportées sur l'émulateur");
      return;
    }

    try {
      const projectId =
        (Constants.expoConfig?.extra as any)?.eas?.projectId ??
        (Constants as any).easConfig?.projectId;
      if (!projectId) {
        console.warn(
          "⚠️ Push token: no EAS projectId configured, skipping remote push registration"
        );
        return;
      }
      const token = await Notifications.getExpoPushTokenAsync({ projectId });

      await this.savePushToken(token.data);
      await this.sendTokenToServer(token.data);
    } catch (error) {
      // Non-fatal: remote push registration can fail offline / on restricted networks.
      console.warn("⚠️ Push token registration skipped:", error);
    }
  }

  /**
   * Sauvegarde le token push localement
   */
  private async savePushToken(token: string): Promise<void> {
    try {
      const { Storage } = await import("@/lib/storage");
      await Storage.setItem("push_token", token);
    } catch (error) {
      console.error("Erreur lors de la sauvegarde du token:", error);
    }
  }

  /**
   * Envoie le token push au serveur (Firestore)
   */
  private async sendTokenToServer(token: string): Promise<void> {
    try {
      const { auth, firestore } = await import("@/configs/firebase/config");
      const { doc, setDoc, serverTimestamp } = await import("firebase/firestore");
      // The security rules require the document owner to be the Firebase uid.
      const userId = auth.currentUser?.uid;

      if (!userId) {
        console.log("⚠️ Utilisateur non connecté, token non sauvegardé");
        return;
      }

      const tokenRef = doc(firestore, "users", userId, "tokens", token);
      await setDoc(tokenRef, {
        token,
        device: Device.modelName,
        platform: Platform.OS,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        isActive: true,
      });

      console.log("✅ Token push sauvegardé sur Firestore");
    } catch (error) {
      console.error("❌ Erreur lors de l'envoi du token au serveur:", error);
    }
  }

  private addListeners(): void {
    this.responseListener?.remove();
    this.responseListener = Notifications.addNotificationResponseReceivedListener((response) =>
      this.handleNotificationResponse(response)
    );
  }

  /** Notification that launched the app, if any. */
  private async handleLaunchNotification(): Promise<void> {
    try {
      const response = await Notifications.getLastNotificationResponseAsync();
      if (response) this.handleNotificationResponse(response);
    } catch {
      // Not supported on this platform: the app simply opens on its home screen.
    }
  }

  /**
   * Gère les réponses aux notifications (clic) - AVEC TRADUCTIONS
   */
  private handleNotificationResponse(response: Notifications.NotificationResponse): void {
    // The launch notification can be reported twice (listener + last response).
    const { request, date } = response.notification;
    const key = `${request.identifier}:${date}:${response.actionIdentifier}`;
    if (this.handledResponse === key) return;
    this.handledResponse = key;
    Notifications.clearLastNotificationResponse();

    const data = request.content.data;
    const actionId = response.actionIdentifier;
    const type = data?.type;

    switch (actionId) {
      case "CREATE_BUDGET":
        this.navigateTo("/budget-create");
        break;
      case "VIEW_BUDGETS":
        this.navigateTo("/(tabs)/budgets");
        break;
      case "VIEW_TRANSACTIONS":
        this.navigateTo("/(tabs)/transactions");
        break;
      case "EDIT_BUDGET":
        if (data?.budgetId) {
          this.navigateTo(`/budget-edit?id=${data.budgetId}`);
        } else {
          this.navigateTo("/(tabs)/budgets");
        }
        break;
      case "ADD_SAVINGS":
        if (data?.goalId) {
          this.navigateTo("/(tabs)/goals", {
            action: "add_funds",
            goalId: String(data.goalId),
          });
        } else {
          this.navigateTo("/(tabs)/goals");
        }
        break;
      case "VIEW_GOALS":
        this.navigateTo("/(tabs)/goals");
        break;
      default:
        if (data?.route) {
          this.navigateTo(data.route as string);
        } else if (type === "budget_reminder") {
          this.navigateTo("/budget-create");
        } else if (type === "budget_alert") {
          this.navigateTo("/(tabs)/budgets");
        } else if (type === "savings_reminder") {
          this.navigateTo("/(tabs)/goals");
        } else if (type === "daily_reminder") {
          this.navigateTo("/(tabs)/dashboard");
        }
        break;
    }
  }

  private navigateTo(route: string, params?: Record<string, string>): void {
    openNotificationTarget({ route, params });
  }

  /**
   * Traduit une notification
   */
  private translateNotification(
    title: string,
    body: string,
    data?: any
  ): { title: string; body: string } {
    let translatedTitle = title;
    let translatedBody = body;

    // Si le titre est une clé de traduction
    if (title.startsWith("notifications.")) {
      translatedTitle = String(i18n.t(title, data));
    }

    // Si le corps est une clé de traduction
    if (body.startsWith("notifications.")) {
      translatedBody = String(i18n.t(body, data));
    }

    return { title: translatedTitle, body: translatedBody };
  }

  /**
   * Envoie une notification immédiate - AVEC TRADUCTIONS
   */
  async sendNotification(notification: NotificationData): Promise<void> {
    try {
      const { title, body } = this.translateNotification(
        notification.title,
        notification.body,
        notification.data
      );

      const soundOpt = await resolveNotificationSoundOption();

      await Notifications.scheduleNotificationAsync({
        ...(notification.identifier ? { identifier: notification.identifier } : {}),
        content: {
          title,
          body,
          data: notification.data || {},
          sound: notification.sound !== undefined ? notification.sound : soundOpt.sound,
          badge: notification.badge || 1,
          categoryIdentifier: notification.categoryIdentifier,
        },
        trigger: Platform.OS === "android" ? ({ channelId: soundOpt.channelId } as any) : null,
      });
    } catch (error) {
      console.error("❌ Erreur lors de l'envoi de la notification:", error);
    }
  }

  /**
   * Planifie une notification - AVEC TRADUCTIONS
   */
  async scheduleNotification(notification: ScheduledNotification): Promise<string> {
    try {
      const { title, body } = this.translateNotification(
        notification.title,
        notification.body,
        notification.data
      );

      let trigger: any = null;

      if (notification.trigger) {
        if (notification.trigger.seconds) {
          trigger = {
            type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
            seconds: notification.trigger.seconds,
            repeats: notification.trigger.repeats || false,
          };
        } else if (notification.trigger.date) {
          trigger = {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: notification.trigger.date,
          };
        } else if (
          notification.trigger.hour !== undefined &&
          notification.trigger.weekday !== undefined
        ) {
          trigger = {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            // expo-notifications counts from 1 = Sunday.
            weekday: notification.trigger.weekday + 1,
            hour: notification.trigger.hour,
            minute: notification.trigger.minute || 0,
          };
        } else if (notification.trigger.hour !== undefined) {
          trigger = {
            type: Notifications.SchedulableTriggerInputTypes.DAILY,
            hour: notification.trigger.hour,
            minute: notification.trigger.minute || 0,
          };
        }
      }

      const soundOpt = await resolveNotificationSoundOption();
      const resolvedTrigger =
        Platform.OS === "android" && trigger && typeof trigger === "object"
          ? { ...trigger, channelId: soundOpt.channelId }
          : trigger;

      const identifier = await Notifications.scheduleNotificationAsync({
        ...(notification.identifier ? { identifier: notification.identifier } : {}),
        content: {
          title,
          body,
          data: notification.data || {},
          sound: notification.sound !== undefined ? notification.sound : soundOpt.sound,
          badge: notification.badge || 1,
          categoryIdentifier: notification.categoryIdentifier,
        },
        trigger: resolvedTrigger,
      });
      return identifier;
    } catch (error) {
      console.error("❌ Erreur lors de la planification de la notification:", error);
      return "";
    }
  }

  /**
   * Annule une notification planifiée
   */
  async cancelNotification(identifier: string): Promise<void> {
    try {
      await Notifications.cancelScheduledNotificationAsync(identifier);
    } catch (error) {
      console.error("❌ Erreur lors de l'annulation de la notification:", error);
    }
  }

  /**
   * Liste les notifications planifiées (réconciliation Phase G)
   */
  async getAllScheduledNotifications(): Promise<ScheduledNotificationInfo[]> {
    try {
      const scheduled = await Notifications.getAllScheduledNotificationsAsync();
      return scheduled.map((n) => ({
        identifier: n.identifier,
        data: (n.content?.data as Record<string, unknown> | undefined) ?? undefined,
      }));
    } catch (error) {
      console.error("❌ Erreur lors de la liste des notifications planifiées:", error);
      return [];
    }
  }

  /**
   * Annule toutes les notifications
   */
  async cancelAllNotifications(): Promise<void> {
    try {
      await Notifications.cancelAllScheduledNotificationsAsync();
      console.log("🗑️ Toutes les notifications ont été annulées");
    } catch (error) {
      console.error("❌ Erreur lors de l'annulation des notifications:", error);
    }
  }

  /**
   * Nettoie les listeners
   */
  cleanup(): void {
    this.responseListener?.remove();
    this.responseListener = null;
    this.isInitialized = false;
  }

  async clearBadge(): Promise<void> {
    await Notifications.setBadgeCountAsync(0).catch(() => false);
  }
}

// Export singleton
export const notificationService = NativeNotificationService.getInstance();
