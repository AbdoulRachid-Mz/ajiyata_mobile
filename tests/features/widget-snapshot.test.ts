import test from "node:test";
import assert from "node:assert/strict";
import {
  WIDGET_SNAPSHOT_MAX_BYTES,
  WIDGET_SNAPSHOT_SCHEMA_VERSION,
  buildWidgetSnapshot,
  serializeWidgetSnapshot,
  widgetSnapshotByteLength,
} from "@/features/widgets/widget-snapshot";
import { normalizeWidgetAmountsVisible } from "@/features/widgets/widget-settings";

const accounts = [
  { id: "acc-2", name: "Business", currency: "XOF", balance: 900000, isActive: false },
  { id: "acc-1", name: "Personal", currency: "XOF", balance: 125000, isActive: true },
  { id: "acc-3", name: "Savings", currency: "EUR", balance: 300, isActive: true },
];

const budgets = [
  {
    id: "b-1",
    accountId: "acc-1",
    categoryName: "Food",
    spent: 45000,
    limit: 60000,
    status: "active",
  },
  {
    id: "b-2",
    accountId: "acc-1",
    categoryName: "Transport",
    spent: 30000,
    limit: 20000,
    status: "exceeded",
  },
  {
    id: "b-3",
    accountId: "acc-1",
    categoryName: "Old",
    spent: 100,
    limit: 100,
    status: "completed",
  },
];

const goals = [
  {
    id: "g-1",
    accountId: "acc-1",
    title: "Trip",
    currentAmount: 80000,
    targetAmount: 200000,
    status: "active",
  },
  {
    id: "g-2",
    accountId: "acc-1",
    title: "Laptop",
    currentAmount: 150000,
    targetAmount: 200000,
    status: "active",
  },
];

test("amounts are hidden by default and monetary fields are null", () => {
  const snapshot = buildWidgetSnapshot({
    accounts,
    selectedAccountId: "acc-2",
    budgets,
    savingGoals: goals,
    generatedAt: "2026-12-19T10:30:00.000Z",
  });

  assert.equal(snapshot.schemaVersion, WIDGET_SNAPSHOT_SCHEMA_VERSION);
  assert.equal(snapshot.amountsVisible, false);
  assert.equal(snapshot.selectedAccount?.id, "acc-1", "inactive selection falls back to active");
  assert.equal(snapshot.selectedAccount?.balance, null);
  assert.equal(snapshot.totalWealth, null);
  assert.equal(snapshot.mainBudget?.spent, null);
  assert.equal(snapshot.mainBudget?.limit, null);
  assert.equal(snapshot.selectedGoal?.currentAmount, null);
  assert.equal(snapshot.selectedGoal?.targetAmount, null);

  const json = serializeWidgetSnapshot(snapshot);
  assert.equal(/"balance":\d/.test(json), false, "no visible balance when hidden");
  assert.equal(/"spent":\d/.test(json), false, "no visible spent when hidden");
  assert.equal(/"limit":\d/.test(json), false, "no visible limit when hidden");
  assert.equal(/"totalWealth":\d/.test(json), false, "no visible total when hidden");
});

test("visible opt-in includes amounts and picks the most consumed active budget", () => {
  const snapshot = buildWidgetSnapshot({
    accounts,
    selectedAccountId: "acc-1",
    budgets,
    savingGoals: goals,
    amountsVisible: true,
    locale: "fr",
    generatedAt: "2026-12-19T10:30:00.000Z",
  });

  assert.equal(snapshot.selectedAccount?.balance, 125000);
  // Mixed currencies (XOF/XOF/EUR) cannot produce a cross-currency total.
  assert.equal(snapshot.totalWealth, null);
  // Transport exceeded its limit (30000/20000 = 1.5) and outranks Food (0.75).
  assert.equal(snapshot.mainBudget?.id, "b-2");
  assert.equal(snapshot.mainBudget?.title, "Transport");
  assert.equal(snapshot.mainBudget?.spent, 30000);
  assert.equal(snapshot.mainBudget?.limit, 20000);
  assert.equal(snapshot.mainBudget?.currency, "XOF");
  // Laptop is closer to completion than Trip.
  assert.equal(snapshot.selectedGoal?.id, "g-2");
  assert.equal(snapshot.selectedGoal?.currentAmount, 150000);
  assert.equal(snapshot.selectedGoal?.targetAmount, 200000);
});

test("falls back cleanly when accounts, budgets or goals are missing", () => {
  const noAccounts = buildWidgetSnapshot({ accounts: [] });
  assert.equal(noAccounts.selectedAccount, null);
  assert.equal(noAccounts.totalWealth, null);
  assert.equal(noAccounts.mainBudget, null);
  assert.equal(noAccounts.selectedGoal, null);

  const noBudget = buildWidgetSnapshot({
    accounts,
    selectedAccountId: "acc-1",
    budgets: [],
    savingGoals: [],
    amountsVisible: true,
  });
  assert.equal(noBudget.selectedAccount?.id, "acc-1");
  assert.equal(noBudget.mainBudget, null);
  assert.equal(noBudget.selectedGoal, null);
});

test("propagates locale, RTL and generatedAt without leaking identifiers", () => {
  const snapshot = buildWidgetSnapshot({
    accounts,
    selectedAccountId: "acc-1",
    amountsVisible: true,
    locale: "AR",
    isRTL: true,
    generatedAt: new Date("2026-12-19T12:00:00.000Z"),
  });
  assert.equal(snapshot.locale, "ar");
  assert.equal(snapshot.isRTL, true);
  assert.equal(snapshot.generatedAt, "2026-12-19T12:00:00.000Z");

  const json = serializeWidgetSnapshot(snapshot);
  assert.equal(/userId|firebaseUid|email|token|transaction/i.test(json), false);
});

test("snapshot stays compact under the 4 KB budget with long labels", () => {
  const long = "x".repeat(300);
  const snapshot = buildWidgetSnapshot({
    accounts: accounts.map((a) => ({ ...a, id: long, name: long })),
    budgets: budgets.map((b) => ({
      ...b,
      id: long,
      accountId: long,
      title: long,
      categoryName: long,
    })),
    savingGoals: goals.map((g) => ({ ...g, id: long, accountId: long, title: long })),
    amountsVisible: true,
  });
  assert.equal(serializeWidgetSnapshot(snapshot).includes(long), false, "labels are bounded");
  assert.ok(widgetSnapshotByteLength(snapshot) < WIDGET_SNAPSHOT_MAX_BYTES);
});

test("widget amount setting is opt-in only for explicit truthy values", () => {
  assert.equal(normalizeWidgetAmountsVisible(undefined), false);
  assert.equal(normalizeWidgetAmountsVisible(null), false);
  assert.equal(normalizeWidgetAmountsVisible(false), false);
  assert.equal(normalizeWidgetAmountsVisible(0), false);
  assert.equal(normalizeWidgetAmountsVisible("false"), false);
  assert.equal(normalizeWidgetAmountsVisible("nope"), false);
  assert.equal(normalizeWidgetAmountsVisible(true), true);
  assert.equal(normalizeWidgetAmountsVisible(1), true);
  assert.equal(normalizeWidgetAmountsVisible("true"), true);
});

test("totalWealth sums balances only when all accounts share one currency", () => {
  const singleCurrency = buildWidgetSnapshot({
    accounts: [
      { id: "a1", name: "A", currency: "XOF", balance: 900000, isActive: true },
      { id: "a2", name: "B", currency: "XOF", balance: 125000, isActive: true },
      { id: "a3", name: "C", currency: "xof", balance: 0, isActive: true },
    ],
    amountsVisible: true,
  });
  assert.equal(singleCurrency.totalWealth, 1025000);

  const negativeOnly = buildWidgetSnapshot({
    accounts: [{ id: "a1", name: "A", currency: "XOF", balance: -5, isActive: true }],
    amountsVisible: true,
  });
  assert.equal(negativeOnly.totalWealth, -5);
});

test("totalWealth is null when any account currency is missing or when currencies differ", () => {
  const missing = buildWidgetSnapshot({
    accounts: [{ id: "a1", name: "A", currency: "", balance: 5 }],
    amountsVisible: true,
  });
  assert.equal(missing.totalWealth, null);

  const mixed = buildWidgetSnapshot({
    accounts: [
      { id: "a1", name: "A", currency: "XOF", balance: 5 },
      { id: "a2", name: "B", currency: "EUR", balance: 5 },
    ],
    amountsVisible: true,
  });
  assert.equal(mixed.totalWealth, null);

  const noAccounts = buildWidgetSnapshot({ accounts: [], amountsVisible: true });
  assert.equal(noAccounts.totalWealth, null);
});

test("totalWealth is null when amounts are hidden, even for a single currency", () => {
  const hidden = buildWidgetSnapshot({
    accounts: [{ id: "a1", name: "A", currency: "EUR", balance: 10 }],
  });
  assert.equal(hidden.totalWealth, null);
  assert.equal(hidden.selectedAccount?.balance, null);
});

test("totalWealth respects currency precision when summing", () => {
  const fractional = buildWidgetSnapshot({
    accounts: [
      { id: "a1", name: "A", currency: "EUR", balance: 10.555 },
      { id: "a2", name: "B", currency: "EUR", balance: -2.5 },
    ],
    amountsVisible: true,
  });
  // Each value is rounded to EUR precision (2dp) before summing.
  assert.equal(fractional.totalWealth, 8.06);
});

test("finished and future budgets are never shown", () => {
  const generatedAt = "2026-05-15T12:00:00.000Z";
  const budget = (id: string, startDate: string, endDate: string, spent: number) => ({
    id,
    accountId: "acc-1",
    categoryName: id,
    spent,
    limit: 100,
    status: "active",
    startDate,
    endDate,
  });
  const build = (list: ReturnType<typeof budget>[]) =>
    buildWidgetSnapshot({ accounts, selectedAccountId: "acc-1", budgets: list, generatedAt })
      .mainBudget?.id;
  const past = budget("past", "2026-04-01", "2026-04-30", 99);
  const next = budget("next", "2026-06-01", "2026-06-30", 98);
  assert.equal(build([past, next, budget("now", "2026-05-01", "2026-05-31", 10)]), "now");
  assert.equal(build([past, next]), undefined);
});
