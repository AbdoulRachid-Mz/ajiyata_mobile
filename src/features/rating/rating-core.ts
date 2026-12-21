// Rating prompt eligibility, cooldown and persistence core (pure / testable).
// Never gates the native review prompt on a positive star rating: feedback is
// accepted for every score and store review is always optional.

export type RatingBlockContext =
  | "onboarding"
  | "login"
  | "register"
  | "transaction_create"
  | "transaction_edit"
  | "transaction_delete";

export type RatingPromptContext =
  | "dashboard"
  | "about"
  | "goals"
  | "budgets"
  | "settings"
  | "manual";

export interface RatingFeedbackEntry {
  id: string;
  stars: number;
  comment: string;
  context: RatingPromptContext;
  createdAt: string;
  appVersion: string;
  platform: string;
  /** Pending cloud sync marker (offline-first outbox). */
  synced: boolean;
}

export interface RatingState {
  schemaVersion: 1;
  installDate: string;
  completedSessions: number;
  positiveActions: number;
  lastPromptAt: string | null;
  lastDismissedAt: string | null;
  lastFeedbackAt: string | null;
  lastNativeReviewAt: string | null;
  promptCount: number;
  reviews: RatingFeedbackEntry[];
}

export const RATING_STORAGE_KEY = "ajiya_rating_state_v1";
export const RATING_MIN_SESSIONS = 3;
export const RATING_MIN_POSITIVE_ACTIONS = 2;
export const RATING_MIN_DAYS_SINCE_INSTALL = 2;
export const RATING_PROMPT_COOLDOWN_DAYS = 30;
export const RATING_DISMISS_COOLDOWN_DAYS = 14;
export const RATING_NEGATIVE_FEEDBACK_COOLDOWN_DAYS = 60;
export const RATING_MAX_PROMPTS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

export function createInitialRatingState(now: Date = new Date()): RatingState {
  return {
    schemaVersion: 1,
    installDate: now.toISOString(),
    completedSessions: 0,
    positiveActions: 0,
    lastPromptAt: null,
    lastDismissedAt: null,
    lastFeedbackAt: null,
    lastNativeReviewAt: null,
    promptCount: 0,
    reviews: [],
  };
}

export function normalizeRatingState(raw: unknown, now: Date = new Date()): RatingState {
  const base = createInitialRatingState(now);
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Partial<RatingState>;
  return {
    schemaVersion: 1,
    installDate: typeof r.installDate === "string" ? r.installDate : base.installDate,
    completedSessions: Math.max(0, Number(r.completedSessions) || 0),
    positiveActions: Math.max(0, Number(r.positiveActions) || 0),
    lastPromptAt: typeof r.lastPromptAt === "string" ? r.lastPromptAt : null,
    lastDismissedAt: typeof r.lastDismissedAt === "string" ? r.lastDismissedAt : null,
    lastFeedbackAt: typeof r.lastFeedbackAt === "string" ? r.lastFeedbackAt : null,
    lastNativeReviewAt: typeof r.lastNativeReviewAt === "string" ? r.lastNativeReviewAt : null,
    promptCount: Math.max(0, Number(r.promptCount) || 0),
    reviews: Array.isArray(r.reviews)
      ? r.reviews.filter(
          (entry): entry is RatingFeedbackEntry =>
            !!entry &&
            typeof entry === "object" &&
            typeof (entry as RatingFeedbackEntry).id === "string" &&
            typeof (entry as RatingFeedbackEntry).stars === "number"
        )
      : [],
  };
}

export function isRatingBlockedContext(context: string | null | undefined): boolean {
  if (!context) return false;
  return (
    context === "onboarding" ||
    context === "login" ||
    context === "register" ||
    context.startsWith("transaction")
  );
}

function daysSince(iso: string | null, now: Date): number {
  if (!iso) return Number.POSITIVE_INFINITY;
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return Number.POSITIVE_INFINITY;
  return (now.getTime() - time) / DAY_MS;
}

export interface RatingEligibilityInput {
  state: RatingState;
  now?: Date;
  currentRoute?: string | null;
  /** When true, user explicitly opened "Rate the app" from About. */
  manual?: boolean;
}

export interface RatingEligibilityResult {
  eligible: boolean;
  reason:
    | "eligible"
    | "manual"
    | "blocked_context"
    | "not_enough_sessions"
    | "not_enough_actions"
    | "too_new"
    | "cooldown"
    | "max_prompts"
    | "already_reviewed"
    | "route_inactive"
    | "recently_dismissed";
}

function isBlockedRoute(route: string | null | undefined): boolean {
  if (!route) return false;
  const normalized = route.toLowerCase();
  return (
    normalized.includes("onboarding") ||
    normalized.includes("/auth/") ||
    normalized.includes("login") ||
    normalized.includes("register") ||
    normalized.includes("transaction-create") ||
    normalized.includes("transaction-edit") ||
    normalized.includes("transaction-details") ||
    normalized.includes("modal")
  );
}

/**
 * Bounded, deterministic eligibility. Randomized timing is intentionally NOT
 * used: bounded engagement milestones + strict cooldowns avoid nagging.
 */
export function evaluateRatingEligibility(input: RatingEligibilityInput): RatingEligibilityResult {
  const now = input.now ?? new Date();
  const { state } = input;

  if (isRatingBlockedContext(input.currentRoute) || isBlockedRoute(input.currentRoute)) {
    return { eligible: false, reason: "blocked_context" };
  }

  if (input.manual) return { eligible: true, reason: "manual" };

  if (state.reviews.length > 0 && daysSince(state.lastFeedbackAt, now) < 365) {
    return { eligible: false, reason: "already_reviewed" };
  }
  if (state.promptCount >= RATING_MAX_PROMPTS) {
    return { eligible: false, reason: "max_prompts" };
  }
  if (daysSince(state.installDate, now) < RATING_MIN_DAYS_SINCE_INSTALL) {
    return { eligible: false, reason: "too_new" };
  }
  if (state.completedSessions < RATING_MIN_SESSIONS) {
    return { eligible: false, reason: "not_enough_sessions" };
  }
  if (state.positiveActions < RATING_MIN_POSITIVE_ACTIONS) {
    return { eligible: false, reason: "not_enough_actions" };
  }
  if (
    state.lastDismissedAt &&
    daysSince(state.lastDismissedAt, now) < RATING_DISMISS_COOLDOWN_DAYS
  ) {
    return { eligible: false, reason: "recently_dismissed" };
  }
  if (state.lastPromptAt && daysSince(state.lastPromptAt, now) < RATING_PROMPT_COOLDOWN_DAYS) {
    return { eligible: false, reason: "cooldown" };
  }
  if (state.lastFeedbackAt) {
    const lastReview = state.reviews[state.reviews.length - 1];
    const negative = lastReview && lastReview.stars <= 3;
    const cooldown = negative
      ? RATING_NEGATIVE_FEEDBACK_COOLDOWN_DAYS
      : RATING_PROMPT_COOLDOWN_DAYS;
    if (daysSince(state.lastFeedbackAt, now) < cooldown) {
      return { eligible: false, reason: "cooldown" };
    }
  }
  return { eligible: true, reason: "eligible" };
}

export function recordSessionCompleted(state: RatingState, now = new Date()): RatingState {
  return {
    ...state,
    completedSessions: state.completedSessions + 1,
    installDate: state.installDate || now.toISOString(),
  };
}

export function recordPositiveAction(state: RatingState): RatingState {
  return { ...state, positiveActions: state.positiveActions + 1 };
}

export function markPromptShown(
  state: RatingState,
  context: RatingPromptContext,
  now = new Date()
): RatingState {
  return {
    ...state,
    promptCount: state.promptCount + 1,
    lastPromptAt: now.toISOString(),
    reviews: state.reviews,
    // context intentionally not persisted separately; kept for future scoring
    ...(context ? {} : {}),
  };
}

export function markPromptDismissed(state: RatingState, now = new Date()): RatingState {
  return { ...state, lastDismissedAt: now.toISOString() };
}

export function validateStars(stars: number): boolean {
  return Number.isInteger(stars) && stars >= 1 && stars <= 5;
}

export function buildFeedbackEntry(input: {
  id: string;
  stars: number;
  comment?: string;
  context: RatingPromptContext;
  appVersion: string;
  platform: string;
  now?: Date;
}): RatingFeedbackEntry {
  return {
    id: input.id,
    stars: input.stars,
    comment: (input.comment ?? "").trim().slice(0, 1000),
    context: input.context,
    createdAt: (input.now ?? new Date()).toISOString(),
    appVersion: input.appVersion,
    platform: input.platform,
    synced: false,
  };
}

export function submitRatingFeedback(
  state: RatingState,
  entry: RatingFeedbackEntry,
  now = new Date()
): RatingState {
  return {
    ...state,
    reviews: [...state.reviews, entry].slice(-50),
    lastFeedbackAt: now.toISOString(),
    promptCount: state.promptCount,
  };
}

export function markNativeReviewRequested(state: RatingState, now = new Date()): RatingState {
  return { ...state, lastNativeReviewAt: now.toISOString() };
}

/** Owns one pending native review request; used for cooldown/badge display. */
export function canRequestNativeReview(state: RatingState, now = new Date()): boolean {
  if (!state.lastNativeReviewAt) return true;
  return daysSince(state.lastNativeReviewAt, now) >= RATING_PROMPT_COOLDOWN_DAYS;
}

export function pendingFeedback(state: RatingState): RatingFeedbackEntry[] {
  return state.reviews.filter((review) => !review.synced);
}

export function markFeedbackSynced(state: RatingState, ids: string[]): RatingState {
  const set = new Set(ids);
  return {
    ...state,
    reviews: state.reviews.map((review) =>
      set.has(review.id) ? { ...review, synced: true } : review
    ),
  };
}
