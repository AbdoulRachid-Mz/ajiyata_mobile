// Storage adapter for the notification frequency policy (single source).
import { Storage } from "@/lib/storage";
import {
  NOTIFICATION_POLICY_STORAGE_KEY,
  defaultNotificationPolicyState,
  normalizePolicyState,
  type NotificationPolicyState,
} from "./notification-policy";

export const LAST_APP_ACTIVE_STORAGE_KEY = "ajiya_last_app_active_at";

export async function getNotificationPolicyState(): Promise<NotificationPolicyState> {
  try {
    const raw = await Storage.getItem<unknown>(NOTIFICATION_POLICY_STORAGE_KEY);
    return normalizePolicyState(raw);
  } catch {
    return defaultNotificationPolicyState();
  }
}

export async function saveNotificationPolicyState(
  state: NotificationPolicyState
): Promise<NotificationPolicyState> {
  try {
    await Storage.setItem(NOTIFICATION_POLICY_STORAGE_KEY, state);
  } catch {
    // best-effort persistence; in-memory scheduler still enforces caps
  }
  return state;
}

export async function updateNotificationPolicyState(
  updater: (state: NotificationPolicyState) => NotificationPolicyState
): Promise<NotificationPolicyState> {
  const current = await getNotificationPolicyState();
  return saveNotificationPolicyState(updater(current));
}

export async function getLastAppActiveAt(): Promise<number | null> {
  try {
    return await Storage.getItem<number>(LAST_APP_ACTIVE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export async function markAppActive(now: Date = new Date()): Promise<void> {
  try {
    await Storage.setItem(LAST_APP_ACTIVE_STORAGE_KEY, now.getTime());
  } catch {
    // best-effort
  }
}
