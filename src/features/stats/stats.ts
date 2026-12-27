// Pure statistics aggregations (Final Polish Phase 5).
// Fed by FULL flat transaction loads (never a paginated page). Currencies are
// never mixed: every aggregate is computed per currency group.

import { roundMoney, sumMoney, subtractMoney } from "@/lib/finance/money";

export interface StatsTx {
  id: string;
  type: "income" | "expense" | "transfer";
  amount: number;
  currency: string;
  categoryId?: string | null;
  categoryName?: string | null;
  title?: string | null;
  date: Date | string | number;
}

export type StatsPeriodPreset = "7d" | "30d" | "90d" | "6m" | "year" | "all" | "custom";

export interface StatsFilter {
  start?: Date | null;
  end?: Date | null;
  type?: "income" | "expense" | "all";
  categoryId?: string | null;
}

export interface CurrencyStats {
  currency: string;
  totalIncome: number;
  totalExpense: number;
  net: number;
  count: number;
  avgExpense: number;
  transferCount: number;
  transferTotal: number;
}

export const NO_CATEGORY = "__none__";
export const OTHER_CATEGORIES = "__other__";

export interface CategoryBreakdown {
  categoryId: string;
  name: string;
  total: number;
  count: number;
  percent: number;
}

export type BucketUnit = "day" | "week" | "month" | "year";

export interface TimeBucket {
  key: string;
  unit: BucketUnit;
  start: Date;
  end: Date;
  income: number;
  expense: number;
  net: number;
  count: number;
}

function toDate(v: Date | string | number): Date {
  return v instanceof Date ? v : new Date(v);
}

export function rangeForPreset(
  preset: StatsPeriodPreset,
  custom?: { start: Date; end: Date },
  now = new Date()
): { start: Date; end: Date } {
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  switch (preset) {
    case "7d": {
      const s = new Date(end);
      s.setDate(s.getDate() - 6);
      s.setHours(0, 0, 0, 0);
      return { start: s, end };
    }
    case "30d": {
      const s = new Date(end);
      s.setDate(s.getDate() - 29);
      s.setHours(0, 0, 0, 0);
      return { start: s, end };
    }
    case "90d": {
      const s = new Date(end);
      s.setDate(s.getDate() - 89);
      s.setHours(0, 0, 0, 0);
      return { start: s, end };
    }
    case "6m": {
      const s = new Date(end);
      s.setMonth(s.getMonth() - 6);
      s.setHours(0, 0, 0, 0);
      return { start: s, end };
    }
    case "year": {
      const s = new Date(end.getFullYear(), 0, 1);
      return { start: s, end };
    }
    case "custom":
      return custom ?? rangeForPreset("30d", undefined, now);
    case "all":
      return { start: new Date(0), end };
  }
}

/** Previous window of equal length ending just before `start`. */
export function previousRange(start: Date, end: Date) {
  const len = end.getTime() - start.getTime();
  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - len);
  return { start: prevStart, end: prevEnd };
}

export function filterTransactions(txs: StatsTx[], filter: StatsFilter): StatsTx[] {
  return txs.filter((tx) => {
    const d = toDate(tx.date);
    if (filter.start && d < filter.start) return false;
    if (filter.end && d > filter.end) return false;
    if (filter.type && filter.type !== "all" && tx.type !== filter.type) return false;
    if (filter.categoryId && tx.categoryId !== filter.categoryId) return false;
    return true;
  });
}

export function summarizeByCurrency(txs: StatsTx[]): CurrencyStats[] {
  const byCur = new Map<string, StatsTx[]>();
  for (const tx of txs) {
    const cur = tx.currency || "XOF";
    if (!byCur.has(cur)) byCur.set(cur, []);
    byCur.get(cur)!.push(tx);
  }
  const out: CurrencyStats[] = [];
  for (const [currency, list] of byCur) {
    const incomes = list.filter((t) => t.type === "income");
    const expenses = list.filter((t) => t.type === "expense");
    const transfers = list.filter((t) => t.type === "transfer");
    const totalIncome = sumMoney(incomes.map((t) => t.amount));
    const totalExpense = sumMoney(expenses.map((t) => t.amount));
    out.push({
      currency,
      totalIncome,
      totalExpense,
      net: subtractMoney(totalIncome, totalExpense),
      count: incomes.length + expenses.length,
      avgExpense: expenses.length ? roundMoney(totalExpense / expenses.length) : 0,
      transferCount: transfers.length,
      transferTotal: sumMoney(transfers.map((t) => t.amount)),
    });
  }
  return out.sort((a, b) => b.count - a.count);
}

/**
 * Expense breakdown by category (transfers excluded), percent of the total.
 * Past `limit`, the smallest categories are grouped under OTHER_CATEGORIES.
 */
export function expenseBreakdown(txs: StatsTx[], limit = 8): CategoryBreakdown[] {
  const expenses = txs.filter((t) => t.type === "expense");
  const total = sumMoney(expenses.map((t) => t.amount));
  const map = new Map<string, Omit<CategoryBreakdown, "percent">>();
  for (const tx of expenses) {
    const categoryId = tx.categoryId || NO_CATEGORY;
    const cur = map.get(categoryId) ?? {
      categoryId,
      name: tx.categoryName || categoryId,
      total: 0,
      count: 0,
    };
    cur.total = roundMoney(cur.total + (Number(tx.amount) || 0));
    cur.count += 1;
    map.set(categoryId, cur);
  }
  const sorted = Array.from(map.values()).sort((a, b) => b.total - a.total);
  const kept = sorted.length > limit ? sorted.slice(0, limit - 1) : sorted;
  const rest = sorted.slice(kept.length);
  if (rest.length > 0) {
    kept.push({
      categoryId: OTHER_CATEGORIES,
      name: OTHER_CATEGORIES,
      total: sumMoney(rest.map((r) => r.total)),
      count: rest.reduce((n, r) => n + r.count, 0),
    });
  }
  return kept.map((c) => ({
    ...c,
    percent: total > 0 ? roundMoney((c.total / total) * 100) : 0,
  }));
}

const DAY_MS = 86_400_000;

function bucketStart(unit: BucketUnit, d: Date): Date {
  if (unit === "year") return new Date(d.getFullYear(), 0, 1);
  if (unit === "month") return new Date(d.getFullYear(), d.getMonth(), 1);
  const offset = unit === "week" ? (d.getDay() + 6) % 7 : 0;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - offset);
}

function nextBucketStart(unit: BucketUnit, d: Date): Date {
  if (unit === "year") return new Date(d.getFullYear() + 1, 0, 1);
  if (unit === "month") return new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + (unit === "week" ? 7 : 1));
}

/**
 * Income and expense per period: daily up to 14 days, weekly up to 120, monthly
 * up to 2 years, then yearly. Empty periods are kept, so that the time axis is
 * regular. An open-ended range starts at the first transaction.
 */
export function timeBuckets(txs: StatsTx[], start: Date, end: Date): TimeBucket[] {
  const dated = txs
    .filter((tx) => tx.type !== "transfer")
    .map((tx) => ({ tx, time: toDate(tx.date).getTime() }))
    .filter(({ time }) => time >= start.getTime() && time <= end.getTime());
  if (dated.length === 0) return [];

  const first =
    start.getTime() <= 0
      ? new Date(dated.reduce((min, { time }) => Math.min(min, time), Infinity))
      : start;
  const days = Math.ceil((end.getTime() - first.getTime()) / DAY_MS);
  const unit: BucketUnit =
    days <= 14 ? "day" : days <= 120 ? "week" : days <= 750 ? "month" : "year";

  const buckets: TimeBucket[] = [];
  const byStart = new Map<number, TimeBucket>();
  for (let at = bucketStart(unit, first); at <= end; at = nextBucketStart(unit, at)) {
    const bucket: TimeBucket = {
      key: `${unit}-${at.getTime()}`,
      unit,
      start: at,
      end: new Date(nextBucketStart(unit, at).getTime() - 1),
      income: 0,
      expense: 0,
      net: 0,
      count: 0,
    };
    buckets.push(bucket);
    byStart.set(at.getTime(), bucket);
  }

  for (const { tx, time } of dated) {
    const bucket = byStart.get(bucketStart(unit, new Date(time)).getTime());
    if (!bucket) continue;
    const field = tx.type === "income" ? "income" : "expense";
    bucket[field] = roundMoney(bucket[field] + (Number(tx.amount) || 0));
    bucket.count += 1;
  }
  for (const bucket of buckets) bucket.net = subtractMoney(bucket.income, bucket.expense);
  return buckets;
}

export function recentTransactions(txs: StatsTx[], limit = 10): StatsTx[] {
  return [...txs]
    .sort((a, b) => toDate(b.date).getTime() - toDate(a.date).getTime())
    .slice(0, limit);
}

/** % change of expense vs previous period (same currency). null when not computable. */
export function expenseDeltaPercent(
  current: CurrencyStats | undefined,
  previous: CurrencyStats | undefined
): number | null {
  if (!current || !previous || previous.totalExpense <= 0) return null;
  return roundMoney(((current.totalExpense - previous.totalExpense) / previous.totalExpense) * 100);
}
