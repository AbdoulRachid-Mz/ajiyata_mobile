import { router } from "expo-router";

/**
 * Leaves the current screen. A screen opened from a widget, a notification or
 * a link has nothing behind it: `router.back()` would leave it open.
 */
export function goBackOrHome(): void {
  if (router.canGoBack()) router.back();
  else router.replace("/");
}
