import { I18nManager, Platform } from "react-native";

/** Directional icon helpers (Phase I): glyphs must mirror under RTL. */
export function isRTLLayout(): boolean {
  // react-native-web has no layout direction of its own: the page has it.
  if (Platform.OS === "web") {
    return typeof document !== "undefined" && document.documentElement.dir === "rtl";
  }
  return I18nManager.isRTL;
}

/** "Back" points left in LTR and right in RTL. */
export function backIconName(): "arrow-back" | "arrow-forward" {
  return isRTLLayout() ? "arrow-forward" : "arrow-back";
}

/** "Forward/enter" chevron points right in LTR and left in RTL. */
export function forwardIconName(): "chevron-forward" | "chevron-back" {
  return isRTLLayout() ? "chevron-back" : "chevron-forward";
}
