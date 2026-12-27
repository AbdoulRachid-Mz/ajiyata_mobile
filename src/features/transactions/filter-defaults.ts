import { endOfDay, startOfDay, startOfMonth, startOfWeek, startOfYear } from "date-fns";
import type { DatePreset, TransactionFilters } from "@/features/transactions/types/filters";

/** No date limit by default: older transactions must not disappear silently. */
export const DEFAULT_TRANSACTION_FILTERS: TransactionFilters = {
  type: "all",
  sortField: "date",
  sortDirection: "desc",
  search: "",
  categoryIds: [],
};

/** Sorting changes the order, not what is shown: it does not count as a filter. */
export function hasActiveTransactionFilters(filters: TransactionFilters): boolean {
  return (
    filters.type !== "all" ||
    !!filters.categoryIds?.length ||
    !!filters.search?.trim() ||
    !!filters.dateRange ||
    !!filters.presetDate ||
    filters.minAmount !== undefined ||
    filters.maxAmount !== undefined ||
    filters.hasNote !== undefined ||
    filters.isSynced !== undefined
  );
}

/** Calendar periods, matching the "this week / month / year" labels. */
export const getDatePresetRange = (
  preset: DatePreset,
  now: Date = new Date()
): { start: Date; end: Date } => {
  const end = endOfDay(now);
  switch (preset) {
    case "week":
      return { start: startOfWeek(now, { weekStartsOn: 1 }), end };
    case "month":
      return { start: startOfMonth(now), end };
    case "year":
      return { start: startOfYear(now), end };
    default:
      return { start: startOfDay(now), end };
  }
};
