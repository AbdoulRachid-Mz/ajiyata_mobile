import { db } from "@/db";
import { accounts } from "@/db/schema";
import { useAppStore } from "@/stores/app-store";
import { eq } from "drizzle-orm";
import { syncOutboxRepository } from "./outbox.repository";
import { toDeletePayload, toSyncPayload } from "./sync-engine";
import { notifyLocalChange } from "./sync-signal";

export type SyncOp = "create" | "update" | "delete";

/** accountId -> owner. An account never changes owner, so this never goes stale. */
const accountOwners = new Map<string, string>();

/** Local user a change belongs to (see syncOutbox.ownerId). */
async function resolveOwnerId(
  entity: string,
  entityId: string,
  record?: Record<string, unknown> | null
): Promise<string | null> {
  if (entity === "users") return entityId;
  if (typeof record?.userId === "string" && record.userId) return record.userId;

  const accountId = record?.accountId;
  if (typeof accountId === "string" && accountId) {
    const cached = accountOwners.get(accountId);
    if (cached) return cached;
    const [row] = await db
      .select({ userId: accounts.userId })
      .from(accounts)
      .where(eq(accounts.id, accountId));
    if (row?.userId) {
      accountOwners.set(accountId, row.userId);
      return row.userId;
    }
  }
  return useAppStore.getState().currentUser?.id ?? null;
}

/**
 * Best-effort outbox enqueue after a local (offline-first) domain write.
 *
 * The local write already succeeded, so an enqueue failure must never break
 * the user-visible mutation: the row keeps syncStatus="pending" and is
 * recovered by `requeueOrphanedChanges` on the next sync pass.
 */
export async function enqueueSyncEvent(
  entity: string,
  entityId: string,
  op: SyncOp,
  record?: Record<string, unknown> | null,
  version?: number
): Promise<void> {
  try {
    const payload = record ? toSyncPayload(record) : {};
    const baseVersion = version ?? (typeof record?.version === "number" ? record.version : 0);
    const isDelete = op === "delete";
    await syncOutboxRepository.enqueue({
      entity,
      entityId,
      op,
      ownerId: await resolveOwnerId(entity, entityId, record),
      payload: isDelete ? toDeletePayload(payload, baseVersion) : payload,
      version: isDelete ? baseVersion + 1 : baseVersion,
    });
    notifyLocalChange();
  } catch (error) {
    console.warn(`Failed to enqueue sync event ${entity}/${entityId} (${op})`, error);
  }
}
