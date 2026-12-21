import { crc32 } from "@/lib/export/zip";
import { createZip } from "@/lib/export/zip";
import {
  RESTORE_ENTITIES,
  RESTORE_ENTITY_KEYS,
  decodeUtf8,
  parseEntityFile,
  parseManifest,
  reviveEntityDates,
  validateArchive,
  validateRestoreData,
  type SnapshotManifest,
} from "./snapshot-core";
import { ZipFormatError, readZipEntries } from "./zip-reader";

export interface DecodedArchive {
  manifest: SnapshotManifest;
  records: Record<string, Record<string, any>[]>;
  warnings: string[];
}

export class ArchiveValidationError extends Error {
  errors: string[];
  constructor(errors: string[]) {
    super(errors.join(", "));
    this.name = "ArchiveValidationError";
    this.errors = errors;
  }
}

/** Encode a built snapshot (manifest + entity files) into a stored ZIP. */
export function encodeSnapshotZip(
  files: Array<{ name: string; data: Uint8Array }>,
  date: Date = new Date()
): Uint8Array {
  return createZip(files, date);
}

/**
 * Full archive decode: ZIP structure, manifest, checksums, counts, entity
 * JSON, FK references. Throws ArchiveValidationError with all issues found.
 */
export function decodeSnapshotArchive(zipBytes: Uint8Array): DecodedArchive {
  let entries;
  try {
    entries = readZipEntries(zipBytes);
  } catch (error) {
    if (error instanceof ZipFormatError) throw new ArchiveValidationError([error.message]);
    throw new ArchiveValidationError(["zip_read_failed"]);
  }
  const manifestEntry = entries.find((e) => e.name === "manifest.json");
  if (!manifestEntry) throw new ArchiveValidationError(["manifest_entry_missing"]);
  let manifest: SnapshotManifest;
  try {
    manifest = parseManifest(manifestEntry.data);
  } catch {
    throw new ArchiveValidationError(["manifest_invalid_json"]);
  }
  const validation = validateArchive(
    entries.map((e) => ({ name: e.name, data: e.data })),
    manifest
  );
  if (!validation.valid) throw new ArchiveValidationError(validation.errors);

  const records: Record<string, Record<string, any>[]> = {};
  for (const definition of RESTORE_ENTITIES) {
    const entry = entries.find((e) => e.name === definition.file);
    const raw = entry ? parseEntityFile<Record<string, any>>(entry.data) : [];
    records[definition.key] = raw.map((row) => reviveEntityDates(definition.key, row));
  }
  const scope = validateRestoreData(records);
  if (!scope.valid) throw new ArchiveValidationError(scope.errors);

  return { manifest, records, warnings: validation.warnings };
}

export interface RestoreSummary {
  mode: "replace" | "merge";
  inserted: number;
  updated: number;
  skipped: number;
  deleted: number;
  conflicts: number;
  perEntity: Record<
    string,
    { inserted: number; updated: number; skipped: number; deleted: number; conflicts: number }
  >;
}

export function emptyRestoreSummary(mode: "replace" | "merge"): RestoreSummary {
  const perEntity: RestoreSummary["perEntity"] = {};
  for (const key of RESTORE_ENTITY_KEYS) {
    perEntity[key] = { inserted: 0, updated: 0, skipped: 0, deleted: 0, conflicts: 0 };
  }
  return { mode, inserted: 0, updated: 0, skipped: 0, deleted: 0, conflicts: 0, perEntity };
}

export interface RestorePreview {
  manifest: SnapshotManifest;
  valid: boolean;
  errors: string[];
  warnings: string[];
  counts: Record<string, number>;
  totalRecords: number;
  containsPendingChanges: boolean;
  createdAt: string;
  matchesCurrentAccountIds: string[] | null;
  identityMismatch: boolean;
  schemaVersion: number;
  schemaCompatible: boolean;
}

export function previewSnapshot(
  manifest: SnapshotManifest,
  records: Record<string, any[]>,
  current: { firebaseUid?: string | null; accountIds?: string[] } = {}
): RestorePreview {
  const validation = validateRestoreData(records);
  const warnings: string[] = [];
  const counts: Record<string, number> = {};
  let totalRecords = 0;
  for (const definition of RESTORE_ENTITIES) {
    const count = records[definition.key]?.length ?? 0;
    counts[definition.key] = count;
    totalRecords += count;
  }
  const snapshotAccounts = (records.accounts ?? []).map((a) => String(a.id));
  const currentIds = new Set(current.accountIds ?? []);
  const matches = snapshotAccounts.filter((id) => currentIds.has(id));
  if (manifest.containsPendingChanges) warnings.push("contains_pending_changes");
  const identityMismatch = !!(
    current.firebaseUid &&
    manifest.user?.firebaseUid &&
    current.firebaseUid !== manifest.user.firebaseUid
  );
  if (identityMismatch) warnings.push("different_account_identity");
  const schemaCompatible =
    manifest.schemaVersion >= 1 && manifest.schemaVersion <= 9 && manifest.formatVersion === 1;
  return {
    manifest,
    valid: validation.valid && schemaCompatible,
    errors: schemaCompatible ? validation.errors : ["unsupported_snapshot_version"],
    warnings,
    counts,
    totalRecords,
    containsPendingChanges: manifest.containsPendingChanges,
    createdAt: manifest.createdAt,
    matchesCurrentAccountIds: matches.length > 0 ? matches : null,
    identityMismatch,
    schemaVersion: manifest.schemaVersion,
    schemaCompatible,
  };
}

export function checksumText(value: string): number {
  if (typeof TextEncoder !== "undefined") return crc32(new TextEncoder().encode(value));
  const bytes = new Uint8Array(value.length);
  for (let i = 0; i < value.length; i++) bytes[i] = value.charCodeAt(i) & 255;
  return crc32(bytes);
}

export function describeManifestForDisplay(manifest: SnapshotManifest): string[] {
  return manifest.entities.map((e) => `${e.key}:${e.count}`);
}

export function parseManifestFromZip(zipBytes: Uint8Array): SnapshotManifest {
  const entries = readZipEntries(zipBytes);
  const manifestEntry = entries.find((e) => e.name === "manifest.json");
  if (!manifestEntry) throw new ArchiveValidationError(["manifest_entry_missing"]);
  return parseManifest(decodeUtf8(manifestEntry.data));
}
