import { firestore } from "@/configs/firebase/config";
import { db, expoDb } from "@/db";
import * as schema from "@/db/schema";
import {
  accounts,
  attachments,
  budgets,
  categories,
  exchangeRates,
  restorePointOperations,
  restorePoints,
  savingGoalEntries,
  savingGoals,
  settings,
  syncOutbox,
  transactions,
  transfers,
  users,
} from "@/db/schema";
import { Directory, File, Paths } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import * as Sharing from "expo-sharing";
import { Storage } from "@/lib/storage";
import { generateUUID } from "@/utils/uuid";
import { eq } from "drizzle-orm";
import { getTableColumns } from "drizzle-orm";
import {
  Timestamp,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  writeBatch,
  query,
  where,
} from "firebase/firestore";
import {
  buildCloudSnapshotMeta,
  decodeSnapshotChunks,
  encodeSnapshotChunks,
  isCloudSnapshotComplete,
} from "./cloud-chunks";
import {
  ArchiveValidationError,
  decodeSnapshotArchive,
  encodeSnapshotZip,
  previewSnapshot,
  type DecodedArchive,
  type RestorePreview,
  type RestoreSummary,
} from "./restore-core";
import {
  CURRENT_SCHEMA_VERSION,
  RESTORE_DELETE_ORDER,
  RESTORE_ENTITIES,
  RESTORE_INSERT_ORDER,
  buildSnapshot,
  filterSnapshotByAccountScope,
  planMerge,
  snapshotFileName,
  type SnapshotManifest,
} from "./snapshot-core";
import { getInstalledAppInfo } from "@/features/app-management/app-info";
import { queryClient } from "@/configs/query-client";
import { invalidateFinancialCaches } from "@/lib/query-keys";
import { refreshWidgetSnapshot } from "@/features/widgets/widget-snapshot.service";

const RESTORE_DIR_NAME = ".ajiyata";
const RESTORE_SUBDIR = "restore-points";
const STORAGE_KEY_LAST_EXPORT_URI = "ajiya_last_restore_export_uri";

export const RESTORE_KEY_TO_TABLE: Record<string, any> = {
  users: schema.users,
  settings: schema.settings,
  accounts: schema.accounts,
  categories: schema.categories,
  transactions: schema.transactions,
  budgets: schema.budgets,
  saving_goals: schema.savingGoals,
  saving_goal_entries: schema.savingGoalEntries,
  transfers: schema.transfers,
  attachments: schema.attachments,
  exchange_rates: schema.exchangeRates,
};

export const RESTORE_KEY_TO_SYNC_ENTITY: Record<string, string> = {
  users: "users",
  settings: "settings",
  accounts: "accounts",
  categories: "categories",
  transactions: "transactions",
  budgets: "budgets",
  saving_goals: "savingGoals",
  saving_goal_entries: "savingGoalEntries",
  transfers: "transfers",
  attachments: "attachments",
};

export type RestorePointRecord = typeof restorePoints.$inferSelect;

export function getRestoreDirectory(): Directory {
  return new Directory(Paths.document, RESTORE_DIR_NAME, RESTORE_SUBDIR);
}

function ensureRestoreDirectory(): Directory {
  const dir = getRestoreDirectory();
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function restoreFilePath(storageLocation: string | null): File | null {
  if (!storageLocation) return null;
  if (storageLocation.startsWith("cloud:")) return null;
  return new File(storageLocation);
}

async function logOperation(input: {
  restorePointId?: string | null;
  operation: "create" | "validate" | "import" | "restore" | "failure" | "cancel" | "delete";
  status: "started" | "success" | "failed";
  error?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await db.insert(restorePointOperations).values({
      id: generateUUID(),
      restorePointId: input.restorePointId ?? null,
      operation: input.operation,
      status: input.status,
      error: input.error ?? null,
      metadata: (input.metadata ?? {}) as any,
      createdAt: new Date(),
      completedAt: input.status === "started" ? null : new Date(),
    });
  } catch {
    // operation log is best-effort
  }
}

export interface SnapshotOwnerContext {
  userId?: string | null;
  firebaseUid?: string | null;
  accountIds?: string[] | null;
  deviceId?: string | null;
}

/** Loads all user-owned rows for a snapshot, optionally scoped to accounts. */
export async function loadSnapshotData(ctx: SnapshotOwnerContext): Promise<{
  data: Record<string, any[]>;
  owner: {
    userId: string | null;
    firebaseUid: string | null;
    name: string | null;
    email: string | null;
  };
  pendingCount: number;
  outboxWatermark: number;
  syncState: SnapshotManifest["sync"]["state"];
}> {
  const [allUsers, allSettings, allAccounts, allCategories, allTransactions] = await Promise.all([
    db.select().from(users),
    db.select().from(settings),
    db.select().from(accounts),
    db.select().from(categories),
    db.select().from(transactions),
  ]);
  const [allBudgets, allGoals, allEntries, allTransfers, allAttachments, allRates] =
    await Promise.all([
      db.select().from(budgets),
      db.select().from(savingGoals),
      db.select().from(savingGoalEntries),
      db.select().from(transfers),
      db.select().from(attachments),
      db.select().from(exchangeRates),
    ]);

  const targetUser =
    allUsers.find((u) => ctx.userId && u.id === ctx.userId) ??
    allUsers.find((u) => ctx.firebaseUid && u.firebaseUid === ctx.firebaseUid) ??
    null;
  const userId = targetUser?.id ?? ctx.userId ?? null;
  const firebaseUid = targetUser?.firebaseUid ?? ctx.firebaseUid ?? null;

  const ownerUsers = allUsers.filter(
    (u) =>
      (userId && u.id === userId) ||
      (firebaseUid && u.firebaseUid === firebaseUid) ||
      (!userId && !firebaseUid && false)
  );
  const ownerUserIds = new Set(ownerUsers.map((u) => u.id));
  const ownerAccounts = allAccounts.filter((a) => ownerUserIds.has(a.userId));
  const ownerAccountIds = new Set(ownerAccounts.map((a) => a.id));
  const ownerGoals = allGoals.filter((g) => ownerAccountIds.has(g.accountId));
  const ownerGoalIds = new Set(ownerGoals.map((g) => g.id));

  const scopedAccountIds =
    ctx.accountIds && ctx.accountIds.length > 0
      ? new Set(ctx.accountIds.filter((id) => ownerAccountIds.has(id)))
      : null;

  const data: Record<string, any[]> = {
    users: ownerUsers,
    settings: allSettings.filter((s) => ownerUserIds.has(s.userId)),
    accounts: scopedAccountIds
      ? ownerAccounts.filter((a) => scopedAccountIds.has(a.id))
      : ownerAccounts,
    categories: allCategories.filter(
      (c) =>
        (scopedAccountIds ? scopedAccountIds.has(c.accountId) : ownerAccountIds.has(c.accountId)) ||
        (c.scope === "user" && c.userId != null && ownerUserIds.has(c.userId) && !scopedAccountIds)
    ),
    transactions: allTransactions.filter((t) =>
      scopedAccountIds ? scopedAccountIds.has(t.accountId) : ownerAccountIds.has(t.accountId)
    ),
    budgets: allBudgets.filter((b) =>
      scopedAccountIds ? scopedAccountIds.has(b.accountId) : ownerAccountIds.has(b.accountId)
    ),
    saving_goals: allGoals.filter((g) =>
      scopedAccountIds ? scopedAccountIds.has(g.accountId) : ownerAccountIds.has(g.accountId)
    ),
    saving_goal_entries: allEntries.filter((e) =>
      scopedAccountIds
        ? scopedAccountIds.has(e.accountId) || ownerGoalIds.has(e.goalId)
        : ownerAccountIds.has(e.accountId) || ownerGoalIds.has(e.goalId)
    ),
    transfers: allTransfers.filter(
      (t) =>
        ownerUserIds.has(t.userId) &&
        (scopedAccountIds
          ? scopedAccountIds.has(t.sourceAccountId) || scopedAccountIds.has(t.destinationAccountId)
          : ownerAccountIds.has(t.sourceAccountId) || ownerAccountIds.has(t.destinationAccountId))
    ),
    attachments: allAttachments.filter((a) =>
      scopedAccountIds ? scopedAccountIds.has(a.accountId) : ownerAccountIds.has(a.accountId)
    ),
    exchange_rates: allRates,
  };

  let pendingCount = 0;
  let outboxWatermark = 0;
  try {
    const outboxRows = await db.select().from(syncOutbox);
    for (const row of outboxRows) {
      if (row.status !== "done") pendingCount++;
      const time = row.updatedAt?.getTime() ?? 0;
      if (time > outboxWatermark) outboxWatermark = time;
    }
  } catch {
    // outbox optional in edge cases
  }

  return {
    data,
    owner: {
      userId,
      firebaseUid,
      name: targetUser?.name ?? null,
      email: targetUser?.email ?? null,
    },
    pendingCount,
    outboxWatermark,
    syncState: pendingCount > 0 ? "pending_changes" : "local_only",
  };
}

export interface CreateRestorePointOptions extends SnapshotOwnerContext {
  name?: string | null;
  description?: string | null;
  isAutomatic?: boolean;
  parentRestorePointId?: string | null;
}

export interface BuiltRestorePoint {
  record: RestorePointRecord;
  manifest: SnapshotManifest;
  zipBytes: Uint8Array;
}

async function buildCurrentSnapshot(
  options: CreateRestorePointOptions
): Promise<{ bundle: ReturnType<typeof buildSnapshot>; zipBytes: Uint8Array; owner: any }> {
  const loaded = await loadSnapshotData(options);
  const info = getInstalledAppInfo();
  const backupId = generateUUID();
  const createdAt = new Date();
  const data = filterSnapshotByAccountScope(loaded.data, options.accountIds);
  const bundle = buildSnapshot({
    backupId,
    createdAt,
    appVersion: info.version,
    buildNumber: info.buildNumber,
    user: loaded.owner,
    accountIds: options.accountIds ?? [],
    data,
    sync: {
      state: loaded.syncState,
      outboxWatermark: loaded.outboxWatermark,
      pendingCount: loaded.pendingCount,
    },
  });
  const zipBytes = encodeSnapshotZip(bundle.files, createdAt);
  return { bundle, zipBytes, owner: loaded.owner };
}

async function insertRestorePointRow(input: {
  id: string;
  name: string;
  description?: string | null;
  type: "local" | "cloud" | "hybrid";
  status: RestorePointRecord["status"];
  userId?: string | null;
  firebaseUid?: string | null;
  deviceId?: string | null;
  manifest: SnapshotManifest;
  storageLocation?: string | null;
  cloudRevision?: string | null;
  isAutomatic?: boolean;
  parentRestorePointId?: string | null;
}): Promise<RestorePointRecord> {
  const now = new Date();
  const info = getInstalledAppInfo();
  const row: typeof restorePoints.$inferInsert = {
    id: input.id,
    name: input.name,
    description: input.description ?? null,
    type: input.type,
    status: input.status,
    userId: input.userId ?? null,
    firebaseUid: input.firebaseUid ?? null,
    installationId: null,
    deviceId: input.deviceId ?? null,
    createdAt: now,
    updatedAt: now,
    appVersion: info.version,
    buildNumber: input.manifest.buildNumber,
    schemaVersion: input.manifest.schemaVersion,
    formatVersion: input.manifest.formatVersion,
    totalRecords: input.manifest.totalRecords,
    totalSize: input.manifest.totalSize,
    checksum: String(input.manifest.checksum),
    accountsIncluded: input.manifest.accountScope.accountIds,
    entitiesIncluded: input.manifest.recordCounts,
    syncState: input.manifest.sync.state,
    outboxWatermark: input.manifest.sync.outboxWatermark,
    cloudRevision: input.cloudRevision ?? null,
    parentRestorePointId: input.parentRestorePointId ?? null,
    storageLocation: input.storageLocation ?? null,
    isAutomatic: !!input.isAutomatic,
    isProtected: false,
    lastValidationAt: now,
    validationError: null,
  };
  const [created] = await db.insert(restorePoints).values(row).returning();
  return created as RestorePointRecord;
}

export async function createLocalRestorePoint(
  options: CreateRestorePointOptions
): Promise<BuiltRestorePoint> {
  const { bundle, zipBytes } = await buildCurrentSnapshot(options);
  const manifest = bundle.manifest;
  const dir = ensureRestoreDirectory();
  const filename = snapshotFileName(manifest.backupId, new Date(manifest.createdAt));
  const file = new File(dir, filename);
  await file.write(zipBytes);
  const record = await insertRestorePointRow({
    id: manifest.backupId,
    name: options.name?.trim() || `Restore point ${new Date(manifest.createdAt).toLocaleString()}`,
    description: options.description ?? null,
    type: "local",
    status: "ready",
    userId: options.userId ?? manifest.user.userId,
    firebaseUid: options.firebaseUid ?? manifest.user.firebaseUid,
    deviceId: options.deviceId ?? null,
    manifest,
    storageLocation: file.uri,
    isAutomatic: options.isAutomatic,
    parentRestorePointId: options.parentRestorePointId,
  });
  await logOperation({
    restorePointId: record.id,
    operation: "create",
    status: "success",
    metadata: { totalRecords: manifest.totalRecords, totalSize: manifest.totalSize },
  });
  return { record, manifest, zipBytes };
}

export async function createCloudRestorePoint(
  options: CreateRestorePointOptions & { firebaseUid: string }
): Promise<BuiltRestorePoint & { chunkCount: number }> {
  const firebaseUid = options.firebaseUid;
  if (!firebaseUid || firebaseUid === "local") throw new Error("auth_required");
  const { bundle, zipBytes } = await buildCurrentSnapshot(options);
  const manifest = bundle.manifest;
  const dir = ensureRestoreDirectory();
  const filename = snapshotFileName(manifest.backupId, new Date(manifest.createdAt));
  const file = new File(dir, filename);
  await file.write(zipBytes);

  const record = await insertRestorePointRow({
    id: manifest.backupId,
    name:
      options.name?.trim() ||
      `Cloud restore point ${new Date(manifest.createdAt).toLocaleString()}`,
    description: options.description ?? null,
    type: "hybrid",
    status: "creating",
    userId: options.userId ?? manifest.user.userId,
    firebaseUid,
    deviceId: options.deviceId ?? null,
    manifest,
    storageLocation: file.uri,
    cloudRevision: manifest.backupId,
    isAutomatic: options.isAutomatic,
    parentRestorePointId: options.parentRestorePointId,
  });

  try {
    const chunks = encodeSnapshotChunks(zipBytes);
    const metaRef = doc(firestore, "users", firebaseUid, "restore_points", record.id);
    await setDoc(metaRef, {
      ...buildCloudSnapshotMeta({
        id: record.id,
        name: record.name,
        description: record.description,
        createdAt: new Date(manifest.createdAt),
        appVersion: manifest.appVersion,
        buildNumber: manifest.buildNumber,
        schemaVersion: manifest.schemaVersion,
        formatVersion: manifest.formatVersion,
        checksum: manifest.checksum,
        totalRecords: manifest.totalRecords,
        totalSize: manifest.totalSize,
        chunkCount: chunks.length,
        syncState: manifest.sync.state,
        outboxWatermark: manifest.sync.outboxWatermark,
      }),
      createdAt: Timestamp.fromDate(new Date(manifest.createdAt)),
      updatedAt: Timestamp.fromDate(new Date()),
      status: "uploading",
      ownerUid: firebaseUid,
    });

    // Upload immutable chunk docs in batches (<= 450 writes per batch).
    const chunksRef = collection(
      firestore,
      "users",
      firebaseUid,
      "restore_points",
      record.id,
      "chunks"
    );
    let batch = writeBatch(firestore);
    let inBatch = 0;
    for (const chunk of chunks) {
      const ref = doc(chunksRef, String(chunk.index));
      batch.set(ref, {
        ...chunk,
        ownerUid: firebaseUid,
        restorePointId: record.id,
      });
      inBatch++;
      if (inBatch >= 450) {
        await batch.commit();
        batch = writeBatch(firestore);
        inBatch = 0;
      }
    }
    if (inBatch > 0) await batch.commit();

    // Only mark ready after every chunk has been acknowledged.
    await setDoc(
      metaRef,
      {
        status: "ready",
        updatedAt: Timestamp.fromDate(new Date()),
      },
      { merge: true }
    );
    await db
      .update(restorePoints)
      .set({ status: "ready", updatedAt: new Date() })
      .where(eq(restorePoints.id, record.id));
    await logOperation({
      restorePointId: record.id,
      operation: "create",
      status: "success",
      metadata: { cloud: true, chunkCount: chunks.length, totalRecords: manifest.totalRecords },
    });
    const [updated] = await db.select().from(restorePoints).where(eq(restorePoints.id, record.id));
    return {
      record: (updated ?? record) as RestorePointRecord,
      manifest,
      zipBytes,
      chunkCount: chunks.length,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db
      .update(restorePoints)
      .set({ status: "failed", validationError: message, updatedAt: new Date() })
      .where(eq(restorePoints.id, record.id));
    await logOperation({
      restorePointId: record.id,
      operation: "failure",
      status: "failed",
      error: message,
      metadata: { cloud: true },
    });
    throw error;
  }
}

export async function listRestorePoints(): Promise<RestorePointRecord[]> {
  try {
    const rows = (await db
      .select()
      .from(restorePoints)
      .orderBy(restorePoints.createdAt)) as RestorePointRecord[];
    return [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  } catch {
    return [];
  }
}

export async function getRestorePoint(id: string): Promise<RestorePointRecord | null> {
  const [row] = (await db
    .select()
    .from(restorePoints)
    .where(eq(restorePoints.id, id))) as RestorePointRecord[];
  return row ?? null;
}

export async function deleteRestorePoint(id: string): Promise<void> {
  const record = await getRestorePoint(id);
  if (!record) return;
  const file = restoreFilePath(record.storageLocation);
  try {
    if (file?.exists) file.delete();
  } catch {
    // file may be in a revoked external directory
  }
  await db.delete(restorePoints).where(eq(restorePoints.id, id));
  await logOperation({
    restorePointId: id,
    operation: "delete",
    status: "success",
  });
}

export async function exportRestorePoint(id: string): Promise<{ uri: string; shared: boolean }> {
  const record = await getRestorePoint(id);
  if (!record) throw new Error("restore_point_not_found");
  const file = restoreFilePath(record.storageLocation);
  if (!file || !file.exists) throw new Error("restore_file_missing");
  const available = await Sharing.isAvailableAsync();
  if (available) {
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/zip",
      dialogTitle: "Ajiya Ta",
    });
    await Storage.setItem(STORAGE_KEY_LAST_EXPORT_URI, file.uri);
    return { uri: file.uri, shared: true };
  }
  await Storage.setItem(STORAGE_KEY_LAST_EXPORT_URI, file.uri);
  return { uri: file.uri, shared: false };
}

export interface ImportedRestorePoint {
  record: RestorePointRecord;
  archive: DecodedArchive;
  preview: RestorePreview;
}

/**
 * Imports a user-picked ZIP archive after full validation. Nothing is
 * restored automatically: the archive is registered and returned with a
 * preview for explicit confirmation.
 */
export async function importRestorePointFromFile(options?: {
  name?: string | null;
  userId?: string | null;
  firebaseUid?: string | null;
  deviceId?: string | null;
}): Promise<ImportedRestorePoint | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ["application/zip", "application/x-zip-compressed", "*/*"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  const sourceFile = new File(asset.uri);
  const bytes = await sourceFile.bytes();
  return importRestorePointBytes(bytes, {
    name: options?.name ?? asset.name?.replace(/\.zip$/i, "") ?? null,
    userId: options?.userId,
    firebaseUid: options?.firebaseUid,
    deviceId: options?.deviceId,
  });
}

export async function importRestorePointBytes(
  zipBytes: Uint8Array,
  options?: {
    name?: string | null;
    userId?: string | null;
    firebaseUid?: string | null;
    deviceId?: string | null;
  }
): Promise<ImportedRestorePoint> {
  let archive: DecodedArchive;
  try {
    archive = decodeSnapshotArchive(zipBytes);
  } catch (error) {
    const message = error instanceof Error ? error.message : "invalid_archive";
    await logOperation({
      operation: "import",
      status: "failed",
      error: message,
    });
    throw error;
  }
  const info = getInstalledAppInfo();
  const manifest = archive.manifest;
  const dir = ensureRestoreDirectory();
  const filename = snapshotFileName(manifest.backupId, new Date(manifest.createdAt));
  const file = new File(dir, filename);
  await file.write(zipBytes);

  const existing = await getRestorePoint(manifest.backupId);
  let record: RestorePointRecord;
  if (existing) {
    record = existing;
    await db
      .update(restorePoints)
      .set({
        storageLocation: file.uri,
        status: "ready",
        lastValidationAt: new Date(),
        validationError: null,
        updatedAt: new Date(),
      })
      .where(eq(restorePoints.id, existing.id));
    record = (await getRestorePoint(existing.id)) ?? record;
  } else {
    record = await insertRestorePointRow({
      id: manifest.backupId,
      name: options?.name?.trim() || `Imported ${new Date(manifest.createdAt).toLocaleString()}`,
      description: `Imported archive (${info.version})`,
      type: "local",
      status: "ready",
      userId: options?.userId ?? manifest.user.userId,
      firebaseUid: options?.firebaseUid ?? manifest.user.firebaseUid,
      deviceId: options?.deviceId ?? null,
      manifest,
      storageLocation: file.uri,
    });
  }
  await logOperation({
    restorePointId: record.id,
    operation: "import",
    status: "success",
    metadata: { totalRecords: manifest.totalRecords, checksum: manifest.checksum },
  });

  const loaded = await loadSnapshotData({
    userId: options?.userId,
    firebaseUid: options?.firebaseUid ?? manifest.user.firebaseUid,
  });
  const currentAccountIds = (loaded.data.accounts ?? []).map((a) => String(a.id));
  const preview = previewSnapshot(manifest, archive.records, {
    firebaseUid: options?.firebaseUid ?? null,
    accountIds: currentAccountIds,
  });
  return { record, archive, preview };
}

export async function listCloudRestorePoints(
  firebaseUid: string
): Promise<Array<Record<string, any> & { id: string }>> {
  if (!firebaseUid || firebaseUid === "local") return [];
  try {
    // The rules only allow a list that is limited to the owner's documents.
    const snap = await getDocs(
      query(
        collection(firestore, "users", firebaseUid, "restore_points"),
        where("ownerUid", "==", firebaseUid)
      )
    );
    return snap.docs.map((d) => ({ ...(d.data() as Record<string, any>), id: d.id }));
  } catch (error) {
    console.warn("Cloud restore points could not be listed:", error);
    return [];
  }
}

export async function downloadCloudRestorePoint(
  firebaseUid: string,
  restorePointId: string
): Promise<{ meta: Record<string, any>; zipBytes: Uint8Array; archive: DecodedArchive }> {
  const metaSnap = await getDoc(
    doc(firestore, "users", firebaseUid, "restore_points", restorePointId)
  );
  if (!metaSnap.exists()) throw new Error("cloud_restore_point_not_found");
  const meta = metaSnap.data() as Record<string, any>;
  const chunksSnap = await getDocs(
    collection(firestore, "users", firebaseUid, "restore_points", restorePointId, "chunks")
  );
  const chunks = chunksSnap.docs.map((d) => ({ ...(d.data() as any), id: d.id }));
  if (!isCloudSnapshotComplete(meta, chunks)) throw new Error("cloud_snapshot_incomplete");
  const zipBytes = decodeSnapshotChunks(chunks);
  const archive = decodeSnapshotArchive(zipBytes);
  return { meta, zipBytes, archive };
}

export async function downloadAndRegisterCloudRestorePoint(
  firebaseUid: string,
  restorePointId: string,
  owner?: { userId?: string | null; deviceId?: string | null }
): Promise<ImportedRestorePoint> {
  const { meta, zipBytes } = await downloadCloudRestorePoint(firebaseUid, restorePointId);
  const imported = await importRestorePointBytes(zipBytes, {
    name: meta.name ?? null,
    userId: owner?.userId ?? null,
    firebaseUid,
    deviceId: owner?.deviceId ?? null,
  });
  await db
    .update(restorePoints)
    .set({ type: "hybrid", cloudRevision: restorePointId, updatedAt: new Date() })
    .where(eq(restorePoints.id, imported.record.id));
  const record = (await getRestorePoint(imported.record.id)) ?? imported.record;
  return { ...imported, record };
}

// ---------------------------------------------------------------------------
// Transactional apply (raw sync SQLite transaction via expo-sqlite)
// ---------------------------------------------------------------------------

type ColumnMeta = { name: string; dataType: string };

function tableColumnsFor(key: string): ColumnMeta[] {
  const table = RESTORE_KEY_TO_TABLE[key];
  if (!table) return [];
  const cols = getTableColumns(table) as Record<string, any>;
  return Object.values(cols).map((col) => ({
    name: col.name as string,
    dataType: col.dataType as string,
  }));
}

function toSqlValue(value: unknown, dataType: string): any {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return Math.floor(value.getTime() / 1000);
  if (dataType === "date") {
    if (typeof value === "number") return Math.floor(value / 1000);
    if (typeof value === "string") {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? null : Math.floor(parsed.getTime() / 1000);
    }
    return null;
  }
  if (dataType === "boolean") return value ? 1 : 0;
  if (dataType === "json" || typeof value === "object") {
    if (typeof value === "string") {
      try {
        JSON.parse(value);
        return value;
      } catch {
        return JSON.stringify(value);
      }
    }
    return JSON.stringify(value);
  }
  return value;
}

function quoteIdent(name: string): string {
  return "`" + name.replace(/`/g, "``") + "`";
}

function buildInsertSql(
  key: string,
  row: Record<string, any>
): { sql: string; params: any[] } | null {
  if (!RESTORE_KEY_TO_TABLE[key]) return null;
  const present = tableColumnsFor(key).filter((col) => {
    const camel = Object.keys(row).find((k) => camelToSnake(k) === col.name);
    return camel !== undefined && row[camel] !== undefined;
  });
  if (!present.some((c) => c.name === "id")) return null;
  const names = present.map((c) => c.name);
  const params = present.map((c) => {
    const camel = Object.keys(row).find((k) => camelToSnake(k) === c.name)!;
    return toSqlValue(row[camel], c.dataType);
  });
  return {
    sql: `INSERT INTO ${quoteIdent(tableNameFor(key))} (${names
      .map(quoteIdent)
      .join(", ")}) VALUES (${names.map(() => "?").join(", ")})`,
    params,
  };
}

function camelToSnake(value: string): string {
  return value.replace(/[A-Z]/g, (m) => "_" + m.toLowerCase());
}

function tableNameFor(key: string): string {
  return RESTORE_ENTITIES.find((entity) => entity.key === key)?.table ?? key;
}

function buildUpdateSql(
  key: string,
  row: Record<string, any>
): { sql: string; params: any[] } | null {
  const table = RESTORE_KEY_TO_TABLE[key];
  if (!table) return null;
  const columns = tableColumnsFor(key).filter((col) => col.name !== "id");
  const present = columns.filter((col) => {
    const camel = Object.keys(row).find((k) => camelToSnake(k) === col.name);
    return camel !== undefined && row[camel] !== undefined;
  });
  if (present.length === 0) return null;
  const names = present.map((c) => c.name);
  const params = present.map((c) => {
    const camel = Object.keys(row).find((k) => camelToSnake(k) === c.name)!;
    return toSqlValue(row[camel], c.dataType);
  });
  params.push(String(row.id));
  return {
    sql: `UPDATE ${quoteIdent(tableNameFor(key))} SET ${names
      .map((n) => `${quoteIdent(n)} = ?`)
      .join(", ")} WHERE id = ?`,
    params,
  };
}

function insertRowSync(key: string, row: Record<string, any>): void {
  const built = buildInsertSql(key, row);
  if (!built) return;
  expoDb.runSync(built.sql, built.params);
}

function updateRowSync(key: string, row: Record<string, any>): void {
  const built = buildUpdateSql(key, row);
  if (!built) return;
  expoDb.runSync(built.sql, built.params);
}

function applyReplaceInTransaction(
  archive: DecodedArchive,
  accountIds: string[] | null
): RestoreSummary {
  const summary: RestoreSummary = {
    mode: "replace",
    inserted: 0,
    updated: 0,
    skipped: 0,
    deleted: 0,
    conflicts: 0,
    perEntity: {},
  };
  for (const def of RESTORE_ENTITIES) {
    summary.perEntity[def.key] = { inserted: 0, updated: 0, skipped: 0, deleted: 0, conflicts: 0 };
  }
  const scopedIds = accountIds && accountIds.length > 0 ? new Set(accountIds) : null;
  const data = filterSnapshotByAccountScope(archive.records, accountIds);

  expoDb.withTransactionSync(() => {
    const deletedIdsByEntity: Record<string, Set<string>> = {};
    const track = (key: string, rows: any[]) => {
      if (!deletedIdsByEntity[key]) deletedIdsByEntity[key] = new Set();
      for (const r of rows) deletedIdsByEntity[key].add(String(r.id));
    };

    if (!scopedIds) {
      // Full replace: delete children first, then parents.
      for (const def of RESTORE_DELETE_ORDER) {
        const table = RESTORE_KEY_TO_TABLE[def.key];
        if (!table) continue;
        const existing = expoDb.getAllSync(
          `SELECT id FROM ${quoteIdent(tableNameFor(def.key))}`
        ) as Array<{ id: string }>;
        track(def.key, existing);
        const res = expoDb.runSync(`DELETE FROM ${quoteIdent(tableNameFor(def.key))}`);
        const deleted = (res as any)?.changes ?? existing.length;
        summary.perEntity[def.key].deleted = deleted;
        summary.deleted += deleted;
      }
      // Clear outbox so stale mutations cannot resurrect pre-restore rows.
      expoDb.runSync("DELETE FROM sync_outbox");
    } else {
      // Account-scoped replace: remove dependent rows + selected accounts.
      const inList = [...scopedIds];
      const placeholders = inList.map(() => "?").join(", ");
      const goalRows = expoDb.getAllSync(
        `SELECT id FROM ${quoteIdent(tableNameFor("saving_goals"))} WHERE account_id IN (${placeholders})`,
        inList
      ) as Array<{ id: string }>;
      const goalIds = goalRows.map((g) => g.id);
      const goalph = goalIds.length > 0 ? goalIds.map(() => "?").join(", ") : null;

      const del = (key: string, whereSql: string, params: any[]) => {
        const existing = expoDb.getAllSync(
          `SELECT id FROM ${quoteIdent(tableNameFor(key))} WHERE ${whereSql}`,
          params
        ) as Array<{ id: string }>;
        track(key, existing);
        if (existing.length > 0) {
          expoDb.runSync(`DELETE FROM ${quoteIdent(tableNameFor(key))} WHERE ${whereSql}`, params);
        }
        summary.perEntity[key].deleted += existing.length;
        summary.deleted += existing.length;
      };

      del("attachments", `account_id IN (${placeholders})`, inList);
      del(
        "transfers",
        `source_account_id IN (${placeholders}) OR destination_account_id IN (${placeholders})`,
        [...inList, ...inList]
      );
      if (goalIds.length > 0 && goalph) {
        del("saving_goal_entries", `account_id IN (${placeholders}) OR goal_id IN (${goalph})`, [
          ...inList,
          ...goalIds,
        ]);
      } else {
        del("saving_goal_entries", `account_id IN (${placeholders})`, inList);
      }
      del("saving_goals", `account_id IN (${placeholders})`, inList);
      del("budgets", `account_id IN (${placeholders})`, inList);
      del("transactions", `account_id IN (${placeholders})`, inList);
      del("categories", `account_id IN (${placeholders})`, inList);
      del("accounts", `id IN (${placeholders})`, inList);

      // Remove stale outbox entries for deleted local rows only.
      for (const [key, ids] of Object.entries(deletedIdsByEntity)) {
        const syncEntity = RESTORE_KEY_TO_SYNC_ENTITY[key];
        if (!syncEntity || ids.size === 0) continue;
        for (const id of ids) {
          expoDb.runSync("DELETE FROM sync_outbox WHERE entity = ? AND entity_id = ?", [
            syncEntity,
            id,
          ]);
        }
      }
    }

    // Insert parent-first. For account-scoped restore, users/settings rows are
    // kept (only insert if not already present).
    for (const def of RESTORE_INSERT_ORDER) {
      const key = def.key;
      if (scopedIds && (key === "users" || key === "settings")) continue;
      const rows = data[key] ?? [];
      for (const row of rows) {
        insertRowSync(key, row);
        summary.perEntity[key].inserted++;
        summary.inserted++;
      }
    }
  });
  return summary;
}

function applyMergeInTransaction(archive: DecodedArchive): RestoreSummary {
  const summary: RestoreSummary = {
    mode: "merge",
    inserted: 0,
    updated: 0,
    skipped: 0,
    deleted: 0,
    conflicts: 0,
    perEntity: {},
  };
  for (const def of RESTORE_ENTITIES) {
    summary.perEntity[def.key] = { inserted: 0, updated: 0, skipped: 0, deleted: 0, conflicts: 0 };
  }
  // Merge parent-first so foreign keys exist for newly inserted children.
  expoDb.withTransactionSync(() => {
    for (const def of RESTORE_INSERT_ORDER) {
      const key = def.key;
      const remoteRows = archive.records[key] ?? [];
      if (remoteRows.length === 0) continue;
      const table = RESTORE_KEY_TO_TABLE[key];
      if (!table) continue;
      // Read current rows as raw objects using snake_case -> camelCase map.
      const cols = tableColumnsFor(key);
      const rawRows = expoDb.getAllSync(`SELECT * FROM ${quoteIdent(tableNameFor(key))}`) as Array<
        Record<string, any>
      >;
      const localRows = rawRows.map((raw) => {
        const out: Record<string, any> = {};
        for (const col of cols) {
          const camel = col.name.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
          let value = raw[col.name];
          if (value != null && col.dataType === "date") {
            value = typeof value === "number" ? new Date(value * 1000) : new Date(value);
          } else if (value != null && col.dataType === "boolean") {
            value = value === 1 || value === true;
          } else if (
            typeof value === "string" &&
            (value.startsWith("{") || value.startsWith("["))
          ) {
            try {
              value = JSON.parse(value);
            } catch {
              // keep raw string
            }
          }
          out[camel] = value;
          out[col.name] = value;
        }
        return out;
      });
      const plan = planMerge(remoteRows, localRows);
      for (const row of plan.inserts) {
        insertRowSync(key, row);
        summary.perEntity[key].inserted++;
        summary.inserted++;
      }
      for (const row of plan.updates) {
        updateRowSync(key, row);
        summary.perEntity[key].updated++;
        summary.updated++;
      }
      summary.perEntity[key].skipped += plan.skipped.length;
      summary.skipped += plan.skipped.length;
      summary.perEntity[key].conflicts = plan.conflicts.length;
      summary.conflicts += plan.conflicts.length;
    }
  });
  return summary;
}

export interface RestoreExecutionResult {
  summary: RestoreSummary;
  safetyRestorePoint: RestorePointRecord | null;
  preview: RestorePreview;
}

export async function restoreFromRestorePoint(input: {
  id: string;
  mode: "replace" | "merge";
  userId?: string | null;
  firebaseUid?: string | null;
  deviceId?: string | null;
  createSafetySnapshot?: boolean;
}): Promise<RestoreExecutionResult> {
  const record = await getRestorePoint(input.id);
  if (!record) throw new Error("restore_point_not_found");
  const file = restoreFilePath(record.storageLocation);
  let archive: DecodedArchive;

  if ((!file || !file.exists) && record.type !== "local" && input.firebaseUid) {
    const downloaded = await downloadAndRegisterCloudRestorePoint(input.firebaseUid, record.id, {
      userId: input.userId,
      deviceId: input.deviceId,
    });
    archive = downloaded.archive;
  } else {
    if (!file || !file.exists) throw new Error("restore_file_missing");
    const bytes = await file.bytes();
    archive = decodeSnapshotArchive(bytes);
  }

  const current = await loadSnapshotData({
    userId: input.userId,
    firebaseUid: input.firebaseUid ?? record.firebaseUid,
  });
  const preview = previewSnapshot(archive.manifest, archive.records, {
    firebaseUid: input.firebaseUid ?? null,
    accountIds: (current.data.accounts ?? []).map((a) => String(a.id)),
  });
  if (!preview.valid) throw new ArchiveValidationError(preview.errors);

  await db
    .update(restorePoints)
    .set({ status: "validating", updatedAt: new Date() })
    .where(eq(restorePoints.id, record.id));

  let safetyRestorePoint: RestorePointRecord | null = null;
  const shouldSafety = input.mode === "replace" && input.createSafetySnapshot !== false;
  if (shouldSafety) {
    try {
      const safety = await createLocalRestorePoint({
        name: `Safety snapshot before restoring "${record.name}"`,
        description: "Automatic restore point created before a replace restore",
        userId: input.userId ?? record.userId,
        firebaseUid: input.firebaseUid ?? record.firebaseUid,
        deviceId: input.deviceId ?? record.deviceId,
        isAutomatic: true,
        parentRestorePointId: record.id,
      });
      safetyRestorePoint = safety.record;
    } catch (error) {
      // If we cannot create a safety snapshot, still allow merge; for replace
      // we proceed only because archive was validated, but log warning.
      console.warn("Safety snapshot creation failed", error);
    }
  }

  await db
    .update(restorePoints)
    .set({ status: "restoring", updatedAt: new Date() })
    .where(eq(restorePoints.id, record.id));

  try {
    const accountScopeIds =
      archive.manifest.accountScope.mode === "accounts" &&
      archive.manifest.accountScope.accountIds.length > 0
        ? archive.manifest.accountScope.accountIds
        : null;

    const summary =
      input.mode === "replace"
        ? applyReplaceInTransaction(archive, accountScopeIds)
        : applyMergeInTransaction(archive);

    await db
      .update(restorePoints)
      .set({
        status: "ready",
        lastValidationAt: new Date(),
        validationError: null,
        updatedAt: new Date(),
      })
      .where(eq(restorePoints.id, record.id));
    await logOperation({
      restorePointId: record.id,
      operation: "restore",
      status: "success",
      metadata: {
        mode: input.mode,
        inserted: summary.inserted,
        updated: summary.updated,
        skipped: summary.skipped,
        deleted: summary.deleted,
        conflicts: summary.conflicts,
        safetyRestorePointId: safetyRestorePoint?.id ?? null,
      },
    });

    // The restore writes SQLite directly, so React Query caches are not
    // invalidated automatically: refresh the account-scoped caches (which
    // also schedules the widget snapshot rebuild) and the native widgets.
    await invalidateFinancialCaches(queryClient, null, null);
    await refreshWidgetSnapshot();

    return { summary, safetyRestorePoint, preview };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await db
      .update(restorePoints)
      .set({ status: "ready", validationError: message, updatedAt: new Date() })
      .where(eq(restorePoints.id, record.id));
    await logOperation({
      restorePointId: record.id,
      operation: "failure",
      status: "failed",
      error: message,
      metadata: { mode: input.mode },
    });
    throw error;
  }
}

export async function validateRestorePointIntegrity(id: string): Promise<{
  valid: boolean;
  errors: string[];
  warnings: string[];
}> {
  const record = await getRestorePoint(id);
  if (!record) return { valid: false, errors: ["not_found"], warnings: [] };
  const file = restoreFilePath(record.storageLocation);
  if (!file || !file.exists) {
    await db
      .update(restorePoints)
      .set({ status: "incomplete", updatedAt: new Date(), validationError: "file_missing" })
      .where(eq(restorePoints.id, id));
    return { valid: false, errors: ["file_missing"], warnings: [] };
  }
  try {
    const bytes = await file.bytes();
    const decoded = decodeSnapshotArchive(bytes);
    await db
      .update(restorePoints)
      .set({ status: "ready", lastValidationAt: new Date(), validationError: null })
      .where(eq(restorePoints.id, id));
    await logOperation({
      restorePointId: id,
      operation: "validate",
      status: "success",
      metadata: { warnings: decoded.warnings },
    });
    return { valid: true, errors: [], warnings: decoded.warnings };
  } catch (error) {
    const errors =
      error instanceof ArchiveValidationError
        ? error.errors
        : [error instanceof Error ? error.message : "invalid_archive"];
    await db
      .update(restorePoints)
      .set({
        status: "corrupted",
        validationError: errors.join(", "),
        updatedAt: new Date(),
      })
      .where(eq(restorePoints.id, id));
    await logOperation({
      restorePointId: id,
      operation: "validate",
      status: "failed",
      error: errors.join(", "),
    });
    return { valid: false, errors, warnings: [] };
  }
}

export interface RecoveryCandidate {
  kind: "unregistered_file" | "incomplete_registry" | "last_export";
  name: string;
  uri: string;
  size: number | null;
}

/**
 * First-launch / startup detection of recoverable snapshots. It only inspects
 * the app-private restore folder, the registry, and the last exported local
 * URI. It NEVER auto-restores or overwrites local data.
 */
export async function detectRecoveryCandidates(): Promise<RecoveryCandidate[]> {
  const candidates: RecoveryCandidate[] = [];
  try {
    const records = await listRestorePoints();
    const knownUris = new Set(
      records
        .map((r) => r.storageLocation)
        .filter((loc): loc is string => !!loc && !loc.startsWith("cloud:"))
    );
    for (const record of records) {
      if (
        record.status === "incomplete" ||
        record.status === "creating" ||
        record.status === "failed"
      ) {
        candidates.push({
          kind: "incomplete_registry",
          name: record.name,
          uri: record.id,
          size: record.totalSize,
        });
      }
    }
    const dir = getRestoreDirectory();
    if (dir.exists) {
      const entries = dir.list();
      for (const entry of entries) {
        if (!(entry instanceof File)) continue;
        if (!entry.name.toLowerCase().endsWith(".zip")) continue;
        if (knownUris.has(entry.uri)) continue;
        candidates.push({
          kind: "unregistered_file",
          name: entry.name,
          uri: entry.uri,
          size: entry.size ?? null,
        });
      }
    }
    const lastExport = await Storage.getItem<string>(STORAGE_KEY_LAST_EXPORT_URI);
    if (lastExport && !knownUris.has(lastExport)) {
      try {
        const file = new File(lastExport);
        if (file.exists) {
          candidates.push({
            kind: "last_export",
            name: file.name,
            uri: lastExport,
            size: file.size ?? null,
          });
        }
      } catch {
        // external URI no longer accessible
      }
    }
  } catch (error) {
    console.warn("Recovery candidate detection failed", error);
  }
  return candidates;
}

export async function importRecoveryCandidate(
  candidate: RecoveryCandidate,
  owner?: { userId?: string | null; firebaseUid?: string | null; deviceId?: string | null }
): Promise<ImportedRestorePoint | null> {
  if (candidate.kind === "incomplete_registry") {
    // Never applies the data automatically: only re-validates the registry
    // entry and returns it with a preview for explicit user confirmation.
    const record = await getRestorePoint(candidate.uri);
    if (!record) return null;
    const file = restoreFilePath(record.storageLocation);
    if (!file || !file.exists) return null;
    const archive = decodeSnapshotArchive(await file.bytes());
    const loaded = await loadSnapshotData({
      userId: owner?.userId,
      firebaseUid: owner?.firebaseUid,
    });
    return {
      record,
      archive,
      preview: previewSnapshot(archive.manifest, archive.records, {
        firebaseUid: owner?.firebaseUid ?? null,
        accountIds: (loaded.data.accounts ?? []).map((a) => String(a.id)),
      }),
    };
  }
  const file = new File(candidate.uri);
  if (!file.exists) return null;
  const bytes = await file.bytes();
  return importRestorePointBytes(bytes, {
    name: candidate.name.replace(/\.zip$/i, ""),
    userId: owner?.userId,
    firebaseUid: owner?.firebaseUid,
    deviceId: owner?.deviceId,
  });
}

void CURRENT_SCHEMA_VERSION;
