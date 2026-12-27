import { Storage } from "@/lib/storage";

const STORAGE_KEY = "ajiya_notif_tips_v1";
const MAX_HISTORY = 30;

interface StoredTips {
  /** Ids already displayed, most recent last. */
  history: string[];
  /** Ids scheduled by the last plan; they become history once their date is past. */
  pending: { id: string; at: number }[];
}

async function load(): Promise<StoredTips> {
  const stored = await Storage.getItem<Partial<StoredTips>>(STORAGE_KEY).catch(() => null);
  return {
    history: Array.isArray(stored?.history) ? stored.history : [],
    pending: Array.isArray(stored?.pending) ? stored.pending : [],
  };
}

/** Moves the recommendations displayed since the last plan to the history. */
export async function readRecommendationHistory(now: Date): Promise<string[]> {
  const { history, pending } = await load();
  const shown = pending.filter((item) => item.at <= now.getTime()).map((item) => item.id);
  return [...history, ...shown].slice(-MAX_HISTORY);
}

export async function saveRecommendationPlan(
  history: string[],
  planned: { id: string; date: Date }[]
): Promise<void> {
  const pending = planned.map(({ id, date }) => ({ id, at: date.getTime() }));
  await Storage.setItem(STORAGE_KEY, { history, pending }).catch(() => undefined);
}
