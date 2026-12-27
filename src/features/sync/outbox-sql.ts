/**
 * Raw outbox statements kept free of db imports so they can be executed
 * against a real SQLite engine in unit tests.
 */

/**
 * Settles every open entry that has a newer entry for the same record.
 *
 * Payloads are full-record snapshots, so only the newest one matters. Without
 * this, an old entry waiting for its retry would be pushed AFTER the newer
 * edit and silently overwrite it in the cloud. `created_at` has a one-second
 * resolution, hence the rowid tie-break.
 */
export const COLLAPSE_SUPERSEDED_SQL = `
UPDATE sync_outbox SET status = 'done'
WHERE status IN ('pending', 'failed')
  AND EXISTS (
    SELECT 1 FROM sync_outbox AS newer
    WHERE newer.entity = sync_outbox.entity
      AND newer.entity_id = sync_outbox.entity_id
      AND (
        newer.created_at > sync_outbox.created_at
        OR (newer.created_at = sync_outbox.created_at AND newer.rowid > sync_outbox.rowid)
      )
  )`;

/**
 * Local rows of one user marked pending without any queued change: the enqueue
 * step failed after the local write (crash, storage error).
 */
export function orphanedChangesSql(table: string, entity: string, ownerFilter: string): string {
  return `
SELECT id FROM ${table}
WHERE sync_status = 'pending' AND ${ownerFilter}
  AND NOT EXISTS (
    SELECT 1 FROM sync_outbox o
    WHERE o.entity = '${entity}' AND o.entity_id = ${table}.id
      AND o.status IN ('pending', 'failed')
  )`;
}
