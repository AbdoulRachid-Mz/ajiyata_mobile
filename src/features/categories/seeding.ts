import { db } from "@/db";
import { categories } from "@/db/schema";
import type { Category } from "@/types";
import { eq } from "drizzle-orm";
import { enqueueSyncEvent } from "@/features/sync/enqueue";
import { generateUUID } from "@/utils/uuid";
import { getRawCategoriesForAccountType } from "./constants";
import { planMissingSystemCategories } from "./category-scope";

/**
 * Idempotent system-category seeding for an account (Phase E).
 *
 * System defaults are persisted with their stable i18n key and canonical
 * (untranslated) name; labels are localized by key at display time.
 * Re-running is a no-op for keys already present (also enforced by the
 * partial unique index on (account_id, stable_key)).
 */
export async function seedSystemCategoriesForAccount(
  accountId: string,
  accountType: "personal" | "business" | "family",
  deviceId: string
): Promise<Category[]> {
  const existing = (await db
    .select({ stableKey: categories.stableKey })
    .from(categories)
    .where(eq(categories.accountId, accountId))) as Array<{ stableKey: string | null }>;

  const missing = planMissingSystemCategories(
    existing.map((r) => r.stableKey),
    getRawCategoriesForAccountType(accountType)
  );
  if (missing.length === 0) return [];

  const now = new Date();
  const rows = missing.map((cat) => ({
    id: generateUUID(),
    accountId,
    scope: "system" as const,
    stableKey: cat.translationKey,
    userId: null,
    name: cat.name,
    type: cat.type,
    color: cat.color,
    icon: cat.icon,
    isDefault: true,
    isActive: true,
    createdAt: now,
    updatedAt: now,
    deviceId,
    version: 1,
    syncStatus: "pending" as const,
    metadata: {},
  }));

  const inserted = (await db
    .insert(categories)
    .values(rows as any)
    .returning()) as Category[];
  for (const category of inserted) {
    await enqueueSyncEvent("categories", category.id, "create", category as any);
  }
  return inserted;
}
