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

export interface CategoryBreakdown {
  categoryId: string;
  name: string;
  total: number;
  count: number;
  percent: number;
}

export interface TimeBucket {
  key: string;
  label: string;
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
) {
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
      return custom ?? { start: null as any, end };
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

/** Expense breakdown by category (transfers excluded), percent of total expense. */
export function expenseBreakdown(txs: StatsTx[], limit = 8): CategoryBreakdown[] {
  const expenses = txs.filter((t) => t.type === "expense");
  const total = sumMoney(expenses.map((t) => t.amount));
  const map = new Map<string, { name: string; total: number; count: number }>();
  for (const tx of expenses) {
    const key = tx.categoryId || "__none__";
    const name = tx.categoryName || key;
    const cur = map.get(key) ?? { name, total: 0, count: 0 };
    cur.total = roundMoney(cur.total + (Number(tx.amount) || 0));
    cur.count += 1;
    map.set(key, cur);
  }
  return Array.from(map.entries())
    .map(([categoryId, v]) => ({
      categoryId,
      name: v.name,
      total: v.total,
      count: v.count,
      percent: total > 0 ? roundMoney((v.total / total) * 100) : 0,
    }))
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);
}

/** Time buckets: daily <=14d, weekly <=120d, else monthly. */
export function timeBuckets(txs: StatsTx[], start: Date, end: Date): TimeBucket[] {
  const days = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / 86400000));
  const mode = days <= 14 ? "day" : days <= 120 ? "week" : "month";
  const keyOf = (d: Date): string => {
    if (mode === "day") return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
    if (mode === "month") return `${d.getFullYear()}-${d.getMonth() + 1}`;
    const monday = new Date(d);
    const offset = (d.getDay() + 6) % 7;
    monday.setDate(d.getDate() - offset);
    return `${monday.getFullYear()}-W${monday.getMonth() + 1}-${monday.getDate()}`;
  };
  const map = new Map<string, TimeBucket & { sort: number }>();
  for (const tx of txs) {
    if (tx.type === "transfer") continue;
    const d = toDate(tx.date);
    const k = keyOf(d);
    const cur = map.get(k) ?? {
      key: k,
      label: k,
      income: 0,
      expense: 0,
      net: 0,
      count: 0,
      sort: d.getTime(),
    };
    if (tx.type === "income") cur.income = roundMoney(cur.income + Number(tx.amount || 0));
    else cur.expense = roundMoney(cur.expense + Number(tx.amount || 0));
    cur.count += 1;
    map.set(k, cur);
  }
  return Array.from(map.values())
    .sort((a, b) => a.sort - b.sort)
    .map(({ sort: _sort, ...b }) => ({
      ...b,
      net: subtractMoney(b.income, b.expense),
      label: b.key,
    }));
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
