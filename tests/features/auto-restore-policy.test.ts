import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays,
  addMonths,
  applyAutoRestoreFailure,
  applyAutoRestoreSkipped,
  applyAutoRestoreSuccess,
  computeNextDueAt,
  DEFAULT_AUTO_RESTORE_CONFIG,
  disableAutoRestore,
  enableAutoRestore,
  evaluateAutoRestoreDue,
  normalizeAutoRestoreConfig,
  setAutoRestoreFrequency,
} from "@/features/restore-points/auto-restore-policy";

test("normalizeAutoRestoreConfig defaults to disabled weekly config", () => {
  const config = normalizeAutoRestoreConfig(null);
  assert.deepEqual(config, DEFAULT_AUTO_RESTORE_CONFIG);
  assert.equal(config.enabled, false);
  assert.equal(config.frequency, "weekly");
});

test("computeNextDueAt handles 2 days, weekly and monthly schedules", () => {
  const base = "2026-05-10T09:30:00.000Z";
  assert.equal(computeNextDueAt(base, "every_2_days"), "2026-05-12T09:30:00.000Z");
  assert.equal(computeNextDueAt(base, "weekly"), "2026-05-17T09:30:00.000Z");

  const monthBase = new Date(2026, 0, 31, 8, 0, 0, 0); // local
  const next = computeNextDueAt(monthBase, "monthly");
  assert.ok(next);
  const d = new Date(next!);
  assert.equal(d.getMonth(), 1); // February
  assert.equal(d.getDate(), 28); // clamped
});

test("addDays/addMonths keep local time components", () => {
  const base = new Date(2026, 0, 1, 12, 34, 56, 0);
  const twoDays = addDays(base, 2);
  assert.equal(twoDays.getDate(), 3);
  assert.equal(twoDays.getHours(), 12);
  const month = addMonths(new Date(2026, 0, 15, 7, 0, 0, 0), 1);
  assert.equal(month.getMonth(), 1);
  assert.equal(month.getDate(), 15);
});

test("enableAutoRestore schedules an immediate due run when never backed up", () => {
  const enabled = enableAutoRestore(DEFAULT_AUTO_RESTORE_CONFIG, "2026-05-10T10:00:00.000Z");
  assert.equal(enabled.enabled, true);
  assert.equal(enabled.nextDueAt, "2026-05-10T10:00:00.000Z");
});

test("setAutoRestoreFrequency recomputes next due from last success", () => {
  const config = {
    ...DEFAULT_AUTO_RESTORE_CONFIG,
    enabled: true,
    frequency: "weekly" as const,
    lastSuccessAt: "2026-05-01T08:00:00.000Z",
    nextDueAt: "2026-05-08T08:00:00.000Z",
  };
  const next = setAutoRestoreFrequency(config, "every_2_days", "2026-05-03T00:00:00.000Z");
  assert.equal(next.frequency, "every_2_days");
  assert.equal(next.nextDueAt, "2026-05-03T08:00:00.000Z");
});

test("evaluateAutoRestoreDue respects enabled state and restore-in-progress", () => {
  const disabled = evaluateAutoRestoreDue({
    config: { ...DEFAULT_AUTO_RESTORE_CONFIG, enabled: false },
    now: "2026-05-10T10:00:00.000Z",
  });
  assert.equal(disabled.shouldRun, false);
  assert.equal(disabled.reason, "disabled");

  const running = evaluateAutoRestoreDue({
    config: {
      ...DEFAULT_AUTO_RESTORE_CONFIG,
      enabled: true,
      nextDueAt: "2026-05-10T09:00:00.000Z",
    },
    now: "2026-05-10T10:00:00.000Z",
    restoreInProgress: true,
  });
  assert.equal(running.shouldRun, false);
  assert.equal(running.reason, "restore_in_progress");
});

test("evaluateAutoRestoreDue reports due, not due, and duplicate period", () => {
  const config = {
    ...DEFAULT_AUTO_RESTORE_CONFIG,
    enabled: true,
    frequency: "weekly" as const,
    nextDueAt: "2026-05-10T09:00:00.000Z",
  };
  const notDue = evaluateAutoRestoreDue({ config, now: "2026-05-09T09:00:00.000Z" });
  assert.equal(notDue.shouldRun, false);
  assert.equal(notDue.reason, "not_due");

  const due = evaluateAutoRestoreDue({ config, now: "2026-05-10T09:00:00.000Z" });
  assert.equal(due.shouldRun, true);
  assert.equal(due.reason, "due");
  assert.ok(due.periodKey);

  const dup = evaluateAutoRestoreDue({
    config,
    now: "2026-05-10T09:00:00.000Z",
    existingPeriodKeys: [due.periodKey!],
  });
  assert.equal(dup.shouldRun, false);
  assert.equal(dup.reason, "already_created_for_period");
});

test("success advances next due and records period key; failure does not advance schedule", () => {
  const enabled = {
    ...DEFAULT_AUTO_RESTORE_CONFIG,
    enabled: true,
    frequency: "every_2_days" as const,
    nextDueAt: "2026-05-10T09:00:00.000Z",
  };
  const success = applyAutoRestoreSuccess(enabled, {
    completedAt: "2026-05-10T10:00:00.000Z",
    periodKey: "every_2_days:2026-05-10",
  });
  assert.equal(success.lastStatus, "success");
  assert.equal(success.lastPeriodKey, "every_2_days:2026-05-10");
  assert.equal(success.nextDueAt, "2026-05-12T10:00:00.000Z");

  const failed = applyAutoRestoreFailure(enabled, {
    attemptedAt: "2026-05-10T10:05:00.000Z",
    error: "disk full",
  });
  assert.equal(failed.lastStatus, "failed");
  assert.equal(failed.nextDueAt, "2026-05-10T09:00:00.000Z");
  assert.equal(failed.lastError, "disk full");
});

test("skipped keeps config enabled and can carry nextDueAt forward", () => {
  const config = {
    ...DEFAULT_AUTO_RESTORE_CONFIG,
    enabled: true,
    frequency: "weekly" as const,
    nextDueAt: "2026-05-10T09:00:00.000Z",
  };
  const skipped = applyAutoRestoreSkipped(config, {
    at: "2026-05-10T10:00:00.000Z",
    reason: "already_created_for_period",
    nextDueAt: "2026-05-17T09:00:00.000Z",
  });
  assert.equal(skipped.enabled, true);
  assert.equal(skipped.lastStatus, "skipped");
  assert.equal(skipped.nextDueAt, "2026-05-17T09:00:00.000Z");
});

test("disableAutoRestore preserves schedule metadata", () => {
  const config = {
    ...DEFAULT_AUTO_RESTORE_CONFIG,
    enabled: true,
    nextDueAt: "2026-05-10T09:00:00.000Z",
    lastSuccessAt: "2026-05-01T09:00:00.000Z",
  };
  const disabled = disableAutoRestore(config);
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.nextDueAt, "2026-05-10T09:00:00.000Z");
  assert.equal(disabled.lastSuccessAt, "2026-05-01T09:00:00.000Z");
});
