import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_NOTIFICATION_POLICY,
  adjustScheduledTimeForQuietHours,
  defaultNotificationPolicyState,
  evaluateImmediatePolicy,
  isQuietHour,
  normalizePolicyState,
  recordImmediateSend,
  selectNotificationVariant,
  updateCategoryPref,
  updatePolicyNumbers,
  updateQuietHours,
} from "../../src/features/notifications/notification-policy.ts";

function at(hour: number, minute = 0, day = 10): Date {
  return new Date(2026, 0, day, hour, minute, 0, 0);
}

test("quiet hours support daytime and overnight ranges", () => {
  const overnight = { enabled: true, start: "22:00", end: "07:00" };
  assert.equal(isQuietHour(at(23), overnight), true);
  assert.equal(isQuietHour(at(3), overnight), true);
  assert.equal(isQuietHour(at(7), overnight), false);
  assert.equal(isQuietHour(at(12), overnight), false);
  assert.equal(isQuietHour(at(12), { enabled: false, start: "22:00", end: "07:00" }), false);
  const daytime = { enabled: true, start: "13:00", end: "15:00" };
  assert.equal(isQuietHour(at(14), daytime), true);
  assert.equal(isQuietHour(at(15), daytime), false);
});

test("scheduled reminder outside quiet hours is preserved, inside is moved to end", () => {
  const quiet = { enabled: true, start: "22:00", end: "07:00" };
  assert.deepEqual(adjustScheduledTimeForQuietHours("08:00", quiet), {
    time: "08:00",
    adjusted: false,
  });
  assert.deepEqual(adjustScheduledTimeForQuietHours("23:30", quiet), {
    time: "07:00",
    adjusted: true,
  });
  assert.deepEqual(adjustScheduledTimeForQuietHours("06:15", quiet), {
    time: "07:00",
    adjusted: true,
  });
});

test("immediate policy enforces category, quiet hours, recent activity and caps", () => {
  const state = defaultNotificationPolicyState();
  assert.equal(evaluateImmediatePolicy(state, { category: "sync", now: at(10) }).allowed, false);
  assert.equal(
    evaluateImmediatePolicy(state, { category: "goal_alerts", now: at(23) }).reason,
    "quiet_hours"
  );
  assert.equal(
    evaluateImmediatePolicy(state, {
      category: "goal_alerts",
      now: at(10),
      lastAppActiveAt: at(9, 55).getTime(),
    }).reason,
    "recent_activity"
  );
  assert.equal(
    evaluateImmediatePolicy(state, { category: "goal_alerts", now: at(10) }).allowed,
    true
  );

  let capped = defaultNotificationPolicyState();
  capped.policy = updatePolicyNumbers(capped.policy, {
    maxPerDay: 1,
    minIntervalMinutes: 5,
    recentActivityMinutes: 0,
  });
  capped = recordImmediateSend(capped, at(8));
  assert.equal(
    evaluateImmediatePolicy(capped, { category: "budget_alerts", now: at(9) }).reason,
    "daily_cap"
  );
  assert.equal(
    evaluateImmediatePolicy(capped, { category: "budget_alerts", now: at(8, 1) }).reason,
    "min_interval"
  );
  assert.equal(
    evaluateImmediatePolicy(capped, { category: "budget_alerts", now: at(10), bypassCaps: true })
      .allowed,
    true
  );
  assert.equal(
    evaluateImmediatePolicy(capped, { category: "budget_alerts", now: at(9, 30, 11) }).allowed,
    true
  );
});

test("weekly cap is enforced independently of daily cap", () => {
  let state = defaultNotificationPolicyState();
  state.policy = updatePolicyNumbers(state.policy, {
    maxPerDay: 5,
    maxPerWeek: 2,
    minIntervalMinutes: 5,
    recentActivityMinutes: 0,
  });
  state = recordImmediateSend(state, at(9, 0, 5)); // Mon
  state = recordImmediateSend(state, at(9, 0, 7)); // Wed
  const decision = evaluateImmediatePolicy(state, { category: "budget_alerts", now: at(9, 0, 9) });
  assert.equal(decision.reason, "weekly_cap");
});

test("policy updates normalize and clamp malformed values", () => {
  const normalized = normalizePolicyState({
    policy: {
      maxPerDay: 999,
      maxPerWeek: -2,
      minIntervalMinutes: 1,
      recentActivityMinutes: 500,
      quietHours: { enabled: true, start: "25:99", end: "7:5" },
      categories: { tips: true },
    },
    recentSends: [1, "x", 2, Number.NaN],
  });
  assert.equal(normalized.policy.maxPerDay, 12);
  assert.equal(normalized.policy.maxPerWeek, 1);
  assert.equal(normalized.policy.minIntervalMinutes, 5);
  assert.equal(normalized.policy.recentActivityMinutes, 240);
  assert.equal(normalized.policy.quietHours.start, "08:00");
  assert.equal(normalized.policy.quietHours.end, "07:05");
  assert.equal(normalized.policy.categories.tips, true);
  assert.deepEqual(normalized.recentSends, [1, 2]);
});

test("category and quiet-hour updates are immutable", () => {
  const base = { ...DEFAULT_NOTIFICATION_POLICY };
  const next = updateCategoryPref(base, "tips", false);
  assert.equal(next.categories.tips, false);
  assert.equal(base.categories.tips, true);
  const quiet = updateQuietHours(base, { enabled: false });
  assert.equal(quiet.quietHours.enabled, false);
  assert.equal(base.quietHours.enabled, true);
});

test("variant selector is deterministic and bounded", () => {
  const values = new Set<number>();
  for (let i = 0; i < 40; i += 1) {
    const variant = selectNotificationVariant(`ajiya:daily:u1:2026-01-${i}`, 3);
    assert.ok(variant >= 0 && variant < 3);
    values.add(variant);
  }
  assert.ok(values.size >= 2);
  assert.equal(selectNotificationVariant("same", 3), selectNotificationVariant("same", 3));
  assert.equal(selectNotificationVariant("same", 1), 0);
});
