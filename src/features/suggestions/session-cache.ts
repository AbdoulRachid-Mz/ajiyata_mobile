// Process-scoped session cache for one-shot intelligent suggestions.
// A module-level Map survives remounts, tab focus changes and foreground /
// background transitions, and resets naturally on a new app process.
// Keys are accountId + feature so switching accounts stays isolated.

export type SuggestionFeature = "transactions" | "budgets" | "goals";

export type SuggestionLoadStatus = "loaded" | "empty" | "error";

export interface SuggestionCacheEntry<T = unknown> {
  status: SuggestionLoadStatus;
  data: T[];
  loadedAt: number;
  error?: string;
}

export interface SuggestionUiState {
  dismissed: boolean;
  hiddenIds: string[];
}

const cache = new Map<string, SuggestionCacheEntry<unknown>>();
const uiState = new Map<string, SuggestionUiState>();

export function suggestionCacheKey(accountId: string, feature: SuggestionFeature): string {
  return `${accountId || "none"}:${feature}`;
}

export function getCachedSuggestions<T>(
  accountId: string,
  feature: SuggestionFeature
): SuggestionCacheEntry<T> | null {
  if (!accountId) return null;
  const entry = cache.get(suggestionCacheKey(accountId, feature));
  return entry ? (entry as SuggestionCacheEntry<T>) : null;
}

export function setCachedSuggestions<T>(
  accountId: string,
  feature: SuggestionFeature,
  status: SuggestionLoadStatus,
  data: T[] = [],
  error?: string
): SuggestionCacheEntry<T> {
  const entry: SuggestionCacheEntry<T> = {
    status,
    data: status === "loaded" ? data : [],
    loadedAt: Date.now(),
    error,
  };
  if (accountId)
    cache.set(suggestionCacheKey(accountId, feature), entry as SuggestionCacheEntry<unknown>);
  return entry;
}

/**
 * Loads suggestions at most once per app session and account+feature.
 * Empty results and errors are cached too, so remounts/focus/refresh never
 * hammer the intelligence service. No eligibility re-check is done here;
 * existing intelligence business logic is called unchanged.
 */
export async function loadSuggestionsOncePerSession<T>(
  accountId: string,
  feature: SuggestionFeature,
  loader: () => Promise<T[]>
): Promise<SuggestionCacheEntry<T>> {
  if (!accountId) return setCachedSuggestions<T>("", feature, "empty", []);
  const cached = getCachedSuggestions<T>(accountId, feature);
  if (cached) return cached;
  try {
    const result = await loader();
    const list = Array.isArray(result) ? result : [];
    return setCachedSuggestions<T>(accountId, feature, list.length > 0 ? "loaded" : "empty", list);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return setCachedSuggestions<T>(accountId, feature, "error", [], message);
  }
}

export function getSuggestionUiState(
  accountId: string,
  feature: SuggestionFeature
): SuggestionUiState {
  return uiState.get(suggestionCacheKey(accountId, feature)) ?? { dismissed: false, hiddenIds: [] };
}

export function setSuggestionDismissed(
  accountId: string,
  feature: SuggestionFeature,
  dismissed = true
): SuggestionUiState {
  const key = suggestionCacheKey(accountId, feature);
  const current = uiState.get(key) ?? { dismissed: false, hiddenIds: [] };
  const next = { ...current, dismissed };
  uiState.set(key, next);
  return next;
}

export function hideSuggestionItem(
  accountId: string,
  feature: SuggestionFeature,
  id: string
): SuggestionUiState {
  const key = suggestionCacheKey(accountId, feature);
  const current = uiState.get(key) ?? { dismissed: false, hiddenIds: [] };
  const next = {
    ...current,
    hiddenIds: current.hiddenIds.includes(id) ? current.hiddenIds : [...current.hiddenIds, id],
  };
  uiState.set(key, next);
  return next;
}

/**
 * Simulates process restart in tests. There is intentionally no production
 * call path clearing this cache on foreground/background or account switch.
 */
export function __resetSuggestionSessionCacheForTests(): void {
  cache.clear();
  uiState.clear();
}
