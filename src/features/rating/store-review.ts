// Native store review integration with safe web fallback. expo-store-review
// is loaded lazily so Expo Go / web builds never crash when the native module
// is absent. Store review is NEVER conditioned on the user's star rating.

import { Linking, Platform } from "react-native";

const DEFAULT_ANDROID_PACKAGE = "com.ajiyata.app";
const DEFAULT_IOS_APP_ID = "";

function fallbackStoreUrl(): string {
  if (Platform.OS === "android") {
    return `https://play.google.com/store/apps/details?id=${DEFAULT_ANDROID_PACKAGE}`;
  }
  if (Platform.OS === "ios" && DEFAULT_IOS_APP_ID) {
    return `https://apps.apple.com/app/id${DEFAULT_IOS_APP_ID}`;
  }
  return "https://ajiyata.app";
}

export async function requestNativeStoreReview(): Promise<"native" | "fallback" | "failed"> {
  try {
    const mod = await import("expo-store-review");
    const available = (await mod.isAvailableAsync?.()) ?? false;
    if (available && typeof mod.requestReview === "function") {
      await mod.requestReview();
      return "native";
    }
  } catch {
    // Native module unavailable (Expo Go/web): fall back to the store URL.
  }
  try {
    await Linking.openURL(fallbackStoreUrl());
    return "fallback";
  } catch {
    return "failed";
  }
}

export function getStoreUrl(): string {
  return fallbackStoreUrl();
}
