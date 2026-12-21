import test from "node:test";
import assert from "node:assert/strict";
import {
  __resetSuggestionSessionCacheForTests,
  getCachedSuggestions,
  getSuggestionUiState,
  hideSuggestionItem,
  loadSuggestionsOncePerSession,
  setCachedSuggestions,
  setSuggestionDismissed,
  suggestionCacheKey,
} from "../../src/features/suggestions/session-cache.ts";

test("cache key is account and feature scoped", () => {
  assert.equal(suggestionCacheKey("acc-1", "budgets"), "acc-1:budgets");
  assert.notEqual(suggestionCacheKey("acc-1", "budgets"), suggestionCacheKey("acc-2", "budgets"));
  assert.notEqual(suggestionCacheKey("acc-1", "budgets"), suggestionCacheKey("acc-1", "goals"));
});

test("loader runs once per account+feature even across remounts and refresh", async () => {
  __resetSuggestionSessionCacheForTests();
  let calls = 0;
  const loader = async () => {
    calls += 1;
    return [{ id: "a" }];
  };
  const first = await loadSuggestionsOncePerSession("acc-1", "budgets", loader);
  const second = await loadSuggestionsOncePerSession("acc-1", "budgets", loader);
  const third = await loadSuggestionsOncePerSession("acc-1", "budgets", loader);
  assert.equal(calls, 1);
  assert.equal(first.status, "loaded");
  assert.equal(second.loadedAt, first.loadedAt);
  assert.equal(third.data.length, 1);
  // Different account gets its own fetch.
  await loadSuggestionsOncePerSession("acc-2", "budgets", loader);
  assert.equal(calls, 2);
});

test("empty results and errors are cached and not retried during the session", async () => {
  __resetSuggestionSessionCacheForTests();
  let emptyCalls = 0;
  const emptyLoader = async () => {
    emptyCalls += 1;
    return [];
  };
  const empty = await loadSuggestionsOncePerSession("acc-1", "goals", emptyLoader);
  assert.equal(empty.status, "empty");
  await loadSuggestionsOncePerSession("acc-1", "goals", emptyLoader);
  assert.equal(emptyCalls, 1);

  let errorCalls = 0;
  const errorLoader = async (): Promise<string[]> => {
    errorCalls += 1;
    throw new Error("database unavailable");
  };
  const failed = await loadSuggestionsOncePerSession("acc-1", "transactions", errorLoader);
  assert.equal(failed.status, "error");
  assert.equal(failed.error, "database unavailable");
  const again = await loadSuggestionsOncePerSession("acc-1", "transactions", errorLoader);
  assert.equal(again.status, "error");
  assert.equal(errorCalls, 1);
  assert.ok(getCachedSuggestions("acc-1", "transactions"));
});

test("dismissal and hidden items persist for the process session", () => {
  __resetSuggestionSessionCacheForTests();
  assert.deepEqual(getSuggestionUiState("acc-1", "budgets"), {
    dismissed: false,
    hiddenIds: [],
  });
  setSuggestionDismissed("acc-1", "budgets", true);
  hideSuggestionItem("acc-1", "budgets", "cat-1");
  hideSuggestionItem("acc-1", "budgets", "cat-1");
  const state = getSuggestionUiState("acc-1", "budgets");
  assert.equal(state.dismissed, true);
  assert.deepEqual(state.hiddenIds, ["cat-1"]);
  assert.equal(getSuggestionUiState("acc-2", "budgets").dismissed, false);
});

test("new process simulation resets cache", async () => {
  __resetSuggestionSessionCacheForTests();
  setCachedSuggestions("acc-1", "budgets", "loaded", [{ id: 1 }]);
  assert.ok(getCachedSuggestions("acc-1", "budgets"));
  __resetSuggestionSessionCacheForTests();
  assert.equal(getCachedSuggestions("acc-1", "budgets"), null);
});
