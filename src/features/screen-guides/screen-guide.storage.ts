import { Storage } from "@/lib/storage";
import type { ScreenGuideId } from "./screen-guides";

const SCREEN_GUIDE_PREFIX = "ajiya_screen_guide_seen_v1";

type SeenMap = Partial<Record<ScreenGuideId, string>>; // ISO timestamp

function scopeKey(userId?: string | null): string {
  const scope = userId && userId.trim() ? userId.trim() : "guest";
  return `${SCREEN_GUIDE_PREFIX}:${scope}`;
}

export async function getSeenScreenGuides(userId?: string | null): Promise<SeenMap> {
  const raw = await Storage.getItem<unknown>(scopeKey(userId));
  if (!raw || typeof raw !== "object") return {};
  return raw as SeenMap;
}

export async function hasSeenScreenGuide(
  screenId: ScreenGuideId,
  userId?: string | null
): Promise<boolean> {
  const map = await getSeenScreenGuides(userId);
  return typeof map[screenId] === "string" && map[screenId]!.length > 0;
}

export async function markScreenGuideSeen(
  screenId: ScreenGuideId,
  userId?: string | null,
  seenAt: Date = new Date()
): Promise<void> {
  const key = scopeKey(userId);
  const current = await getSeenScreenGuides(userId);
  if (typeof current[screenId] === "string") return; // already seen; keep first-seen timestamp
  await Storage.setItem(key, {
    ...current,
    [screenId]: seenAt.toISOString(),
  });
}

export async function resetScreenGuidesForTests(userId?: string | null): Promise<void> {
  await Storage.removeItem(scopeKey(userId));
}
