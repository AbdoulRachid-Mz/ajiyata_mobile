import { firestore } from "@/configs/firebase/config";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { syncOutboxRepository } from "./outbox.repository";
import {
  decideRemoteAction,
  resolveRemoteDocId,
  type SyncPusher,
  type SyncRecordLike,
} from "./sync-engine";
import type { SyncOutbox } from "@/types";
import type { SyncEntity } from "./types";
import { CloudinaryUploadService } from "@/services/cloudinary/upload.service";
import { userRepository as identityUserRepository } from "@/features/users/identity.service";
import { collection, doc, getDocs, query, setDoc, Timestamp, where } from "firebase/firestore";
import { eq } from "drizzle-orm";

const COLLECTIONS: Record<SyncEntity, string> = {
  users: "users",
  accounts: "accounts",
  transactions: "transactions",
  categories: "categories",
  budgets: "budgets",
  savingGoals: "saving_goals",
  savingGoalEntries: "saving_goal_entries",
  transfers: "transfers",
  attachments: "attachments",
  settings: "settings",
};

const TABLES: Record<string, any> = {
  users: schema.users,
  accounts: schema.accounts,
  transactions: schema.transactions,
  categories: schema.categories,
  budgets: schema.budgets,
  savingGoals: schema.savingGoals,
  savingGoalEntries: schema.savingGoalEntries,
  transfers: schema.transfers,
  attachments: schema.attachments,
  settings: schema.settings,
};

const DATE_FIELDS = [
  "createdAt",
  "updatedAt",
  "deletedAt",
  "lastSyncedAt",
  "date",
  "startDate",
  "endDate",
  "deadline",
  "lastActiveAt",
  "cancelledAt",
];

function prepareForFirestore(data: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = { ...data };
  for (const [key, value] of Object.entries(result)) {
    if (value instanceof Date) {
      result[key] = Timestamp.fromDate(value);
    }
  }
  delete result.syncStatus;
  delete result.isSynced;
  return result;
}

function prepareForSQLite(data: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = { ...data };
  for (const field of DATE_FIELDS) {
    const value = result[field];
    if (value && typeof value.toDate === "function") {
      result[field] = value.toDate();
    } else if (typeof value === "string") {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) result[field] = parsed;
    }
  }
  delete result.syncedAt;
  delete result.backedUpAt;
  return result;
}

export interface FirestoreSyncContext {
  /** Firebase Auth uid used as cloud owner id (existing convention). */
  userId: string;
  deviceId: string;
}

/**
 * Attachment strategy: the metadata row syncs like any other entity. A
 * local `file://` URI is useless on another device, so we try to upload
 * the binary to Cloudinary first and store the resulting URL on the remote
 * doc (`cloudUrl`). Upload failure keeps the metadata syncing (with the
 * local URI left only on the local row payload of future retries).
 */
async function withAttachmentCloudUrl(data: Record<string, any>): Promise<Record<string, any>> {
  const localUri = data.localUri;
  if (typeof localUri !== "string" || !localUri.startsWith("file://")) {
    return data;
  }
  try {
    const result = await CloudinaryUploadService.getInstance().uploadImage(localUri);
    const cleaned = { ...data, uploadUrl: result.secureUrl, cloudUrl: result.secureUrl };
    delete (cleaned as Record<string, any>).localUri;
    return cleaned;
  } catch (error) {
    console.warn("Attachment Cloudinary upload failed; syncing metadata only", error);
    return data;
  }
}

/**
 * Idempotent pusher: remote docs are keyed by the local entity id (except
 * `users`, keyed by Firebase UID — see resolveRemoteDocId) and written with
 * merge semantics, so re-pushing after a crash between the remote write and
 * the local markDone is a no-op rewrite of the same doc.
 * Deletes are pushed as tombstones (deletedAt set), never as hard deletes,
 * so other devices can propagate the deletion on pull.
 */
export function createFirestorePusher(ctx: FirestoreSyncContext): SyncPusher<SyncOutbox> {
  return {
    async push(entry: SyncOutbox): Promise<void> {
      const collectionName = COLLECTIONS[entry.entity as SyncEntity];
      if (!collectionName) {
        throw new Error(`Unknown sync entity: ${entry.entity}`);
      }
      const payload =
        entry.payload && typeof entry.payload === "object" ? { ...(entry.payload as any) } : {};

      const data: Record<string, any> = {
        ...payload,
        id: entry.entityId,
        userId: ctx.userId,
        deviceId: ctx.deviceId,
        version: entry.version,
        syncedAt: Timestamp.now(),
      };

      // Canonical profile identity: `users` entities always target the
      // Firebase UID document, never the local SQLite UUID. Without this a
      // reinstall (new local UUID) or a second device spawns a duplicate
      // profile document for the same Firebase account.
      if (entry.entity === "users") {
        const canonicalUid =
          typeof data.firebaseUid === "string" && data.firebaseUid.trim()
            ? data.firebaseUid.trim()
            : ctx.userId;
        data.firebaseUid = canonicalUid;
        data.uid = canonicalUid;
        data.id = canonicalUid;
        // Preserve the canonical document's original creation time: a fresh
        // install's local row must not overwrite it on merge.
        delete data.createdAt;
      }

      if (entry.op === "delete" && !data.deletedAt) {
        data.deletedAt = Timestamp.fromDate(new Date());
      }

      const withAttachment =
        entry.entity === "attachments" ? await withAttachmentCloudUrl(data) : data;

      const remoteDocId = resolveRemoteDocId(entry.entity, entry.entityId, withAttachment);
      await setDoc(
        doc(firestore, collectionName, remoteDocId),
        prepareForFirestore(withAttachment),
        {
          merge: true,
        }
      );
    },
  };
}

export interface PullMergeResult {
  inserted: number;
  updated: number;
  deleted: number;
  skipped: number;
}

/**
 * Controlled pull: remote records are merged into the local db one by one
 * using decideRemoteAction (version/updatedAt LWW, tombstones, local
 * pending edits win). Local-only rows are never deleted: this replaces the
 * old destructive restore (delete-all-then-insert).
 *
 * The `users` collection is intentionally skipped: cloud user docs are
 * keyed by Firebase uid while local rows use a local UUID (identity
 * linking in features/users handles that mapping separately).
 */
export async function pullAndMerge(ctx: FirestoreSyncContext): Promise<PullMergeResult> {
  const result: PullMergeResult = { inserted: 0, updated: 0, deleted: 0, skipped: 0 };
  const entities: SyncEntity[] = [
    "accounts",
    "categories",
    "transactions",
    "transfers",
    "budgets",
    "savingGoals",
    "savingGoalEntries",
    "attachments",
    "settings",
  ];

  // Cloud owner = Firebase uid; local owner = local user UUID (FK target).
  let localOwnerId: string | null = null;
  try {
    const localUser = await identityUserRepository.findByFirebaseUid(ctx.userId);
    localOwnerId = localUser?.id ?? null;
  } catch {
    localOwnerId = null;
  }

  for (const entity of entities) {
    const table = TABLES[entity];
    if (!table) continue;
    const collectionName = COLLECTIONS[entity];

    let snapshot: Awaited<ReturnType<typeof getDocs>>;
    try {
      const q = query(collection(firestore, collectionName), where("userId", "==", ctx.userId));
      snapshot = await getDocs(q);
    } catch (error) {
      console.warn(`Pull failed for ${entity}`, error);
      continue;
    }
    if (snapshot.empty) continue;

    for (const docSnapshot of snapshot.docs) {
      const raw = docSnapshot.data() as Record<string, any>;
      const remoteData = prepareForSQLite(raw);
      remoteData.id = docSnapshot.id;

      // Never insert cloud fields that do not exist locally / break FKs.
      const cloudUserId = remoteData.userId as string | undefined;
      delete remoteData.userId;
      // Preserve or backfill deviceId (NOT NULL in SQLite baseSyncColumns).
      remoteData.deviceId = remoteData.deviceId || ctx.deviceId || "remote-device";

      if (entity === "accounts" || entity === "settings" || entity === "transfers") {
        const ownerId = (cloudUserId ? localOwnerId : null) ?? cloudUserId;
        if (ownerId) remoteData.userId = ownerId;
      } else if (entity === "categories" && remoteData.scope === "user" && localOwnerId) {
        // User-scope categories: cloud owner uid -> local owner uuid.
        remoteData.userId = localOwnerId;
      }

      if (entity === "attachments") {
        const cloudUrl = remoteData.uploadUrl || remoteData.cloudUrl;
        if (cloudUrl && !remoteData.uploadUrl) remoteData.uploadUrl = cloudUrl;
        delete remoteData.cloudUrl;
        if (!remoteData.localUri) {
          remoteData.localUri = remoteData.uploadUrl || "";
        }
      }

      try {
        const [local] = (await db
          .select()
          .from(table)
          .where(eq(table.id, docSnapshot.id))) as any[];
        const action = decideRemoteAction(local ?? null, remoteData as SyncRecordLike);

        if (action === "insert") {
          await db.insert(table).values({
            ...remoteData,
            syncStatus: "synced",
            lastSyncedAt: new Date(),
          });
          result.inserted++;
        } else if (action === "update") {
          await db
            .update(table)
            .set({ ...remoteData, syncStatus: "synced", lastSyncedAt: new Date() })
            .where(eq(table.id, docSnapshot.id));
          result.updated++;
        } else if (action === "delete-local") {
          await db.delete(table).where(eq(table.id, docSnapshot.id));
          result.deleted++;
        } else {
          result.skipped++;
        }
      } catch (error) {
        console.warn(`Pull merge failed for ${entity}/${docSnapshot.id}`, error);
        result.skipped++;
      }
    }
  }

  return result;
}

export async function fetchDueOutbox(limit = 50): Promise<SyncOutbox[]> {
  return syncOutboxRepository.getDue(limit);
}

/**
 * After a successful push, flip the local row to syncStatus=synced so
 * legacy status queries (and the pull merge "local pending wins" rule)
 * stay correct. No-op for deletes (row already gone) and unknown entities.
 */
export async function markLocalSynced(entity: string, entityId: string): Promise<void> {
  const table = TABLES[entity];
  if (!table) return;
  await db
    .update(table)
    .set({ syncStatus: "synced", lastSyncedAt: new Date() })
    .where(eq(table.id, entityId));
}
