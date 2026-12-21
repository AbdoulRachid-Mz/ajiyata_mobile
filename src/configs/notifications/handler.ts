// src/configs/notifications/handler.ts

import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import i18n from "@/configs/i18n";

/**
 * Configure le handler de notifications global
 * Défini comment les notifications sont affichées quand l'application est OUVERTE
 */
export function setupNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
    }),
  });

  console.log("✅ Notification handler configuré");
}

/**
 * Configure les catégories de notifications avec actions
 */
export async function setupNotificationCategories() {
  try {
    // Catégorie pour les rappels de budget
    await Notifications.setNotificationCategoryAsync("BUDGET_REMINDER", [
      {
        identifier: "CREATE_BUDGET",
        buttonTitle: String(i18n.t("notifications.actions.create_budget")),
        options: {
          opensAppToForeground: true,
        },
      },
      {
        identifier: "VIEW_BUDGETS",
        buttonTitle: String(i18n.t("notifications.actions.view_budgets")),
        options: {
          opensAppToForeground: true,
        },
      },
    ]);

    // Catégorie pour les alertes de budget dépassé
    await Notifications.setNotificationCategoryAsync("BUDGET_ALERT", [
      {
        identifier: "VIEW_TRANSACTIONS",
        buttonTitle: String(i18n.t("notifications.actions.view_transactions")),
        options: {
          opensAppToForeground: true,
        },
      },
      {
        identifier: "EDIT_BUDGET",
        buttonTitle: String(i18n.t("notifications.actions.edit_budget")),
        options: {
          opensAppToForeground: true,
        },
      },
    ]);

    // Catégorie pour les rappels d'épargne
    await Notifications.setNotificationCategoryAsync("SAVINGS_REMINDER", [
      {
        identifier: "ADD_SAVINGS",
        buttonTitle: String(i18n.t("notifications.actions.add_savings")),
        options: {
          opensAppToForeground: true,
        },
      },
      {
        identifier: "VIEW_GOALS",
        buttonTitle: String(i18n.t("notifications.actions.view_goals")),
        options: {
          opensAppToForeground: true,
        },
      },
    ]);

    // Catégorie pour les rappels quotidiens
    await Notifications.setNotificationCategoryAsync("DAILY_REMINDER", [
      {
        identifier: "VIEW_DASHBOARD",
        buttonTitle: String(i18n.t("notifications.actions.view_dashboard", "Ouvrir")),
        options: { opensAppToForeground: true },
      },
    ]);

    // Catégorie pour les objectifs atteints
    await Notifications.setNotificationCategoryAsync("GOAL_ACHIEVED", [
      {
        identifier: "VIEW_GOALS",
        buttonTitle: String(i18n.t("notifications.actions.view_goals")),
        options: { opensAppToForeground: true },
      },
    ]);

    // Catégorie pour les conseils financiers
    await Notifications.setNotificationCategoryAsync("TIPS", [
      {
        identifier: "VIEW_DASHBOARD",
        buttonTitle: String(i18n.t("notifications.actions.view_dashboard", "Ouvrir")),
        options: { opensAppToForeground: true },
      },
    ]);

    console.log("✅ Catégories de notifications configurées");
  } catch (error) {
    console.error("❌ Erreur lors de la configuration des catégories:", error);
  }
}

/**
 * Configure tous les canaux Android
 */
export async function setupAndroidChannels() {
  if (Platform.OS !== "android") return;

  try {
    // Canal par défaut
    await Notifications.setNotificationChannelAsync("default", {
      name: "Notifications",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#16a34a",
      // sound omitted -> system default (avoid custom "default" lookup warning)
      showBadge: true,
    });

    // Canal pour les rappels de budget
    await Notifications.setNotificationChannelAsync("budget_reminder", {
      name: String(i18n.t("notifications.categories.budget_reminder")),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#f59e0b",
      // sound omitted -> system default (avoid custom "default" lookup warning)
      showBadge: true,
    });

    // Canal pour les alertes de budget dépassé
    await Notifications.setNotificationChannelAsync("budget_alert", {
      name: String(i18n.t("notifications.categories.budget_alert")),
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#ef4444",
      // sound omitted -> system default (avoid custom "default" lookup warning)
      showBadge: true,
    });

    // Canal pour les rappels d'épargne
    await Notifications.setNotificationChannelAsync("savings_reminder", {
      name: String(i18n.t("notifications.categories.savings_reminder")),
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#3b82f6",
      // sound omitted -> system default (avoid custom "default" lookup warning)
      showBadge: true,
    });

    // Canal pour les rappels quotidiens
    await Notifications.setNotificationChannelAsync("daily_reminder", {
      name: String(i18n.t("notifications.categories.daily_reminder")),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#8b5cf6",
      // sound omitted -> system default (avoid custom "default" lookup warning)
      showBadge: true,
    });

    // Canal pour les objectifs atteints
    await Notifications.setNotificationChannelAsync("goal_alerts", {
      name: String(i18n.t("notifications.goal_alerts_label", "Objectifs atteints")),
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#10b981",
      showBadge: true,
    });

    // Canal pour la synchronisation
    await Notifications.setNotificationChannelAsync("sync", {
      name: String(i18n.t("notifications.sync_label", "Synchronisation")),
      importance: Notifications.AndroidImportance.LOW,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: "#0ea5e9",
      showBadge: true,
    });

    // Canal pour les conseils financiers
    await Notifications.setNotificationChannelAsync("tips", {
      name: String(i18n.t("notifications.tips_label", "Conseils financiers")),
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: "#f59e0b",
      showBadge: true,
    });

    // Canaux dédiés aux sons personnalisés intégrés (Android 8+)
    await Notifications.setNotificationChannelAsync("ajiya_chime", {
      name: `${String(i18n.t("notifications.sound_title", "Son de notification"))} · Carillon`,
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 200, 150, 200],
      lightColor: "#16a34a",
      sound: "chime.wav",
      showBadge: true,
    });

    await Notifications.setNotificationChannelAsync("ajiya_coin", {
      name: `${String(i18n.t("notifications.sound_title", "Son de notification"))} · Pièce`,
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 180, 120, 180],
      lightColor: "#16a34a",
      sound: "coin.wav",
      showBadge: true,
    });

    await Notifications.setNotificationChannelAsync("ajiya_silent", {
      name: `${String(i18n.t("notifications.sound_title", "Son de notification"))} · Silencieux`,
      importance: Notifications.AndroidImportance.LOW,
      sound: null,
      showBadge: true,
    });

    console.log("✅ Canaux Android configurés");
  } catch (error) {
    console.error("❌ Erreur lors de la configuration des canaux:", error);
  }
}
