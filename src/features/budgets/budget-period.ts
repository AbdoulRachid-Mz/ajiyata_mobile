import {
  addDays,
  addMonths,
  addWeeks,
  areIntervalsOverlapping,
  endOfDay,
  endOfMonth,
  endOfWeek,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from "date-fns";

export type BudgetPeriod = "daily" | "weekly" | "monthly";

export interface PeriodRange {
  startDate: Date;
  endDate: Date;
}

const WEEK = { weekStartsOn: 1 } as const;

/** Calendar period containing `now`, moved forward by `offset` periods. */
export function budgetPeriodRange(
  period: BudgetPeriod,
  now: Date = new Date(),
  offset = 0
): PeriodRange {
  switch (period) {
    case "daily": {
      const day = addDays(now, offset);
      return { startDate: startOfDay(day), endDate: endOfDay(day) };
    }
    case "weekly": {
      const day = addWeeks(now, offset);
      return { startDate: startOfWeek(day, WEEK), endDate: endOfWeek(day, WEEK) };
    }
    case "monthly": {
      const day = addMonths(now, offset);
      return { startDate: startOfMonth(day), endDate: endOfMonth(day) };
    }
  }
}

interface ComparableBudget {
  id: string;
  categoryId: string | null;
  period: string;
  status: string | null;
  startDate: Date | string | number;
  endDate: Date | string | number;
}

/** True when an active budget of the same kind already covers part of a range. */
export function hasOverlappingBudget(
  budgets: readonly ComparableBudget[],
  candidate: { id?: string; categoryId: string; period: BudgetPeriod; ranges: PeriodRange[] }
): boolean {
  return budgets.some(
    (budget) =>
      budget.id !== candidate.id &&
      budget.status === "active" &&
      budget.categoryId === candidate.categoryId &&
      budget.period === candidate.period &&
      candidate.ranges.some((range) =>
        areIntervalsOverlapping(
          { start: range.startDate, end: range.endDate },
          { start: new Date(budget.startDate), end: new Date(budget.endDate) }
        )
      )
  );
}

/**
 * First period, from the current one, that a budget does not cover yet.
 * Copying a budget renews it instead of counting the same expenses twice.
 */
export function nextFreePeriod(
  budgets: readonly ComparableBudget[],
  source: { categoryId: string; period: BudgetPeriod },
  now: Date = new Date()
): PeriodRange {
  let offset = 0;
  let range = budgetPeriodRange(source.period, now, offset);
  while (
    offset < 120 &&
    budgets.some(
      (budget) =>
        budget.categoryId === source.categoryId &&
        budget.period === source.period &&
        new Date(budget.startDate) <= range.endDate &&
        new Date(budget.endDate) >= range.startDate
    )
  ) {
    offset += 1;
    range = budgetPeriodRange(source.period, now, offset);
  }
  return range;
}
