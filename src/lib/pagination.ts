/** Effectively "everything": SQLite needs a LIMIT as soon as there is an OFFSET. */
export const NO_LIMIT = 1_000_000;

/**
 * Page and size of a query. Without an explicit `limit` everything is
 * returned: a hidden default page size made lists, totals and exports ignore
 * the older records.
 */
export function resolvePage(options?: { page?: number; limit?: number }): {
  page: number;
  limit: number;
} {
  return {
    page: Math.max(1, options?.page || 1),
    limit: Math.max(1, options?.limit || NO_LIMIT),
  };
}
