import AsyncStorage from "@react-native-async-storage/async-storage";
import * as DocumentPicker from "expo-document-picker";

export type NotificationSoundPreset = "default" | "chime" | "coin" | "silent" | "custom";

export interface NotificationSoundConfig {
  preset: NotificationSoundPreset;
  customUri?: string | null;
  customName?: string | null;
}

const STORAGE_KEY = "ajiya_notification_sound";

export const NOTIFICATION_SOUND_PRESETS: Array<{
  id: NotificationSoundPreset;
  labelKey: string;
  fallback: string;
}> = [
  { id: "default", labelKey: "notifications.sound_default", fallback: "Défaut" },
  { id: "chime", labelKey: "notifications.sound_chime", fallback: "Carillon" },
  { id: "coin", labelKey: "notifications.sound_coin", fallback: "Pièce" },
  { id: "silent", labelKey: "notifications.sound_silent", fallback: "Silencieux" },
  { id: "custom", labelKey: "notifications.sound_custom", fallback: "Importer" },
];

export async function getNotificationSoundConfig(): Promise<NotificationSoundConfig> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return { preset: "default" };
    return JSON.parse(raw) as NotificationSoundConfig;
  } catch {
    return { preset: "default" };
  }
}

export async function saveNotificationSoundConfig(
  config: NotificationSoundConfig
): Promise<NotificationSoundConfig> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  return config;
}

export async function pickCustomNotificationSound(): Promise<NotificationSoundConfig | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["audio/*"],
    copyToCacheDirectory: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  return saveNotificationSoundConfig({
    preset: "custom",
    customUri: asset.uri,
    customName: asset.name || "custom-sound",
  });
}

export async function resolveNotificationSoundOption(): Promise<{
  sound: string | boolean;
  channelId: string;
}> {
  const cfg = await getNotificationSoundConfig();
  switch (cfg.preset) {
    case "chime":
      return { sound: "chime.wav", channelId: "ajiya_chime" };
    case "coin":
      return { sound: "coin.wav", channelId: "ajiya_coin" };
    case "silent":
      return { sound: false, channelId: "ajiya_silent" };
    case "custom":
      return {
        sound: cfg.customUri || true,
        channelId: "default",
      };
    case "default":
    default:
      return { sound: true, channelId: "default" };
  }
}
