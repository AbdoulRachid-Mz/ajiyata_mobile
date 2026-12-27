// Pure widget snapshot builder (shared by Android Glance / iOS WidgetKit).
//
// Privacy contract:
// - Amounts are hidden by default (`amountsVisible !== true`): every monetary
//   value is written as `null` so nothing sensitive transits through the
//   shared snapshot file.
// - No Firebase uid, email, token or transaction list is ever included.
// - The output is compact and bounded (< 4 KB).

import { sumMoney } from "@/lib/finance/money";

export const WIDGET_SNAPSHOT_SCHEMA_VERSION = 1 as const;
export const WIDGET_SNAPSHOT_MAX_BYTES = 4096;
const MAX_TEXT_LENGTH = 48;
const MAX_ID_LENGTH = 64;

export interface WidgetSnapshotAccountInput {
  id: string;
  name: string;
  currency: string;
  balance?: number | string | null;
  isActive?: boolean | number | null;
}

export interface WidgetSnapshotBudgetInput {
  id: string;
  accountId?: string | null;
  /** Budget category name (preferred) or a custom title. */
  title?: string | null;
  categoryName?: string | null;
  currency?: string | null;
  spent?: number | string | null;
  limit?: number | string | null;
  status?: string | null;
  startDate?: Date | string | number | null;
  endDate?: Date | string | number | null;
}

export interface WidgetSnapshotGoalInput {
  id: string;
  accountId?: string | null;
  title?: string | null;
  currentAmount?: number | string | null;
  targetAmount?: number | string | null;
  status?: string | null;
}

export interface WidgetSnapshotInput {
  accounts: WidgetSnapshotAccountInput[];
  selectedAccountId?: string | null;
  budgets?: WidgetSnapshotBudgetInput[];
  savingGoals?: WidgetSnapshotGoalInput[];
  amountsVisible?: boolean;
  locale?: string | null;
  isRTL?: boolean;
  generatedAt?: string | Date | null;
}

export interface WidgetSnapshotAccount {
  id: string;
  name: string;
  currency: string;
  balance: number | null;
}

export interface WidgetSnapshotBudget {
  id: string;
  title: string;
  currency: string;
  spent: number | null;
  limit: number | null;
}

export interface WidgetSnapshotGoal {
  id: string;
  title: string;
  currentAmount: number | null;
  targetAmount: number | null;
}

export interface WidgetSnapshot {
  schemaVersion: typeof WIDGET_SNAPSHOT_SCHEMA_VERSION;
  generatedAt: string;
  amountsVisible: boolean;
  locale: string;
  isRTL: boolean;
  selectedAccount: WidgetSnapshotAccount | null;
  totalWealth: number | null;
  mainBudget: WidgetSnapshotBudget | null;
  selectedGoal: WidgetSnapshotGoal | null;
}

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

function trimText(value: unknown, max = MAX_TEXT_LENGTH): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, max);
}

function trimId(value: unknown): string {
  return trimText(value, MAX_ID_LENGTH);
}

function isActiveFlag(value: boolean | number | null | undefined): boolean {
  // Missing flag is treated as active; SQLite booleans arrive as 0/1.
  return value === undefined || value === null || value === true || value === 1;
}

function isOpenBudgetStatus(status: string | null | undefined): boolean {
  return status === undefined || status === null || status === "active" || status === "exceeded";
}

/** The status is only refreshed when a budget is edited: the dates decide. */
function isCurrentBudget(budget: WidgetSnapshotBudgetInput, now: number): boolean {
  const start = budget.startDate == null ? NaN : new Date(budget.startDate).getTime();
  const end = budget.endDate == null ? NaN : new Date(budget.endDate).getTime();
  return !(start > now) && !(end < now);
}

function isActiveGoalStatus(status: string | null | undefined): boolean {
  return status === undefined || status === null || status === "active" || status === "paused";
}

function money(value: unknown, visible: boolean): number | null {
  if (!visible) return null;
  return toFiniteNumber(value);
}

function resolveSelectedAccount(input: WidgetSnapshotInput): WidgetSnapshotAccountInput | null {
  const accounts = (input.accounts ?? []).filter(
    (account) => account && typeof account.id === "string"
  );
  if (accounts.length === 0) return null;

  const activeAccounts = accounts.filter((account) => isActiveFlag(account.isActive));
  const pool = activeAccounts.length > 0 ? activeAccounts : accounts;

  return pool.find((account) => account.id === input.selectedAccountId) ?? pool[0] ?? null;
}

function resolveMainBudget(
  input: WidgetSnapshotInput,
  accountId: string,
  currency: string,
  visible: boolean,
  now: number
): WidgetSnapshotBudget | null {
  const budgets = (input.budgets ?? []).filter(
    (budget) =>
      budget &&
      typeof budget.id === "string" &&
      (budget.accountId == null || budget.accountId === accountId) &&
      isOpenBudgetStatus(budget.status) &&
      isCurrentBudget(budget, now)
  );
  if (budgets.length === 0) return null;

  const ranked = [...budgets].sort((a, b) => {
    const aSpent = toFiniteNumber(a.spent) ?? 0;
    const bSpent = toFiniteNumber(b.spent) ?? 0;
    const aLimit = toFiniteNumber(a.limit) ?? 0;
    const bLimit = toFiniteNumber(b.limit) ?? 0;
    const aRatio = aLimit > 0 ? aSpent / aLimit : aSpent;
    const bRatio = bLimit > 0 ? bSpent / bLimit : bSpent;
    if (bRatio !== aRatio) return bRatio - aRatio;
    return bSpent - aSpent;
  });
  const main = ranked[0];

  return {
    id: trimId(main.id),
    title: trimText(main.categoryName || main.title),
    currency: trimText(main.currency || currency, 8),
    spent: money(main.spent, visible),
    limit: money(main.limit, visible),
  };
}

function normalizeCurrencyCode(value: unknown): string {
  return typeof value === "string" ? value.trim().toUpperCase().slice(0, 8) : "";
}

function finiteBalance(value: unknown): number {
  if (value === null || value === undefined || value === "") return 0;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Total wealth is only meaningful when every account shares one known
 * currency. Mixed or missing currencies return null instead of inventing a
 * conversion: widgets never display a fake cross-currency total.
 */
export function resolveWidgetTotalWealth(
  accounts: WidgetSnapshotAccountInput[] | null | undefined,
  visible: boolean
): number | null {
  if (!visible) return null;

  const list = (accounts ?? []).filter(
    (account): account is WidgetSnapshotAccountInput => !!account && typeof account.id === "string"
  );
  if (list.length === 0) return null;

  let currency: string | null = null;
  for (const account of list) {
    const code = normalizeCurrencyCode(account.currency);
    if (!code) return null;
    if (currency == null) currency = code;
    else if (currency !== code) return null;
  }
  if (currency == null) return null;

  return sumMoney(
    list.map((account) => finiteBalance(account.balance)),
    currency
  );
}

function resolveGoal(
  input: WidgetSnapshotInput,
  accountId: string,
  visible: boolean
): WidgetSnapshotGoal | null {
  const goals = (input.savingGoals ?? []).filter(
    (goal) =>
      goal &&
      typeof goal.id === "string" &&
      (goal.accountId == null || goal.accountId === accountId) &&
      isActiveGoalStatus(goal.status)
  );
  if (goals.length === 0) return null;

  const ranked = [...goals].sort((a, b) => {
    const aCurrent = toFiniteNumber(a.currentAmount) ?? 0;
    const bCurrent = toFiniteNumber(b.currentAmount) ?? 0;
    const aTarget = toFiniteNumber(a.targetAmount) ?? 0;
    const bTarget = toFiniteNumber(b.targetAmount) ?? 0;
    const aRatio = aTarget > 0 ? aCurrent / aTarget : 0;
    const bRatio = bTarget > 0 ? bCurrent / bTarget : 0;
    return bRatio - aRatio;
  });
  const goal = ranked[0];

  return {
    id: trimId(goal.id),
    title: trimText(goal.title),
    currentAmount: money(goal.currentAmount, visible),
    targetAmount: money(goal.targetAmount, visible),
  };
}

export function buildWidgetSnapshot(input: WidgetSnapshotInput): WidgetSnapshot {
  const visible = input.amountsVisible === true;
  const selectedAccount = resolveSelectedAccount(input);

  const generatedAt =
    input.generatedAt instanceof Date
      ? input.generatedAt.toISOString()
      : typeof input.generatedAt === "string" && input.generatedAt.trim()
        ? input.generatedAt
        : new Date().toISOString();

  const accountCurrency = trimText(selectedAccount?.currency || "", 8);
  const totalWealth = resolveWidgetTotalWealth(input.accounts, visible);

  return {
    schemaVersion: WIDGET_SNAPSHOT_SCHEMA_VERSION,
    generatedAt,
    amountsVisible: visible,
    locale: trimText(input.locale || "fr", 10).toLowerCase(),
    isRTL: input.isRTL === true,
    selectedAccount: selectedAccount
      ? {
          id: trimId(selectedAccount.id),
          name: trimText(selectedAccount.name),
          currency: accountCurrency,
          balance: money(selectedAccount.balance, visible),
        }
      : null,
    totalWealth,
    mainBudget: selectedAccount
      ? resolveMainBudget(
          input,
          selectedAccount.id,
          accountCurrency,
          visible,
          new Date(generatedAt).getTime()
        )
      : null,
    selectedGoal: selectedAccount ? resolveGoal(input, selectedAccount.id, visible) : null,
  };
}

/** Compact JSON payload persisted to the shared widget snapshot location. */
export function serializeWidgetSnapshot(snapshot: WidgetSnapshot): string {
  return JSON.stringify(snapshot);
}

export function widgetSnapshotByteLength(snapshot: WidgetSnapshot): number {
  return new TextEncoder().encode(serializeWidgetSnapshot(snapshot)).length;
}
