import type { TFunction } from "i18next";
import type { Category } from "@/types";

/**
 * Resolve a category display label (Phase E/I): system categories carry a
 * stableKey (i18n key like "categories.food"); user categories keep their name.
 */
export function getLocalizedCategoryName(
  t: TFunction,
  category: Pick<Category, "name" | "stableKey"> | null | undefined,
  fallbackKey = "common.other"
): string {
  if (!category) return t(fallbackKey);
  const key = (category as any).stableKey as string | null | undefined;
  if (typeof key === "string" && key.length > 0) {
    const translated = t(key);
    if (translated && translated !== key) return translated;
  }
  const name = category.name;
  return typeof name === "string" && name.trim().length > 0 ? name : t(fallbackKey);
}
