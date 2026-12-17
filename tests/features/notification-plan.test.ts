import test from "node:test";
import assert from "node:assert/strict";
import {
  budgetAlertContent,
  budgetAlertIdentifier,
  budgetAlertLevel,
  dailyReminderContent,
  dailyReminderIdentifier,
  DEFAULT_REMINDER_TIME,
  goalAchievedContent,
  goalAchievedIdentifier,
  parseReminderTime,
  planBudgetAlerts,
  planReconciliation,
  savingsDailyContent,
  savingsReminderIdentifier,
} from "../../src/features/notifications/notification-plan.ts";

test("parseReminderTime parses valid times and normalizes", () => {
  assert.deepEqual(parseReminderTime("08:00"), { hour: 8, minute: 0, normalized: "08:00" });
  assert.deepEqual(parseReminderTime("8:05"), { hour: 8, minute: 5, normalized: "08:05" });
  assert.deepEqual(parseReminderTime(" 23:59 "), { hour: 23, minute: 59, normalized: "23:59" });
});

test("parseReminderTime falls back to 08:00 on invalid input", () => {
  for (const bad of [null, undefined, "", "abc", "24:00", "12:60", "8", "08:00:00"]) {
    const parsed = parseReminderTime(bad as any);
    assert.equal(parsed.normalized, DEFAULT_REMINDER_TIME, `input=${bad}`);
    assert.equal(parsed.hour, 8);
    assert.equal(parsed.minute, 0);
  }
});

test("daily reminder identifier is stable and scope-aware", () => {
  assert.equal(dailyReminderIdentifier("u1", "08:00"), "ajiya:daily:u1:08:00");
  assert.equal(dailyReminderIdentifier("u1", "8:00"), "ajiya:daily:u1:08:00");
  assert.equal(dailyReminderIdentifier(null, "20:30"), "ajiya:daily:local:20:30");
  assert.notEqual(dailyReminderIdentifier("u1", "08:00"), dailyReminderIdentifier("u2", "08:00"));
  assert.notEqual(dailyReminderIdentifier("u1", "08:00"), dailyReminderIdentifier("u1", "09:00"));
});

test("savings reminder identifier is single per user", () => {
  assert.equal(savingsReminderIdentifier("u1"), "ajiya:savings-daily:u1");
  assert.equal(savingsReminderIdentifier(null), "ajiya:savings-daily:local");
});

test("budgetAlertLevel thresholds", () => {
  assert.equal(budgetAlertLevel(0, 100), null);
  assert.equal(budgetAlertLevel(79.99, 100), null);
  assert.equal(budgetAlertLevel(80, 100), "warning");
  assert.equal(budgetAlertLevel(99.99, 100), "warning");
  assert.equal(budgetAlertLevel(100, 100), "warning");
  assert.equal(budgetAlertLevel(100.01, 100), "exceeded");
  assert.equal(budgetAlertLevel(50, 0), null);
  assert.equal(budgetAlertLevel(50, -10), null);
  assert.equal(budgetAlertLevel(Number.NaN, 100), null);
});

test("budget alert identifier is stable per budget+level+period", () => {
  const a = budgetAlertIdentifier("b1", "warning", new Date("2026-01-01T10:00:00Z"));
  const b = budgetAlertIdentifier("b1", "warning", new Date("2026-01-01T22:00:00Z"));
  const c = budgetAlertIdentifier("b1", "exceeded", new Date("2026-01-01T10:00:00Z"));
  const d = budgetAlertIdentifier("b1", "warning", new Date("2026-02-01T10:00:00Z"));
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
});

test("goal achieved identifier is stable per goal+target", () => {
  assert.equal(goalAchievedIdentifier("g1", 1000), "ajiya:goal-done:g1:100000");
  assert.equal(goalAchievedIdentifier("g1", 1000.004), "ajiya:goal-done:g1:100000");
  assert.notEqual(goalAchievedIdentifier("g1", 1000), goalAchievedIdentifier("g1", 2000));
});

test("planReconciliation schedules missing and cancels only stale managed ids", () => {
  const existing = [
    "ajiya:daily:u1:07:00",
    "ajiya:daily:u1:08:00",
    "foreign-id",
    "ajiya:savings-daily:u1",
  ];
  const desired = ["ajiya:daily:u1:08:00"];
  const plan = planReconciliation(existing, desired, "ajiya:daily:");
  assert.deepEqual(plan.toSchedule, []);
  assert.deepEqual(plan.toCancel, ["ajiya:daily:u1:07:00"]);
});

test("planReconciliation schedules when nothing exists (fresh install / restart)", () => {
  const plan = planReconciliation([], ["ajiya:daily:u1:08:00"], "ajiya:daily:");
  assert.deepEqual(plan.toSchedule, ["ajiya:daily:u1:08:00"]);
  assert.deepEqual(plan.toCancel, []);
});

test("planReconciliation with disabled reminder cancels managed ids only", () => {
  const plan = planReconciliation(
    ["ajiya:daily:u1:08:00", "someone-elses-notification"],
    [],
    "ajiya:daily:"
  );
  assert.deepEqual(plan.toSchedule, []);
  assert.deepEqual(plan.toCancel, ["ajiya:daily:u1:08:00"]);
});

test("planBudgetAlerts emits once per budget+level+period (re-render dedupe)", () => {
  const budgets = [
    { id: "b1", spent: 90, limit: 100, periodStart: "2026-01-01" },
    { id: "b2", spent: 150, limit: 100, periodStart: "2026-01-01" },
    { id: "b3", spent: 10, limit: 100, periodStart: "2026-01-01" },
  ];

  const first = planBudgetAlerts(budgets, new Set());
  assert.equal(first.length, 2);
  assert.deepEqual(first.map((a) => a.level).sort(), ["exceeded", "warning"]);

  // Simulate persisted fired keys after the first emission: re-render emits nothing.
  const fired = new Set(first.map((a) => a.identifier));
  assert.deepEqual(planBudgetAlerts(budgets, fired), []);

  // Escalation warning -> exceeded is a new identifier and emits again.
  const escalated = [{ ...budgets[0], spent: 120 }];
  const second = planBudgetAlerts(escalated, fired);
  assert.equal(second.length, 1);
  assert.equal(second[0].level, "exceeded");
});

test("planBudgetAlerts computes percentage", () => {
  const [alert] = planBudgetAlerts(
    [{ id: "b1", spent: 170, limit: 200, periodStart: "2026-01-01" }],
    new Set()
  );
  assert.equal(alert.percentage, 85);
  assert.equal(alert.level, "warning");
});

const fakeT = (key: string, options?: Record<string, unknown>) => {
  if (!options) return `T:${key}`;
  const vars = Object.entries(options)
    .map(([k, v]) => `${k}=${v}`)
    .join(",");
  return `T:${key}(${vars})`;
};

test("content builders use localized keys with interpolation variables", () => {
  assert.equal(dailyReminderContent(fakeT).title, "T:notifications.daily_reminder.title");
  assert.equal(savingsDailyContent(fakeT).body, "T:notifications.savings_daily.body");

  const exceeded = budgetAlertContent(fakeT, {
    level: "exceeded",
    categoryName: "Food",
    percentage: 120,
  });
  assert.match(exceeded.body, /budget_alert\.body/);
  assert.match(exceeded.body, /categoryName=Food/);
  assert.match(exceeded.body, /percentage=120/);

  const warning = budgetAlertContent(fakeT, {
    level: "warning",
    categoryName: "Food",
    percentage: 85,
  });
  assert.match(warning.body, /budget_warning\.body/);

  const goal = goalAchievedContent(fakeT, { goalTitle: "Car", amountLabel: "1 000 XOF" });
  assert.match(goal.body, /goal_achieved\.body/);
  assert.match(goal.body, /goalTitle=Car/);
});
