import test from "node:test";
import assert from "node:assert/strict";
import {
  RATING_MAX_PROMPTS,
  buildFeedbackEntry,
  canRequestNativeReview,
  createInitialRatingState,
  evaluateRatingEligibility,
  isRatingBlockedContext,
  markFeedbackSynced,
  markNativeReviewRequested,
  markPromptDismissed,
  markPromptShown,
  normalizeRatingState,
  pendingFeedback,
  recordPositiveAction,
  recordSessionCompleted,
  submitRatingFeedback,
  validateStars,
} from "../../src/features/rating/rating-core.ts";

const DAY = 24 * 60 * 60 * 1000;

function eligibleState(now = new Date("2026-02-10T12:00:00Z")) {
  let state = createInitialRatingState(new Date(now.getTime() - 10 * DAY));
  state = recordSessionCompleted(state);
  state = recordSessionCompleted(state);
  state = recordSessionCompleted(state);
  state = recordPositiveAction(state);
  state = recordPositiveAction(state);
  return state;
}

test("eligibility uses bounded engagement milestones and cooldowns", () => {
  const now = new Date("2026-02-10T12:00:00Z");
  let state = createInitialRatingState(now);
  assert.equal(evaluateRatingEligibility({ state, now }).reason, "too_new");
  state = createInitialRatingState(new Date(now.getTime() - 10 * DAY));
  assert.equal(evaluateRatingEligibility({ state, now }).reason, "not_enough_sessions");
  state = recordSessionCompleted(recordSessionCompleted(recordSessionCompleted(state)));
  assert.equal(evaluateRatingEligibility({ state, now }).reason, "not_enough_actions");
  state = recordPositiveAction(recordPositiveAction(state));
  assert.equal(evaluateRatingEligibility({ state, now }).eligible, true);

  state = markPromptShown(state, "dashboard", now);
  assert.equal(
    evaluateRatingEligibility({ state, now: new Date(now.getTime() + 5 * DAY) }).reason,
    "cooldown"
  );

  const dismissed = markPromptDismissed(state, now);
  assert.equal(
    evaluateRatingEligibility({ state: dismissed, now: new Date(now.getTime() + 5 * DAY) }).reason,
    "recently_dismissed"
  );
});

test("modal is blocked in onboarding, auth and transaction contexts", () => {
  const now = new Date("2026-02-10T12:00:00Z");
  const state = eligibleState(now);
  for (const route of [
    "/onboarding",
    "/auth/login",
    "/auth/register",
    "/transaction-create",
    "/transaction-edit",
    "/transaction-details",
  ]) {
    const result = evaluateRatingEligibility({ state, now, currentRoute: route });
    assert.equal(result.eligible, false, route);
    assert.equal(result.reason, "blocked_context", route);
  }
  assert.equal(isRatingBlockedContext("login"), true);
  assert.equal(isRatingBlockedContext("transaction_delete"), true);
  assert.equal(isRatingBlockedContext("dashboard"), false);
});

test("manual about trigger bypasses engagement gates but not blocked routes", () => {
  const now = new Date("2026-02-10T12:00:00Z");
  const fresh = createInitialRatingState(now);
  assert.equal(evaluateRatingEligibility({ state: fresh, now, manual: true }).eligible, true);
  assert.equal(
    evaluateRatingEligibility({ state: fresh, now, manual: true, currentRoute: "/auth/login" })
      .eligible,
    false
  );
});

test("prompt count is capped", () => {
  const now = new Date("2026-02-10T12:00:00Z");
  let state = eligibleState(now);
  state = { ...state, promptCount: RATING_MAX_PROMPTS };
  assert.equal(evaluateRatingEligibility({ state, now }).reason, "max_prompts");
});

test("every star rating is accepted and feedback is never gated on positivity", () => {
  const now = new Date("2026-02-10T12:00:00Z");
  for (let stars = 1; stars <= 5; stars += 1) {
    assert.equal(validateStars(stars), true);
    const entry = buildFeedbackEntry({
      id: `id-${stars}`,
      stars,
      comment: stars < 4 ? "could be better" : "great",
      context: "about",
      appVersion: "2.0.0",
      platform: "android",
      now,
    });
    const next = submitRatingFeedback(createInitialRatingState(now), entry, now);
    assert.equal(next.reviews.length, 1);
    assert.equal(next.reviews[0].stars, stars);
    assert.equal(next.lastFeedbackAt, now.toISOString());
  }
  assert.equal(validateStars(0), false);
  assert.equal(validateStars(6), false);
  assert.equal(validateStars(4.5), false);
  assert.equal(validateStars(Number.NaN), false);
});

test("offline feedback stays pending and can be marked synced", () => {
  const entry = buildFeedbackEntry({
    id: "fb-1",
    stars: 2,
    context: "dashboard",
    appVersion: "2.0.0",
    platform: "ios",
  });
  let state = submitRatingFeedback(createInitialRatingState(), entry);
  assert.equal(pendingFeedback(state).length, 1);
  assert.equal(pendingFeedback(state)[0].comment, "");
  state = markFeedbackSynced(state, ["fb-1"]);
  assert.equal(pendingFeedback(state).length, 0);
  assert.equal(state.reviews[0].synced, true);
});

test("native review cooldown and state normalization survive corrupted storage", () => {
  const now = new Date("2026-02-10T12:00:00Z");
  let state = createInitialRatingState(now);
  assert.equal(canRequestNativeReview(state, now), true);
  state = markNativeReviewRequested(state, now);
  assert.equal(canRequestNativeReview(state, now), false);
  assert.equal(canRequestNativeReview(state, new Date(now.getTime() + 31 * DAY)), true);

  const normalized = normalizeRatingState({
    completedSessions: -5,
    promptCount: "bad",
    reviews: [{ id: "ok", stars: 5 }, { bad: true }, null],
  });
  assert.equal(normalized.completedSessions, 0);
  assert.equal(normalized.promptCount, 0);
  assert.equal(normalized.reviews.length, 1);
});
