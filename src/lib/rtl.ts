import { I18nManager } from "react-native";

/** Directional icon helpers (Phase I): glyphs must mirror under RTL. */
export function isRTLLayout(): boolean {
  return I18nManager.isRTL;
}

/** "Back" points left in LTR and right in RTL. */
export function backIconName(): "arrow-back" | "arrow-forward" {
  return I18nManager.isRTL ? "arrow-forward" : "arrow-back";
}

/** "Forward/enter" chevron points right in LTR and left in RTL. */
export function forwardIconName(): "chevron-forward" | "chevron-back" {
  return I18nManager.isRTL ? "chevron-back" : "chevron-forward";
}
