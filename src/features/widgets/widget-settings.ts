// Pure helpers for the widget privacy opt-in ("Show amounts in widgets").

export const WIDGET_AMOUNTS_VISIBLE_KEY = "ajiya_widgets_amounts_visible_v1";

/**
 * Amounts are hidden by default: only an explicit truthy stored value turns
 * them on. Anything else (missing, malformed, "false", 0) hides amounts.
 */
export function normalizeWidgetAmountsVisible(raw: unknown): boolean {
  return raw === true || raw === 1 || raw === "1" || raw === "true";
}
