import { sql, type AnyColumn } from "drizzle-orm";

/**
 * Columns every local edit must write so conflict resolution can compare it
 * with the cloud copy: newer timestamp, higher version, pending status.
 */
export function syncTouch(table: { version: AnyColumn }) {
  return {
    updatedAt: new Date(),
    syncStatus: "pending" as const,
    version: sql`${table.version} + 1`,
  };
}
