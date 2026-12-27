/**
 * Random recommendations ("tips" category): picks what to say and when.
 *
 * Pure module. Randomness is seeded (user + date) so reconciling several times
 * a day yields the same plan instead of reshuffling scheduled notifications.
 *
 * Lock-screen privacy: contextual messages only expose names and percentages,
 * never amounts.
 */
import { isQuietHour, type QuietHoursConfig } from "./notification-policy";

export interface RecommendationContext {
  budgets: Array<{ categoryName: string; percentage: number }>;
  goals: Array<{ title: string; percentage: number; daysLeft?: number | null }>;
  /** Biggest expense category of the month, with its share of all expenses. */
  topCategory?: { name: string; share: number } | null;
  /** Null when the user never recorded a transaction. */
  daysSinceLastTransaction: number | null;
}

export interface Recommendation {
  /** Also the key under `notifications.tips` / `notifications.insights`. */
  id: string;
  kind: "tip" | "insight";
  route: string;
  vars?: Record<string, string | number>;
}

const TIP_ROUTES: Record<string, string> = {
  fifty_thirty_twenty: "/(tabs)/budgets",
  pay_yourself_first: "/(tabs)/goals",
  small_expenses: "/(tabs)/transactions",
  emergency_fund: "/(tabs)/goals",
  wait_a_day: "/(tabs)/dashboard",
  weekly_review: "/stats",
  scan_receipts: "/receipt-scanner",
  subscriptions: "/(tabs)/transactions",
  shopping_list: "/(tabs)/budgets",
  separate_accounts: "/accounts",
  round_up: "/(tabs)/goals",
  backup: "/restore-points",
};

export const TIP_IDS = Object.keys(TIP_ROUTES);
export const TIP_TITLE_COUNT = 4;

/** Small seeded generator (mulberry32 over an FNV-1a hash). */
export function createSeededRandom(seed: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  }
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let x = Math.imul(state ^ (state >>> 15), 1 | state);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Messages that are true for this user right now. */
export function buildInsights(context: RecommendationContext): Recommendation[] {
  const insights: Recommendation[] = [];

  const tight = context.budgets
    .filter((b) => b.percentage >= 60 && b.percentage < 80)
    .sort((a, b) => b.percentage - a.percentage)[0];
  if (tight) {
    insights.push({
      id: "budget_watch",
      kind: "insight",
      route: "/(tabs)/budgets",
      vars: { categoryName: tight.categoryName, percentage: Math.round(tight.percentage) },
    });
  }

  const urgent = context.goals.find(
    (g) => g.daysLeft != null && g.daysLeft > 3 && g.daysLeft <= 14 && g.percentage < 80
  );
  if (urgent) {
    insights.push({
      id: "goal_deadline",
      kind: "insight",
      route: "/(tabs)/goals",
      vars: { goalTitle: urgent.title, percentage: Math.floor(urgent.percentage) },
    });
  }

  const closest = context.goals
    .filter((g) => g.percentage >= 50 && g.percentage < 100)
    .sort((a, b) => b.percentage - a.percentage)[0];
  if (closest) {
    insights.push({
      id: "goal_close",
      kind: "insight",
      route: "/(tabs)/goals",
      vars: { goalTitle: closest.title, percentage: Math.floor(closest.percentage) },
    });
  }

  if (context.topCategory && context.topCategory.share >= 30) {
    insights.push({
      id: "top_category",
      kind: "insight",
      route: "/stats",
      vars: {
        categoryName: context.topCategory.name,
        percentage: Math.round(context.topCategory.share),
      },
    });
  }

  if (context.daysSinceLastTransaction != null && context.daysSinceLastTransaction >= 3) {
    insights.push({ id: "record_expenses", kind: "insight", route: "/transaction-create" });
  }
  if (context.daysSinceLastTransaction != null && context.budgets.length === 0) {
    insights.push({ id: "first_budget", kind: "insight", route: "/budget-create" });
  }
  if (context.daysSinceLastTransaction != null && context.goals.length === 0) {
    insights.push({ id: "first_goal", kind: "insight", route: "/saving-goal-create" });
  }
  return insights;
}

export interface PlannedRecommendation extends Recommendation {
  date: Date;
  /** Local day "YYYY-MM-DD", stable part of the notification identifier. */
  day: string;
  titleIndex: number;
}

export interface RecommendationPlanInput {
  now: Date;
  seed: string;
  context: RecommendationContext;
  quietHours: QuietHoursConfig;
  /** Ids already shown, most recent last. */
  history: string[];
  horizonDays?: number;
}

/** Insights describe today's numbers: do not plan them further than this. */
const INSIGHT_MAX_DAYS_AHEAD = 3;
/** Sent between 10:00 and 18:59, never at a fixed hour. */
const FIRST_HOUR = 10;
const HOUR_SPAN = 9;

export function localDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

/**
 * About three recommendations a week over the horizon. A message is not
 * repeated until every other one has been shown.
 */
export function planRecommendations(input: RecommendationPlanInput): PlannedRecommendation[] {
  const { now, seed, context, quietHours, history, horizonDays = 14 } = input;
  const planned: PlannedRecommendation[] = [];
  const used = new Set<string>();
  const insights = shuffle(
    buildInsights(context),
    createSeededRandom(`${seed}:insights:${localDayKey(now)}`)
  ).filter((i) => !history.slice(-4).includes(i.id));

  // Least recently shown first; the never-shown ones are in random order.
  const lastShown = (id: string) => history.lastIndexOf(id);
  const tips = shuffle(TIP_IDS, createSeededRandom(`${seed}:tips:${history.length}`)).sort(
    (a, b) => lastShown(a) - lastShown(b)
  );

  for (let offset = 0; offset < horizonDays; offset++) {
    const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const day = localDayKey(dayStart);
    const random = createSeededRandom(`${seed}:${day}`);
    // Every other day at most, skipping some of them: 2 to 4 a week.
    const dayNumber = Math.floor(
      Date.UTC(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate()) / 86_400_000
    );
    if (dayNumber % 2 !== 0 || random() < 0.15) continue;

    const date = new Date(dayStart);
    date.setHours(FIRST_HOUR + Math.floor(random() * HOUR_SPAN), Math.floor(random() * 60));
    if (date.getTime() <= now.getTime() || isQuietHour(date, quietHours)) continue;

    const insight = offset <= INSIGHT_MAX_DAYS_AHEAD ? insights.shift() : undefined;
    const tipId = insight ? undefined : tips.find((id) => !used.has(id));
    const picked: Recommendation | undefined =
      insight ?? (tipId ? { id: tipId, kind: "tip", route: TIP_ROUTES[tipId] } : undefined);
    if (!picked) continue;

    used.add(picked.id);
    planned.push({ ...picked, date, day, titleIndex: Math.floor(random() * TIP_TITLE_COUNT) + 1 });
  }
  return planned;
}

export function recommendationContent(
  t: (key: string, options?: Record<string, unknown>) => string,
  item: Pick<PlannedRecommendation, "id" | "kind" | "vars" | "titleIndex">
): { title: string; body: string } {
  if (item.kind === "insight") {
    return {
      title: t(`notifications.insights.${item.id}.title`, item.vars),
      body: t(`notifications.insights.${item.id}.body`, item.vars),
    };
  }
  return {
    title: t(`notifications.tips.title_${item.titleIndex}`),
    body: t(`notifications.tips.${item.id}`),
  };
}
