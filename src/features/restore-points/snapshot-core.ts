import { crc32 } from "@/lib/export/zip";

export const RESTORE_FORMAT_VERSION = 1;
export const CURRENT_SCHEMA_VERSION = 9;
export const RESTORE_APP_NAME = "Ajiya Ta";

export interface RestoreEntityDefinition {
  key: string;
  file: string;
  table: string;
  /** FK-safe insert order. */
  order: number;
  dateFields: string[];
}

/**
 * Complete user-owned backup coverage. Device registries, auth sessions,
 * sync logs, outbox internals, caches and admin/global config are deliberately
 * excluded (see ADR in ADMIN-RESTORE-ARCHITECTURE.md).
 */
export const RESTORE_ENTITIES: RestoreEntityDefinition[] = [
  {
    key: "users",
    file: "data/users.json",
    table: "users",
    order: 10,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt"],
  },
  {
    key: "settings",
    file: "data/settings.json",
    table: "settings",
    order: 20,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt"],
  },
  {
    key: "accounts",
    file: "data/accounts.json",
    table: "accounts",
    order: 30,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt"],
  },
  {
    key: "categories",
    file: "data/categories.json",
    table: "categories",
    order: 40,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt"],
  },
  {
    key: "transactions",
    file: "data/transactions.json",
    table: "transactions",
    order: 50,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt", "date"],
  },
  {
    key: "budgets",
    file: "data/budgets.json",
    table: "budgets",
    order: 60,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt", "startDate", "endDate"],
  },
  {
    key: "saving_goals",
    file: "data/saving_goals.json",
    table: "saving_goals",
    order: 70,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt", "deadline"],
  },
  {
    key: "saving_goal_entries",
    file: "data/saving_goal_entries.json",
    table: "saving_goal_entries",
    order: 80,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt"],
  },
  {
    key: "transfers",
    file: "data/transfers.json",
    table: "transfers",
    order: 90,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt", "date", "cancelledAt"],
  },
  {
    key: "attachments",
    file: "data/attachments.json",
    table: "attachments",
    order: 100,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt"],
  },
  {
    key: "exchange_rates",
    file: "data/exchange_rates.json",
    table: "exchange_rates",
    order: 110,
    dateFields: ["createdAt", "updatedAt", "deletedAt", "lastSyncedAt"],
  },
];

export const RESTORE_ENTITY_KEYS = RESTORE_ENTITIES.map((e) => e.key);
export const RESTORE_DELETE_ORDER = [...RESTORE_ENTITIES].sort((a, b) => b.order - a.order);
export const RESTORE_INSERT_ORDER = [...RESTORE_ENTITIES].sort((a, b) => a.order - b.order);

export interface SnapshotEntityManifest {
  key: string;
  file: string;
  count: number;
  bytes: number;
  checksum: number;
}

export interface SnapshotManifest {
  format: "ajiya-restore";
  backupId: string;
  appName: string;
  createdAt: string;
  appVersion: string;
  buildNumber: string | null;
  schemaVersion: number;
  formatVersion: number;
  user: {
    userId: string | null;
    firebaseUid: string | null;
    name: string | null;
    email: string | null;
  };
  accountScope: {
    mode: "all_user_data" | "accounts";
    accountIds: string[];
  };
  entities: SnapshotEntityManifest[];
  recordCounts: Record<string, number>;
  totalRecords: number;
  totalSize: number;
  checksum: number;
  sync: {
    state: "local_only" | "pending_changes" | "fully_synced" | "unknown";
    outboxWatermark: number;
    pendingCount: number;
  };
  containsPendingChanges: boolean;
  includesAttachments: boolean;
}

export interface SnapshotFile {
  name: string;
  data: Uint8Array;
}

export interface BuildSnapshotInput {
  backupId: string;
  createdAt?: Date;
  appVersion: string;
  buildNumber?: string | number | null;
  user?: {
    userId?: string | null;
    firebaseUid?: string | null;
    name?: string | null;
    email?: string | null;
  } | null;
  accountIds?: string[];
  data: Record<string, unknown[]>;
  sync?: {
    state?: SnapshotManifest["sync"]["state"];
    outboxWatermark?: number;
    pendingCount?: number;
  };
  includesAttachments?: boolean;
}

export interface BuiltSnapshot {
  files: SnapshotFile[];
  manifest: SnapshotManifest;
  totalRecords: number;
  totalSize: number;
  checksum: number;
}

function utf8(text: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(text);
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i) & 0xff);
  return Uint8Array.from(bytes);
}

export function decodeUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

/** JSON-safe conversion with deterministic ISO dates. */
export function toSerializable(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(toSerializable);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      out[key] = toSerializable((value as Record<string, unknown>)[key]);
    }
    return out;
  }
  return value;
}

function serializeEntityRows(rows: unknown[]): {
  bytes: Uint8Array;
  count: number;
  checksum: number;
} {
  const sorted = [...rows].sort((a, b) => {
    const left = a as { id?: string };
    const right = b as { id?: string };
    return String(left.id ?? "").localeCompare(String(right.id ?? ""));
  });
  const bytes = utf8(JSON.stringify(sorted.map(toSerializable), null, 2));
  return { bytes, count: sorted.length, checksum: crc32(bytes) };
}

export function buildSnapshot(input: BuildSnapshotInput): BuiltSnapshot {
  const createdAt = input.createdAt ?? new Date();
  const files: SnapshotFile[] = [];
  const entities: SnapshotEntityManifest[] = [];
  const recordCounts: Record<string, number> = {};
  let totalRecords = 0;
  let totalSize = 0;

  for (const definition of RESTORE_ENTITIES) {
    const rows = input.data[definition.key] ?? [];
    const serialized = serializeEntityRows(rows);
    files.push({ name: definition.file, data: serialized.bytes });
    entities.push({
      key: definition.key,
      file: definition.file,
      count: serialized.count,
      bytes: serialized.bytes.length,
      checksum: serialized.checksum,
    });
    recordCounts[definition.key] = serialized.count;
    totalRecords += serialized.count;
    totalSize += serialized.bytes.length;
  }

  const checksum = crc32(
    utf8(entities.map((e) => `${e.key}:${e.count}:${e.bytes}:${e.checksum}`).join("|"))
  );
  const pendingCount = Math.max(0, input.sync?.pendingCount ?? 0);
  const syncState = input.sync?.state ?? (pendingCount > 0 ? "pending_changes" : "local_only");

  const manifest: SnapshotManifest = {
    format: "ajiya-restore",
    backupId: input.backupId,
    appName: RESTORE_APP_NAME,
    createdAt: createdAt.toISOString(),
    appVersion: input.appVersion,
    buildNumber: input.buildNumber == null ? null : String(input.buildNumber),
    schemaVersion: CURRENT_SCHEMA_VERSION,
    formatVersion: RESTORE_FORMAT_VERSION,
    user: {
      userId: input.user?.userId ?? null,
      firebaseUid: input.user?.firebaseUid ?? null,
      name: input.user?.name ?? null,
      email: input.user?.email ?? null,
    },
    accountScope: {
      mode: input.accountIds && input.accountIds.length > 0 ? "accounts" : "all_user_data",
      accountIds: input.accountIds ?? [],
    },
    entities,
    recordCounts,
    totalRecords,
    totalSize,
    checksum,
    sync: {
      state: syncState,
      outboxWatermark: Math.max(0, input.sync?.outboxWatermark ?? 0),
      pendingCount,
    },
    containsPendingChanges: syncState === "pending_changes" || pendingCount > 0,
    includesAttachments: !!input.includesAttachments,
  };

  const manifestBytes = utf8(JSON.stringify(manifest, null, 2));
  files.unshift({ name: "manifest.json", data: manifestBytes });
  totalSize += manifestBytes.length;

  return { files, manifest, totalRecords, totalSize, checksum };
}

export function snapshotFileName(backupId: string, createdAt: Date = new Date()): string {
  const stamp = createdAt.toISOString().replace(/[-:]/g, "").replace(/\..+$/, "");
  return `ajiya-restore-${stamp}-${backupId}.zip`;
}

export interface ManifestValidation {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

export function parseManifest(bytes: Uint8Array | string): SnapshotManifest {
  const text = typeof bytes === "string" ? bytes : decodeUtf8(bytes);
  return JSON.parse(text) as SnapshotManifest;
}

export function validateManifest(manifest: unknown): ManifestValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (!manifest || typeof manifest !== "object") {
    return { valid: false, errors: ["manifest_missing"], warnings };
  }
  const m = manifest as Partial<SnapshotManifest>;
  if (m.format !== "ajiya-restore") errors.push("invalid_format");
  if (m.appName !== RESTORE_APP_NAME) errors.push("invalid_app");
  if (!m.backupId || typeof m.backupId !== "string") errors.push("missing_backup_id");
  if (!m.createdAt || Number.isNaN(new Date(m.createdAt).getTime()))
    errors.push("invalid_created_at");
  if (!m.appVersion || typeof m.appVersion !== "string") errors.push("missing_app_version");
  if (!Number.isInteger(m.schemaVersion)) errors.push("missing_schema_version");
  else if ((m.schemaVersion as number) > CURRENT_SCHEMA_VERSION) {
    errors.push("schema_too_new");
  } else if ((m.schemaVersion as number) < 1) {
    errors.push("invalid_schema_version");
  }
  if (m.formatVersion !== RESTORE_FORMAT_VERSION) {
    if (!m.formatVersion) errors.push("missing_format_version");
    else errors.push("unsupported_format_version");
  }
  if (!Array.isArray(m.entities)) errors.push("missing_entities");
  if (!m.recordCounts || typeof m.recordCounts !== "object") errors.push("missing_record_counts");
  if (!m.sync || typeof m.sync !== "object") errors.push("missing_sync_state");
  if (typeof m.checksum !== "number") errors.push("missing_checksum");

  if (Array.isArray(m.entities)) {
    const present = new Set(m.entities.map((e) => e?.key));
    for (const key of RESTORE_ENTITY_KEYS) {
      if (!present.has(key)) errors.push(`missing_entity:${key}`);
    }
    for (const entity of m.entities) {
      if (!entity || typeof entity !== "object") {
        errors.push("invalid_entity_manifest");
        continue;
      }
      if (typeof entity.count !== "number" || entity.count < 0) {
        errors.push(`invalid_count:${entity.key}`);
      }
      if (typeof entity.bytes !== "number" || entity.bytes < 0) {
        errors.push(`invalid_bytes:${entity.key}`);
      }
      if (typeof entity.checksum !== "number") {
        errors.push(`invalid_checksum:${entity.key}`);
      }
    }
  }
  if (m.schemaVersion != null && (m.schemaVersion as number) < CURRENT_SCHEMA_VERSION) {
    warnings.push("older_schema_may_need_migration");
  }
  return { valid: errors.length === 0, errors, warnings };
}

export interface ArchiveEntryLike {
  name: string;
  data: Uint8Array;
}

/** Validates archive structure, per-file counts/bytes/checksums and coverage. */
export function validateArchive(
  entries: ArchiveEntryLike[],
  manifest: SnapshotManifest
): ManifestValidation {
  const base = validateManifest(manifest);
  const errors = [...base.errors];
  const warnings = [...base.warnings];
  if (!entries.some((e) => e.name === "manifest.json")) errors.push("manifest_entry_missing");
  if (new Set(entries.map((e) => e.name)).size !== entries.length) errors.push("duplicate_entries");

  const byName = new Map(entries.map((e) => [e.name, e]));
  for (const entity of manifest.entities ?? []) {
    const entry = byName.get(entity.file);
    if (!entry) {
      errors.push(`missing_file:${entity.key}`);
      continue;
    }
    if (entry.data.length !== entity.bytes) errors.push(`size_mismatch:${entity.key}`);
    if (crc32(entry.data) !== entity.checksum) errors.push(`checksum_mismatch:${entity.key}`);
    try {
      const parsed = JSON.parse(decodeUtf8(entry.data)) as unknown[];
      if (!Array.isArray(parsed)) errors.push(`invalid_rows:${entity.key}`);
      else if (parsed.length !== entity.count) errors.push(`count_mismatch:${entity.key}`);
    } catch {
      errors.push(`invalid_json:${entity.key}`);
    }
  }

  const expected = new Set(["manifest.json", ...(manifest.entities ?? []).map((e) => e.file)]);
  for (const entry of entries) {
    if (!expected.has(entry.name) && !entry.name.startsWith("attachments/")) {
      warnings.push(`unexpected_entry:${entry.name}`);
    }
    if (entry.name.startsWith("/") || entry.name.includes("..") || entry.name.includes("\\")) {
      errors.push(`unsafe_path:${entry.name}`);
    }
  }
  return { valid: errors.length === 0, errors, warnings };
}

export function parseEntityFile<T = Record<string, unknown>>(bytes: Uint8Array): T[] {
  const parsed = JSON.parse(decodeUtf8(bytes)) as unknown;
  return Array.isArray(parsed) ? (parsed as T[]) : [];
}

export function reviveEntityDates<T extends Record<string, unknown>>(entityKey: string, row: T): T {
  const definition = RESTORE_ENTITIES.find((e) => e.key === entityKey);
  if (!definition) return row;
  const out: Record<string, unknown> = { ...row };
  for (const field of definition.dateFields) {
    const value = out[field];
    if (typeof value === "string") {
      const parsed = new Date(value);
      if (!Number.isNaN(parsed.getTime())) out[field] = parsed;
    }
  }
  return out as T;
}

export interface RestoreScopeValidation {
  valid: boolean;
  errors: string[];
  accountIds: string[];
  userIds: string[];
}

/** Verifies referential integrity and account isolation before any write. */
export function validateRestoreData(data: Record<string, any[]>): RestoreScopeValidation {
  const errors: string[] = [];
  const ids = (key: string) => new Set((data[key] ?? []).map((r) => String(r.id)));
  const users = ids("users");
  const accounts = ids("accounts");
  const categories = ids("categories");
  const transactions = ids("transactions");
  const goals = ids("saving_goals");

  const requireRef = (entity: string, row: any, field: string, target: Set<string>) => {
    const value = row[field];
    if (value == null) return;
    if (!target.has(String(value))) errors.push(`${entity}.${field}:${value}`);
  };

  for (const row of data.settings ?? []) requireRef("settings", row, "userId", users);
  for (const row of data.accounts ?? []) requireRef("accounts", row, "userId", users);
  for (const row of data.categories ?? []) {
    requireRef("categories", row, "accountId", accounts);
    if (row.userId) requireRef("categories", row, "userId", users);
  }
  for (const row of data.transactions ?? []) {
    requireRef("transactions", row, "accountId", accounts);
    requireRef("transactions", row, "categoryId", categories);
  }
  for (const row of data.budgets ?? []) {
    requireRef("budgets", row, "accountId", accounts);
    requireRef("budgets", row, "categoryId", categories);
  }
  for (const row of data.saving_goals ?? []) requireRef("saving_goals", row, "accountId", accounts);
  for (const row of data.saving_goal_entries ?? []) {
    requireRef("saving_goal_entries", row, "goalId", goals);
    requireRef("saving_goal_entries", row, "accountId", accounts);
    requireRef("saving_goal_entries", row, "transactionId", transactions);
  }
  for (const row of data.transfers ?? []) {
    requireRef("transfers", row, "userId", users);
    requireRef("transfers", row, "sourceAccountId", accounts);
    requireRef("transfers", row, "destinationAccountId", accounts);
    requireRef("transfers", row, "feeTransactionId", transactions);
  }
  for (const row of data.attachments ?? []) {
    requireRef("attachments", row, "accountId", accounts);
    requireRef("attachments", row, "transactionId", transactions);
  }

  return {
    valid: errors.length === 0,
    errors,
    accountIds: [...accounts],
    userIds: [...users],
  };
}

export interface AccountScopeLike {
  accountIds?: string[] | null;
}

/**
 * Filters snapshot data to the selected accounts while always keeping the
 * profile-level rows needed to satisfy foreign keys on a fresh install.
 * Deterministic: never guesses ownership from titles/amounts/dates.
 */
export function filterSnapshotByAccountScope(
  data: Record<string, any[]>,
  accountIds: string[] | null | undefined
): Record<string, any[]> {
  const out: Record<string, any[]> = {};
  for (const key of RESTORE_ENTITY_KEYS) out[key] = data[key] ?? [];
  if (!accountIds || accountIds.length === 0) return out;

  const ids = new Set(accountIds);
  const scopedAccounts = out.accounts.filter((a) => ids.has(String(a.id)));
  const goalIds = new Set(
    out.saving_goals.filter((g) => ids.has(String(g.accountId))).map((g) => String(g.id))
  );
  return {
    ...out,
    accounts: scopedAccounts,
    categories: out.categories.filter((c) => ids.has(String(c.accountId))),
    transactions: out.transactions.filter((t) => ids.has(String(t.accountId))),
    budgets: out.budgets.filter((b) => ids.has(String(b.accountId))),
    saving_goals: out.saving_goals.filter((g) => ids.has(String(g.accountId))),
    saving_goal_entries: out.saving_goal_entries.filter(
      (e) => ids.has(String(e.accountId)) || goalIds.has(String(e.goalId))
    ),
    transfers: out.transfers.filter(
      (tr) => ids.has(String(tr.sourceAccountId)) && ids.has(String(tr.destinationAccountId))
    ),
    attachments: out.attachments.filter((a) => ids.has(String(a.accountId))),
  };
}

export interface MergePlan {
  inserts: Array<Record<string, any>>;
  updates: Array<Record<string, any>>;
  skipped: Array<Record<string, any>>;
  conflicts: Array<Record<string, any>>;
}

function timeOf(value: unknown): number {
  if (value instanceof Date) return value.getTime();
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  return 0;
}

/**
 * Deterministic merge by stable entity ID and version/updatedAt. Never uses
 * fuzzy title/amount/date matching. Newer local pending edits win and are
 * reported as conflicts.
 */
export function planMerge(
  remoteRows: Array<Record<string, any>>,
  localRows: Array<Record<string, any>>
): MergePlan {
  const localById = new Map(localRows.map((row) => [String(row.id), row]));
  const plan: MergePlan = { inserts: [], updates: [], skipped: [], conflicts: [] };

  for (const remote of remoteRows) {
    const local = localById.get(String(remote.id));
    if (!local) {
      plan.inserts.push(remote);
      continue;
    }
    const remoteVersion = Number(remote.version ?? 0);
    const localVersion = Number(local.version ?? 0);
    const remoteTime = timeOf(remote.updatedAt);
    const localTime = timeOf(local.updatedAt);
    const localPending = local.syncStatus === "pending";
    if (localPending && localTime >= remoteTime) {
      plan.conflicts.push(remote);
      continue;
    }
    if (
      remoteVersion > localVersion ||
      (remoteVersion === localVersion && remoteTime > localTime)
    ) {
      plan.updates.push(remote);
    } else {
      plan.skipped.push(remote);
    }
  }
  return plan;
}
