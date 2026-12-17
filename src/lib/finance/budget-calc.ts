import { sumMoney } from "@/lib/finance/money";

/**
 * Pure budget derivation (Phase F): spent amount and status from the
 * account's transactions. Budgets are defined by account + category +
 * explicit period [startDate, endDate]; only expense transactions of the
 * account currency inside the period count.
 */

export interface BudgetTxLike {
  accountId: string;
  categoryId?: string | null;
  type: string;
  amount: number;
  currency?: string | null;
  date: Date | string | number;
}

export interface BudgetLike {
  accountId: string;
  categoryId: string;
  limit: number;
  startDate: Date | string | number;
  endDate: Date | string | number;
  status?: string | null;
}

function toTime(value: Date | string | number): number {
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime();
  return Number.isNaN(time) ? 0 : time;
}

export function computeBudgetSpent(
  transactions: BudgetTxLike[],
  budget: BudgetLike,
  currency?: string | null
): number {
  const start = toTime(budget.startDate);
  const end = toTime(budget.endDate);
  const amounts: number[] = [];

  for (const tx of transactions) {
    if (tx.accountId !== budget.accountId) continue;
    if (tx.categoryId !== budget.categoryId) continue;
    if (tx.type !== "expense") continue;
    if (currency && tx.currency && tx.currency !== currency) continue;
    const time = toTime(tx.date);
    if (time < start || time > end) continue;
    amounts.push(Number(tx.amount) || 0);
  }

  // Currency is a FILTER above; the sum itself stays in uniform 2dp minor
  // units (Phase F decision). Passing the currency here would round each
  // amount to the currency precision first (e.g. XOF 0dp: 50.25 -> 50),
  // silently dropping cents present in stored transactions.
  return sumMoney(amounts);
}

export type DerivedBudgetStatus = "active" | "exceeded" | "completed";

export function deriveBudgetStatus(
  spent: number,
  budget: Pick<BudgetLike, "limit" | "endDate">,
  now: Date = new Date()
): DerivedBudgetStatus {
  if (now.getTime() > toTime(budget.endDate)) return "completed";
  if (spent > Number(budget.limit || 0)) return "exceeded";
  return "active";
}

export interface BudgetValidationResult {
  ok: boolean;
  reason?: "INVALID_LIMIT" | "INVALID_PERIOD";
}

/** Creation/update invariants: positive rounded limit, end after start. */
export function validateBudgetInput(input: {
  limit: number;
  startDate: Date | string | number;
  endDate: Date | string | number;
}): BudgetValidationResult {
  if (!Number.isFinite(input.limit) || input.limit <= 0) {
    return { ok: false, reason: "INVALID_LIMIT" };
  }
  if (toTime(input.endDate) <= toTime(input.startDate)) {
    return { ok: false, reason: "INVALID_PERIOD" };
  }
  return { ok: true };
}
