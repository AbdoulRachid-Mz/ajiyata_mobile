import { firestore } from "@/configs/firebase/config";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { syncOutboxRepository } from "./outbox.repository";
import {
  decideRemoteAction,
  resolvePullSince,
  resolveRemoteDocId,
  type PullCursor,
  type SyncPusher,
  type SyncRecordLike,
} from "./sync-engine";
import { getSyncErrorCode, isTransientSyncError, withTimeout } from "./sync-errors";
import { Storage } from "@/lib/storage";
import type { SyncOutbox } from "@/types";
import type { SyncEntity } from "./types";
import { CloudinaryUploadService } from "@/services/cloudinary/upload.service";
import {
  collection,
  doc,
  getDocsFromServer,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  where,
} from "firebase/firestore";
import { and, eq, inArray, lte } from "drizzle-orm";

const PUSH_TIMEOUT_MS = 20_000;
const PULL_TIMEOUT_MS = 45_000;
const UPLOAD_TIMEOUT_MS = 60_000;
/** After this many failed uploads the attachment metadata syncs without its file. */
const MAX_UPLOAD_ATTEMPTS = 4;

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

export function getSyncTable(entity: SyncEntity) {
  return TABLES[entity];
}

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
  /** Local user row linked to `userId`. Pulled rows are attached to it. */
  localOwnerId: string;
  deviceId: string;
}

/**
 * Attachment strategy: a local `file://` URI is useless on another device, so
 * the binary is uploaded to Cloudinary first and only its URL is synced. The
 * URL is remembered locally so later edits do not upload the file again. A
 * failed upload is retried; after MAX_UPLOAD_ATTEMPTS the metadata syncs alone.
 */
async function withAttachmentCloudUrl(
  data: Record<string, any>,
  attempts: number
): Promise<Record<string, any>> {
  const { localUri, ...remote } = data;
  if (typeof localUri !== "string" || !localUri.startsWith("file://") || remote.deletedAt) {
    return remote;
  }
  if (remote.uploadUrl) return { ...remote, cloudUrl: remote.uploadUrl };
  try {
    const uploaded = await withTimeout(
      CloudinaryUploadService.getInstance().uploadImage(localUri),
      UPLOAD_TIMEOUT_MS,
      "Attachment upload"
    );
    await db
      .update(schema.attachments)
      .set({ uploadUrl: uploaded.secureUrl, uploadId: uploaded.publicId })
      .where(eq(schema.attachments.id, remote.id));
    return {
      ...remote,
      uploadUrl: uploaded.secureUrl,
      uploadId: uploaded.publicId,
      cloudUrl: uploaded.secureUrl,
    };
  } catch (error) {
    if (attempts < MAX_UPLOAD_ATTEMPTS) throw error;
    console.warn("Attachment upload failed repeatedly; syncing metadata only", error);
    return remote;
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
        // Server clock: incremental pulls rely on it being comparable across devices.
        syncedAt: serverTimestamp(),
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
        entry.entity === "attachments"
          ? await withAttachmentCloudUrl(data, entry.attempts ?? 0)
          : data;

      const remoteDocId = resolveRemoteDocId(entry.entity, entry.entityId, withAttachment);
      await withTimeout(
        setDoc(doc(firestore, collectionName, remoteDocId), prepareForFirestore(withAttachment), {
          merge: true,
        }),
        PUSH_TIMEOUT_MS,
        `Push ${entry.entity}`
      );
    },
  };
}

export interface PullMergeResult {
  inserted: number;
  updated: number;
  deleted: number;
  skipped: number;
  /** Rows that could not be written locally (retried by the next full pull). */
  errors: number;
  /** Entities that could not be read; their local changes must not be pushed yet. */
  failedEntities: SyncEntity[];
  /** Accounts whose derived values (balance, budgets) must be recomputed. */
  accountIds: string[];
  /** Saving goals whose ledger changed. */
  goalIds: string[];
}

const PULL_ENTITIES: SyncEntity[] = [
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

/** SQLite binds a limited number of variables per statement. */
const LOOKUP_CHUNK = 200;
const INSERT_CHUNK = 50;

const cursorKey = (uid: string) => `ajiya_sync_cursor:${uid}`;

/** Forgets what was already pulled, so the next sync reads everything again. */
export async function resetPullCursor(uid: string): Promise<void> {
  await Storage.removeItem(cursorKey(uid));
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks;
}

/**
 * Reads the owner's documents, only those written since `since` when given.
 * `getDocsFromServer` is deliberate: `getDocs` answers with an empty cache
 * while offline, which is indistinguishable from "no data".
 */
async function fetchRemoteDocs(entity: SyncEntity, uid: string, since: number | null) {
  const ref = collection(firestore, COLLECTIONS[entity]);
  const owned = where("userId", "==", uid);
  if (since != null) {
    try {
      return await withTimeout(
        getDocsFromServer(query(ref, owned, where("syncedAt", ">", Timestamp.fromMillis(since)))),
        PULL_TIMEOUT_MS,
        `Pull ${entity}`
      );
    } catch (error) {
      // Composite index (firestore.indexes.json) not deployed: read everything.
      if (getSyncErrorCode(error) !== "failed-precondition") throw error;
    }
  }
  return withTimeout(getDocsFromServer(query(ref, owned)), PULL_TIMEOUT_MS, `Pull ${entity}`);
}

/** Cloud document -> local row (cloud-only fields removed, owner mapped to the local user). */
function toLocalRow(
  entity: SyncEntity,
  id: string,
  raw: Record<string, any>,
  ctx: FirestoreSyncContext
): Record<string, any> {
  const row = prepareForSQLite(raw);
  row.id = id;
  row.deviceId = row.deviceId || ctx.deviceId || "remote-device";

  delete row.userId;
  if (
    entity === "accounts" ||
    entity === "settings" ||
    entity === "transfers" ||
    (entity === "categories" && row.scope === "user")
  ) {
    row.userId = ctx.localOwnerId;
  }

  if (entity === "attachments") {
    row.uploadUrl = row.uploadUrl || row.cloudUrl || null;
    delete row.cloudUrl;
    row.localUri = row.uploadUrl || "";
  }
  return row;
}

/**
 * Controlled pull: remote records are merged into the local db using
 * decideRemoteAction (version/updatedAt LWW, tombstones, local pending edits
 * win). Local-only rows are never deleted. When the remote version wins, the
 * queued local change it replaces is settled so it cannot be pushed later.
 *
 * The `users` collection is intentionally skipped: cloud user docs are
 * keyed by Firebase uid while local rows use a local UUID (identity
 * linking in features/users handles that mapping separately).
 *
 * Throws when the cloud is unreachable; other failures are reported per
 * entity in `failedEntities`.
 */
export async function pullAndMerge(
  ctx: FirestoreSyncContext,
  options: { full?: boolean } = {}
): Promise<PullMergeResult> {
  const result: PullMergeResult = {
    inserted: 0,
    updated: 0,
    deleted: 0,
    skipped: 0,
    errors: 0,
    failedEntities: [],
    accountIds: [],
    goalIds: [],
  };
  const accountIds = new Set<string>();
  const goalIds = new Set<string>();
  const startedAt = Date.now();
  const cursors: Partial<Record<SyncEntity, PullCursor>> = options.full
    ? {}
    : ((await Storage.getItem<Record<string, PullCursor>>(cursorKey(ctx.userId))) ?? {});

  for (const entity of PULL_ENTITIES) {
    const table = TABLES[entity];
    const cursor = cursors[entity];
    const since = resolvePullSince(cursor, startedAt);

    let snapshot: Awaited<ReturnType<typeof fetchRemoteDocs>>;
    try {
      snapshot = await fetchRemoteDocs(entity, ctx.userId, since);
    } catch (error) {
      if (isTransientSyncError(error)) throw error;
      console.warn(`Pull failed for ${entity}`, error);
      result.failedEntities.push(entity);
      continue;
    }

    const errorsBefore = result.errors;
    let newest = cursor?.seen ?? 0;
    const touch = (row: Record<string, any>) => {
      if (entity === "accounts") accountIds.add(row.id);
      for (const key of ["accountId", "sourceAccountId", "destinationAccountId"]) {
        if (typeof row[key] === "string") accountIds.add(row[key]);
      }
      if (entity === "savingGoalEntries" && row.goalId) goalIds.add(row.goalId);
    };

    for (const docs of chunk(snapshot.docs, LOOKUP_CHUNK)) {
      const locals = (await db
        .select()
        .from(table)
        .where(
          inArray(
            table.id,
            docs.map((d) => d.id)
          )
        )) as any[];
      const localById = new Map<string, any>(locals.map((row) => [row.id, row]));
      const inserts: Record<string, any>[] = [];

      for (const docSnapshot of docs) {
        const raw = docSnapshot.data() as Record<string, any>;
        if (typeof raw.syncedAt?.toMillis === "function") {
          newest = Math.max(newest, raw.syncedAt.toMillis());
        }
        const local = localById.get(docSnapshot.id) ?? null;
        const remote = toLocalRow(entity, docSnapshot.id, raw, ctx);
        const action = decideRemoteAction(local, remote as SyncRecordLike);

        try {
          if (action === "insert") {
            inserts.push({ ...remote, syncStatus: "synced", lastSyncedAt: new Date() });
          } else if (action === "update") {
            // The file already on this device stays the preferred source.
            if (entity === "attachments" && local.localUri) remote.localUri = local.localUri;
            await db
              .update(table)
              .set({ ...remote, syncStatus: "synced", lastSyncedAt: new Date() })
              .where(eq(table.id, docSnapshot.id));
            await syncOutboxRepository.settleForRecord(entity, docSnapshot.id);
            touch(local);
            touch(remote);
            result.updated++;
          } else if (action === "delete-local") {
            await db.delete(table).where(eq(table.id, docSnapshot.id));
            await syncOutboxRepository.settleForRecord(entity, docSnapshot.id);
            touch(local);
            result.deleted++;
          } else {
            result.skipped++;
          }
        } catch (error) {
          console.warn(`Pull merge failed for ${entity}/${docSnapshot.id}`, error);
          result.errors++;
        }
      }

      // One settings row per user: the local one is authoritative.
      if (entity === "settings" && inserts.length > 0) {
        const [own] = await db
          .select({ id: schema.settings.id })
          .from(schema.settings)
          .where(eq(schema.settings.userId, ctx.localOwnerId))
          .limit(1);
        result.skipped += own ? inserts.length : inserts.length - 1;
        inserts.length = own ? 0 : 1;
      }

      for (const rows of chunk(inserts, INSERT_CHUNK)) {
        try {
          await db.insert(table).values(rows);
          rows.forEach(touch);
          result.inserted += rows.length;
        } catch {
          // Isolate the faulty row(s) instead of losing the whole batch.
          for (const row of rows) {
            try {
              await db.insert(table).values(row);
              touch(row);
              result.inserted++;
            } catch (error) {
              console.warn(`Pull insert failed for ${entity}/${row.id}`, error);
              result.errors++;
            }
          }
        }
      }
    }

    // Rows that failed must stay inside the next incremental window.
    const seen = result.errors > errorsBefore ? (cursor?.seen ?? 0) : newest;
    cursors[entity] = { fullAt: since == null ? startedAt : cursor!.fullAt, seen };
    await Storage.setItem(cursorKey(ctx.userId), cursors);
  }

  result.accountIds = [...accountIds];
  result.goalIds = [...goalIds];
  return result;
}

/**
 * After a successful push, flip the local row to syncStatus=synced so the pull
 * merge "local pending wins" rule stays correct. A row edited again while the
 * push was in flight keeps its pending status. No-op for deletes.
 */
export async function markLocalSynced(entry: {
  entity: string;
  entityId: string;
  version: number;
}): Promise<void> {
  const table = TABLES[entry.entity];
  if (!table) return;
  if (await syncOutboxRepository.hasOpen(entry.entity, entry.entityId)) return;
  await db
    .update(table)
    .set({ syncStatus: "synced", lastSyncedAt: new Date() })
    .where(and(eq(table.id, entry.entityId), lte(table.version, entry.version)));
}
