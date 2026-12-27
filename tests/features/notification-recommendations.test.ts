import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  buildInsights,
  planRecommendations,
  recommendationContent,
  TIP_IDS,
  TIP_TITLE_COUNT,
  type RecommendationContext,
} from "../../src/features/notifications/notification-recommendations.ts";
import {
  contentIdentifier,
  planBudgetAlerts,
  planWeeklyReminder,
  VARIANT_COUNTS,
} from "../../src/features/notifications/notification-plan.ts";
import {
  defaultNotificationPolicyState,
  isQuietHour,
  recordImmediateSend,
  resolveImmediateSendTime,
} from "../../src/features/notifications/notification-policy.ts";
import {
  onNotificationTarget,
  openNotificationTarget,
} from "../../src/features/notifications/notification-navigation.ts";

const LOCALES = ["fr", "en", "ar", "ha", "zrm"];
const empty: RecommendationContext = {
  budgets: [],
  goals: [],
  topCategory: null,
  daysSinceLastTransaction: null,
};
const rich: RecommendationContext = {
  budgets: [{ categoryName: "Food", percentage: 72 }],
  goals: [{ title: "Trip", percentage: 90, daysLeft: 10 }],
  topCategory: { name: "Food", share: 45 },
  daysSinceLastTransaction: 5,
};
const quietHours = { enabled: true, start: "22:00", end: "07:00" };
const now = new Date(2026, 4, 4, 9, 0);
const plan = (overrides = {}) =>
  planRecommendations({ now, seed: "u1", context: empty, quietHours, history: [], ...overrides });

test("the plan is stable for a user and differs between users", () => {
  assert.deepEqual(plan(), plan());
  assert.notDeepEqual(
    plan().map((p) => p.id),
    plan({ seed: "u2" }).map((p) => p.id)
  );
});

test("recommendations stay rare, in the future and outside quiet hours", () => {
  for (let i = 0; i < 60; i++) {
    const planned = plan({ seed: `user-${i}` });
    assert.ok(planned.length >= 2 && planned.length <= 7, `${planned.length} planned`);
    assert.equal(new Set(planned.map((p) => p.day)).size, planned.length);
    assert.equal(new Set(planned.map((p) => p.id)).size, planned.length);
    for (const item of planned) {
      assert.ok(item.date > now);
      assert.equal(isQuietHour(item.date, quietHours), false);
    }
  }
});

test("tips already shown come back only after all the others", () => {
  const history = TIP_IDS.slice(0, TIP_IDS.length - 3);
  const planned = plan({ history }).map((p) => p.id);
  const fresh = TIP_IDS.slice(-3);
  assert.deepEqual([...planned.slice(0, 3)].sort(), [...fresh].sort());
});

test("insights only state what the data supports", () => {
  assert.deepEqual(buildInsights(empty), []);
  const ids = buildInsights(rich).map((i) => i.id);
  assert.deepEqual(ids.sort(), ["budget_watch", "goal_close", "record_expenses", "top_category"]);
});

test("every recommendation and variant has a text in every language", () => {
  const insightIds = [
    ...buildInsights({ ...rich, goals: [{ title: "Trip", percentage: 60, daysLeft: 8 }] }),
    ...buildInsights({ ...empty, daysSinceLastTransaction: 1 }),
  ];
  for (const locale of LOCALES) {
    const json = JSON.parse(fs.readFileSync(`src/locales/${locale}/translation.json`, "utf8"));
    const t = (key: string) => {
      const value = key.split(".").reduce((node: any, part) => node?.[part], json);
      assert.equal(typeof value, "string", `${locale}: ${key}`);
      return value as string;
    };
    for (const id of TIP_IDS) {
      for (let titleIndex = 1; titleIndex <= TIP_TITLE_COUNT; titleIndex++) {
        recommendationContent(t, { id, kind: "tip", titleIndex });
      }
    }
    for (const insight of insightIds) recommendationContent(t, { ...insight, titleIndex: 1 });
    for (const [group, count] of Object.entries(VARIANT_COUNTS)) {
      for (let i = 1; i <= count; i++) t(`notifications.variants.${group}.variant_${i}.body`);
    }
  }
});

test("weekly reminders vary by day and follow the language", () => {
  const build = (lang: string) =>
    planWeeklyReminder({
      baseIdentifier: "ajiya:daily:u1:08:00",
      weekdays: [0, 1, 2, 3, 4, 5, 6],
      variantCount: 5,
      soundKey: "default",
      content: (variant) => ({ title: `${lang}${variant}`, body: "b" }),
    });
  const fr = build("fr");
  assert.equal(new Set(fr.map((n) => n.title)).size, 5);
  assert.equal(new Set(fr.map((n) => n.identifier)).size, 7);
  const en = new Set(build("en").map((n) => n.identifier));
  assert.ok(fr.every((n) => !en.has(n.identifier)));
  assert.equal(contentIdentifier("x", "a", "b"), contentIdentifier("x", "a", "b"));
  assert.notEqual(contentIdentifier("x", "ab", "c"), contentIdentifier("x", "a", "bc"));
});

test("an exceeded budget announces the overrun, not the usage", () => {
  const [alert] = planBudgetAlerts(
    [{ id: "b1", spent: 120, limit: 100, periodStart: "2026-01-01" }],
    new Set()
  );
  assert.equal(alert.percentage, 20);
});

test("alerts raised while using the app are postponed, not dropped", () => {
  const state = defaultNotificationPolicyState();
  const active = new Date(2026, 4, 4, 15, 0);
  const input = {
    category: "budget_alerts" as const,
    now: active,
    lastAppActiveAt: active.getTime(),
  };
  const first = resolveImmediateSendTime(state, input)!;
  assert.equal(first.getTime() - active.getTime(), 15 * 60_000);

  const second = resolveImmediateSendTime(recordImmediateSend(state, first), input)!;
  assert.equal(second.getTime() - first.getTime(), 60 * 60_000);

  const night = new Date(2026, 4, 4, 23, 30);
  const morning = resolveImmediateSendTime(state, { category: "goal_alerts", now: night })!;
  assert.deepEqual([morning.getDate(), morning.getHours()], [5, 7]);

  state.policy.categories.budget_alerts = false;
  assert.equal(resolveImmediateSendTime(state, input), null);
});

test("a tap received before navigation is ready is delivered once", () => {
  const received: string[] = [];
  openNotificationTarget({ route: "/stats" });
  const unsubscribe = onNotificationTarget(({ route }) => received.push(route));
  openNotificationTarget({ route: "/accounts" });
  unsubscribe();
  onNotificationTarget(({ route }) => received.push(route))();
  assert.deepEqual(received, ["/stats", "/accounts"]);
});
