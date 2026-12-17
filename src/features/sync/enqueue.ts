import { syncOutboxRepository } from "./outbox.repository";
import { toSyncPayload } from "./sync-engine";

export type SyncOp = "create" | "update" | "delete";

/**
 * Best-effort outbox enqueue after a local (offline-first) domain write.
 *
 * The local write already succeeded, so an enqueue failure must never break
 * the user-visible mutation: it is logged and the entry can be recovered by
 * the periodic "enqueue pending syncStatus rows" reconciliation in the
 * sync provider. When the enqueue succeeds, SyncEngine pushes it later.
 */
export async function enqueueSyncEvent(
  entity: string,
  entityId: string,
  op: SyncOp,
  record?: Record<string, unknown> | null,
  version?: number
): Promise<void> {
  try {
    await syncOutboxRepository.enqueue({
      entity,
      entityId,
      op,
      payload: record ? toSyncPayload(record) : {},
      version: version ?? (typeof record?.version === "number" ? record.version : 0),
    });
  } catch (error) {
    console.warn(`Failed to enqueue sync event ${entity}/${entityId} (${op})`, error);
  }
}
