// Pure onboarding metadata and navigation decisions (product polish).
// No React Native / storage imports so the flow is testable under Node.

export type OnboardingSlideId = "track" | "accounts" | "insights" | "privacy";

export interface OnboardingSlideMeta {
  id: OnboardingSlideId;
  icon: "trending-up" | "layers" | "sparkles" | "shield-checkmark";
  accent: string;
}

/** Short, capability-driven onboarding (4 real product capabilities). */
export const ONBOARDING_SLIDES: OnboardingSlideMeta[] = [
  { id: "track", icon: "trending-up", accent: "#16a34a" },
  { id: "accounts", icon: "layers", accent: "#2563eb" },
  { id: "insights", icon: "sparkles", accent: "#7c3aed" },
  { id: "privacy", icon: "shield-checkmark", accent: "#0d9488" },
];

export const ONBOARDING_STORAGE_KEY = "hasCompletedOnboarding";
/** Slides seen but first-account setup not finished yet (first run only). */
export const ONBOARDING_SLIDES_SEEN_KEY = "ajiya_onboarding_slides_seen_v1";
export const ONBOARDING_SETUP_ROUTE = "/onboarding-setup" as const;

/** Currencies offered for the first account (same short list as Accounts). */
export const FIRST_ACCOUNT_CURRENCIES = [
  "XOF",
  "XAF",
  "EUR",
  "USD",
  "NGN",
  "GHS",
  "MAD",
  "DZD",
] as const;
export const DEFAULT_FIRST_ACCOUNT_CURRENCY = "XOF";

/** Account types offered for the first account (same set as Accounts). */
export const FIRST_ACCOUNT_TYPES = [
  "personal",
  "family",
  "business",
  "cash",
  "bank",
  "card",
  "savings",
  "mobile_money",
  "investment",
  "crypto",
] as const;
export type FirstAccountType = (typeof FIRST_ACCOUNT_TYPES)[number];
export const DEFAULT_FIRST_ACCOUNT_TYPE: FirstAccountType = "personal";

export interface FirstAccountDraft {
  userName: string;
  accountName: string;
  accountType: FirstAccountType;
  currency: string;
  initialBalance: number;
}

/** Parses a decimal-pad amount ("12,5" / "12.5"); invalid or negative -> 0. */
export function parseInitialBalanceInput(value: string): number {
  const normalized = value.replace(/[\s ]/g, "").replace(",", ".");
  if (!normalized || normalized === ".") return 0;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return Math.round(parsed * 100) / 100;
}

/** Normalizes first-run setup input with localized fallbacks for empty names. */
export function normalizeFirstAccountDraft(
  input: {
    userName?: unknown;
    accountName?: unknown;
    accountType?: unknown;
    currency?: unknown;
    initialBalance?: unknown;
  },
  fallbacks: { userName: string; accountName: string; currency?: string; accountType?: string }
): FirstAccountDraft {
  const cleanName = (value: unknown, fallback: string, maxLength: number) =>
    typeof value === "string" && value.trim() ? value.trim().slice(0, maxLength) : fallback;
  const cleanType = (value: unknown): FirstAccountType => {
    if (typeof value === "string" && (FIRST_ACCOUNT_TYPES as readonly string[]).includes(value)) {
      return value as FirstAccountType;
    }
    const fallback = fallbacks.accountType || DEFAULT_FIRST_ACCOUNT_TYPE;
    return (FIRST_ACCOUNT_TYPES as readonly string[]).includes(fallback)
      ? (fallback as FirstAccountType)
      : DEFAULT_FIRST_ACCOUNT_TYPE;
  };
  const cleanCurrency = (value: unknown) => {
    const candidate = typeof value === "string" ? value.trim().toUpperCase() : "";
    if ((FIRST_ACCOUNT_CURRENCIES as readonly string[]).includes(candidate)) return candidate;
    const fallback = (fallbacks.currency || DEFAULT_FIRST_ACCOUNT_CURRENCY).toUpperCase();
    return (FIRST_ACCOUNT_CURRENCIES as readonly string[]).includes(fallback)
      ? fallback
      : DEFAULT_FIRST_ACCOUNT_CURRENCY;
  };
  const rawBalance = input.initialBalance;
  const initialBalance =
    typeof rawBalance === "number"
      ? Number.isFinite(rawBalance) && rawBalance > 0
        ? Math.round(rawBalance * 100) / 100
        : 0
      : typeof rawBalance === "string"
        ? parseInitialBalanceInput(rawBalance)
        : 0;
  return {
    userName: cleanName(input.userName, fallbacks.userName, 60),
    accountName: cleanName(input.accountName, fallbacks.accountName, 80),
    accountType: cleanType(input.accountType),
    currency: cleanCurrency(input.currency),
    initialBalance,
  };
}

export type EntryRoute = "/onboarding" | "/onboarding-setup" | "/auth/login" | "/(tabs)/dashboard";

export interface EntryState {
  isInitialized: boolean;
  isAuthenticated: boolean;
  hasLocalSession: boolean;
  onboardingCompleted: boolean;
  /** Slides finished but first-account setup not done yet (first run). */
  onboardingSlidesSeen?: boolean;
}

/**
 * Decides the initial route. While auth is not initialized returns null so
 * the splash/loading gate never flashes onboarding or login.
 */
export function resolveEntryRoute(state: EntryState): EntryRoute | null {
  if (!state.isInitialized) return null;
  if (state.isAuthenticated || state.hasLocalSession) return "/(tabs)/dashboard";
  if (state.onboardingCompleted) return "/auth/login";
  if (state.onboardingSlidesSeen) return "/onboarding-setup";
  return "/onboarding";
}

/**
 * After the onboarding slides (skip or finish) first-run users land on the
 * first-account setup step (username, first account, initial balance). From
 * there they can continue without a cloud account or go to auth instead.
 */
export function resolveOnboardingExitRoute(): typeof ONBOARDING_SETUP_ROUTE {
  return ONBOARDING_SETUP_ROUTE;
}

/**
 * Auth screens only redirect an already-authenticated user when onboarding is
 * done AND a workspace exists, preventing ping-pong between index/login.
 */
export function shouldRedirectAwayFromAuth(state: {
  isInitialized: boolean;
  isAuthenticated: boolean;
  hasWorkspace: boolean;
}): boolean {
  return state.isInitialized && state.isAuthenticated && state.hasWorkspace;
}
