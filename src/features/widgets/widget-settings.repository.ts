import { Storage } from "@/lib/storage";
import {
  WIDGET_AMOUNTS_VISIBLE_KEY,
  normalizeWidgetAmountsVisible,
} from "./widget-settings";

/** Widget amounts are hidden unless the user explicitly opted in. */
export async function getWidgetAmountsVisible(): Promise<boolean> {
  try {
    const stored = await Storage.getItem<unknown>(WIDGET_AMOUNTS_VISIBLE_KEY);
    return normalizeWidgetAmountsVisible(stored);
  } catch {
    return false;
  }
}

export async function setWidgetAmountsVisible(visible: boolean): Promise<void> {
  await Storage.setItem(WIDGET_AMOUNTS_VISIBLE_KEY, visible === true);
}
