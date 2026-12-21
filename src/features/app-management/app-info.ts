import Constants from "expo-constants";
import { Platform } from "react-native";
import { Storage } from "@/lib/storage";
import { generateUUID } from "@/utils/uuid";
import type { InstalledAppInfo } from "./types";

const STORAGE_KEY_INSTALLATION_ID = "ajiya_installation_id";

export function getInstalledAppInfo(): InstalledAppInfo {
  const expoConfig = Constants.expoConfig as any;
  const version = expoConfig?.version ?? "2.0.0";
  const buildNumber =
    Platform.OS === "android"
      ? (expoConfig?.android?.versionCode ?? null)
      : Platform.OS === "ios"
        ? (expoConfig?.ios?.buildNumber ?? null)
        : null;
  const platform: InstalledAppInfo["platform"] =
    Platform.OS === "android" ? "android" : Platform.OS === "ios" ? "ios" : "web";
  return {
    version: String(version),
    buildNumber: buildNumber == null ? null : Number(buildNumber),
    platform,
    channel: __DEV__ ? "development" : "production",
  };
}

/** Stable per-install id (different from device id / hardware id). */
export async function getInstallationId(): Promise<string> {
  try {
    const existing = await Storage.getItem<string>(STORAGE_KEY_INSTALLATION_ID);
    if (existing && typeof existing === "string") return existing;
    const created = generateUUID();
    await Storage.setItem(STORAGE_KEY_INSTALLATION_ID, created);
    return created;
  } catch {
    return "unknown-installation";
  }
}
