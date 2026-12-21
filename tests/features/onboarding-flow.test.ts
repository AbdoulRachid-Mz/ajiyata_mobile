import test from "node:test";
import assert from "node:assert/strict";
import {
  ONBOARDING_SETUP_ROUTE,
  ONBOARDING_SLIDES,
  normalizeFirstAccountDraft,
  parseInitialBalanceInput,
  resolveEntryRoute,
  resolveOnboardingExitRoute,
  shouldRedirectAwayFromAuth,
} from "../../src/features/onboarding/onboarding-flow.ts";

test("onboarding metadata stays short and capability-driven", () => {
  assert.equal(ONBOARDING_SLIDES.length, 4);
  const ids = ONBOARDING_SLIDES.map((slide) => slide.id);
  assert.deepEqual(ids, ["track", "accounts", "insights", "privacy"]);
  assert.equal(new Set(ids).size, ids.length);
});

test("entry route waits for initialization and never loops", () => {
  assert.equal(
    resolveEntryRoute({
      isInitialized: false,
      isAuthenticated: false,
      hasLocalSession: false,
      onboardingCompleted: false,
    }),
    null
  );
  assert.equal(
    resolveEntryRoute({
      isInitialized: true,
      isAuthenticated: true,
      hasLocalSession: false,
      onboardingCompleted: true,
    }),
    "/(tabs)/dashboard"
  );
  assert.equal(
    resolveEntryRoute({
      isInitialized: true,
      isAuthenticated: false,
      hasLocalSession: true,
      onboardingCompleted: false,
    }),
    "/(tabs)/dashboard"
  );
  assert.equal(
    resolveEntryRoute({
      isInitialized: true,
      isAuthenticated: false,
      hasLocalSession: false,
      onboardingCompleted: true,
    }),
    "/auth/login"
  );
  assert.equal(
    resolveEntryRoute({
      isInitialized: true,
      isAuthenticated: false,
      hasLocalSession: false,
      onboardingCompleted: false,
    }),
    "/onboarding"
  );
  // Slides seen but setup unfinished: resume first-account setup on cold start.
  assert.equal(
    resolveEntryRoute({
      isInitialized: true,
      isAuthenticated: false,
      hasLocalSession: false,
      onboardingCompleted: false,
      onboardingSlidesSeen: true,
    }),
    ONBOARDING_SETUP_ROUTE
  );
  // Completed onboarding still wins over a stale slides-seen flag.
  assert.equal(
    resolveEntryRoute({
      isInitialized: true,
      isAuthenticated: false,
      hasLocalSession: false,
      onboardingCompleted: true,
      onboardingSlidesSeen: true,
    }),
    "/auth/login"
  );
});

test("onboarding exits to first-account setup, not straight to auth", () => {
  assert.equal(resolveOnboardingExitRoute(), ONBOARDING_SETUP_ROUTE);
  assert.equal(ONBOARDING_SETUP_ROUTE, "/onboarding-setup");
});

test("first-account draft parsing and normalization are safe", () => {
  assert.equal(parseInitialBalanceInput(""), 0);
  assert.equal(parseInitialBalanceInput("12,5"), 12.5);
  assert.equal(parseInitialBalanceInput(" 1000 "), 1000);
  assert.equal(parseInitialBalanceInput("-4"), 0);
  assert.equal(parseInitialBalanceInput("abc"), 0);

  const fallbacks = { userName: "Utilisateur local", accountName: "Mon portefeuille" };
  assert.deepEqual(
    normalizeFirstAccountDraft(
      { userName: "  Awa ", accountName: " Cash ", currency: "eur", initialBalance: "250,50" },
      fallbacks
    ),
    {
      userName: "Awa",
      accountName: "Cash",
      accountType: "personal",
      currency: "EUR",
      initialBalance: 250.5,
    }
  );
  assert.deepEqual(normalizeFirstAccountDraft({}, fallbacks), {
    userName: "Utilisateur local",
    accountName: "Mon portefeuille",
    accountType: "personal",
    currency: "XOF",
    initialBalance: 0,
  });
  assert.equal(normalizeFirstAccountDraft({ accountType: "bank" }, fallbacks).accountType, "bank");
  assert.equal(
    normalizeFirstAccountDraft({ accountType: "nope" }, fallbacks).accountType,
    "personal"
  );
  assert.equal(normalizeFirstAccountDraft({ currency: "XXX" }, fallbacks).currency, "XOF");
  assert.equal(normalizeFirstAccountDraft({ initialBalance: -10 }, fallbacks).initialBalance, 0);
});

test("auth redirect guard requires initialized auth and a workspace", () => {
  assert.equal(
    shouldRedirectAwayFromAuth({ isInitialized: true, isAuthenticated: true, hasWorkspace: true }),
    true
  );
  assert.equal(
    shouldRedirectAwayFromAuth({ isInitialized: true, isAuthenticated: true, hasWorkspace: false }),
    false
  );
  assert.equal(
    shouldRedirectAwayFromAuth({ isInitialized: false, isAuthenticated: true, hasWorkspace: true }),
    false
  );
});
