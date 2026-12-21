import test from "node:test";
import assert from "node:assert/strict";
import { createZip, crc32 } from "../../src/lib/export/zip.ts";
import {
  ArchiveValidationError,
  decodeSnapshotArchive,
  emptyRestoreSummary,
  encodeSnapshotZip,
  parseManifestFromZip,
  previewSnapshot,
} from "../../src/features/restore-points/restore-core.ts";
import {
  RESTORE_ENTITY_KEYS,
  buildSnapshot,
  filterSnapshotByAccountScope,
  parseEntityFile,
  planMerge,
  reviveEntityDates,
  validateArchive,
  validateManifest,
  validateRestoreData,
  type SnapshotManifest,
} from "../../src/features/restore-points/snapshot-core.ts";
import { ZipFormatError, readZipEntries } from "../../src/features/restore-points/zip-reader.ts";
import {
  base64ToBytes,
  buildCloudSnapshotMeta,
  bytesToBase64,
  decodeSnapshotChunks,
  encodeSnapshotChunks,
  isCloudSnapshotComplete,
} from "../../src/features/restore-points/cloud-chunks.ts";

const FIXED = new Date("2026-12-18T10:00:00.000Z");
const ISO = FIXED.toISOString();

function baseData(): Record<string, any[]> {
  return {
    users: [
      {
        id: "user-1",
        name: "Test User",
        email: "test@example.com",
        createdAt: FIXED,
        updatedAt: FIXED,
      },
    ],
    settings: [
      { id: "settings-1", userId: "user-1", theme: "dark", createdAt: FIXED, updatedAt: FIXED },
    ],
    accounts: [
      {
        id: "acc-1",
        userId: "user-1",
        name: "Main",
        balance: 100,
        createdAt: FIXED,
        updatedAt: FIXED,
        syncStatus: "synced",
        version: 1,
      },
      {
        id: "acc-2",
        userId: "user-1",
        name: "Savings",
        balance: 50,
        createdAt: FIXED,
        updatedAt: FIXED,
        syncStatus: "synced",
        version: 1,
      },
    ],
    categories: [
      { id: "cat-1", accountId: "acc-1", name: "Food", createdAt: FIXED, updatedAt: FIXED },
      { id: "cat-2", accountId: "acc-2", name: "Bills", createdAt: FIXED, updatedAt: FIXED },
    ],
    transactions: [
      {
        id: "tx-1",
        accountId: "acc-1",
        categoryId: "cat-1",
        title: "Lunch",
        amount: 10,
        date: FIXED,
        createdAt: FIXED,
        updatedAt: FIXED,
        syncStatus: "synced",
        version: 1,
      },
      {
        id: "tx-2",
        accountId: "acc-2",
        categoryId: "cat-2",
        title: "Bill",
        amount: 20,
        date: FIXED,
        createdAt: FIXED,
        updatedAt: FIXED,
        syncStatus: "synced",
        version: 1,
      },
    ],
    budgets: [],
    saving_goals: [
      {
        id: "goal-1",
        accountId: "acc-1",
        title: "Save",
        targetAmount: 100,
        currentAmount: 10,
        deadline: FIXED,
        createdAt: FIXED,
        updatedAt: FIXED,
      },
    ],
    saving_goal_entries: [
      {
        id: "entry-1",
        goalId: "goal-1",
        accountId: "acc-1",
        transactionId: "tx-1",
        amount: 10,
        createdAt: FIXED,
        updatedAt: FIXED,
      },
    ],
    transfers: [
      {
        id: "transfer-1",
        userId: "user-1",
        sourceAccountId: "acc-1",
        destinationAccountId: "acc-2",
        amount: 5,
        date: FIXED,
        createdAt: FIXED,
        updatedAt: FIXED,
      },
    ],
    attachments: [
      {
        id: "att-1",
        accountId: "acc-1",
        transactionId: "tx-1",
        uri: "file://receipt.jpg",
        createdAt: FIXED,
        updatedAt: FIXED,
      },
    ],
    exchange_rates: [
      {
        id: "rate-1",
        baseCurrency: "EUR",
        targetCurrency: "XOF",
        rate: 655.957,
        createdAt: FIXED,
        updatedAt: FIXED,
      },
    ],
  };
}

function buildValidSnapshot(overrides: Record<string, any> = {}) {
  return buildSnapshot({
    backupId: "rp-1",
    createdAt: FIXED,
    appVersion: "2.0.0",
    buildNumber: 2,
    user: {
      userId: "user-1",
      firebaseUid: "fb-1",
      name: "Test User",
      email: "test@example.com",
    },
    accountIds: ["acc-1", "acc-2"],
    data: baseData(),
    sync: { state: "local_only", outboxWatermark: 0, pendingCount: 0 },
    includesAttachments: true,
    ...overrides,
  });
}

function zipFor(files: Array<{ name: string; data: Uint8Array }>): Uint8Array {
  return encodeSnapshotZip(files, FIXED);
}

function findSignature(bytes: Uint8Array, signature: number): number {
  for (let i = 0; i <= bytes.length - 4; i++) {
    const value =
      (bytes[i] | (bytes[i + 1] << 8) | (bytes[i + 2] << 16) | (bytes[i + 3] << 24)) >>> 0;
    if (value === signature) return i;
  }
  return -1;
}

function replaceEntryData(
  files: Array<{ name: string; data: Uint8Array }>,
  name: string,
  data: Uint8Array
) {
  return files.map((f) => (f.name === name ? { name: f.name, data } : f));
}

test("snapshot build -> zip -> decode round trip preserves data and dates", () => {
  const built = buildValidSnapshot();
  assert.equal(built.manifest.format, "ajiya-restore");
  assert.equal(built.manifest.totalRecords, 13);
  assert.equal(built.files.length, RESTORE_ENTITY_KEYS.length + 1);
  assert.equal(validateManifest(built.manifest).valid, true);

  const zip = zipFor(built.files);
  const decoded = decodeSnapshotArchive(zip);
  assert.equal(decoded.manifest.backupId, "rp-1");
  assert.equal(decoded.manifest.user.firebaseUid, "fb-1");
  assert.equal(decoded.records.accounts.length, 2);
  assert.equal(decoded.records.transactions.length, 2);
  assert.equal(decoded.records.transactions[0].id, "tx-1");
  assert.ok(decoded.records.transactions[0].date instanceof Date);
  assert.ok(decoded.records.accounts[0].createdAt instanceof Date);
  assert.deepEqual(decoded.warnings, []);
  assert.equal(parseManifestFromZip(zip).backupId, "rp-1");
});

test("validateManifest reports schema and structural errors", () => {
  const built = buildValidSnapshot();
  assert.deepEqual(validateManifest(null), {
    valid: false,
    errors: ["manifest_missing"],
    warnings: [],
  });
  const broken = validateManifest({
    ...built.manifest,
    format: "other",
    appName: "Other",
    schemaVersion: 99,
    formatVersion: 2,
    entities: built.manifest.entities.filter((e) => e.key !== "users"),
    recordCounts: null,
    sync: null,
    checksum: "nope",
  });
  assert.equal(broken.valid, false);
  for (const expected of [
    "invalid_format",
    "invalid_app",
    "schema_too_new",
    "unsupported_format_version",
    "missing_entity:users",
    "missing_record_counts",
    "missing_sync_state",
    "missing_checksum",
  ]) {
    assert.ok(broken.errors.includes(expected), `missing error ${expected}`);
  }

  const older = validateManifest({ ...built.manifest, schemaVersion: 8 });
  assert.equal(older.valid, true);
  assert.ok(older.warnings.includes("older_schema_may_need_migration"));
});

test("validateArchive detects tampering, duplicates, unsafe paths and unexpected files", () => {
  const built = buildValidSnapshot();
  const zip = zipFor(built.files);
  const entries = readZipEntries(zip).map((e) => ({ name: e.name, data: e.data }));
  assert.equal(validateArchive(entries, built.manifest).valid, true);

  const tampered = entries.map((entry) => {
    if (entry.name !== "data/transactions.json") return entry;
    const bytes = entry.data.slice();
    bytes[bytes.length - 1] = bytes[bytes.length - 1] ^ 0xff;
    return { name: entry.name, data: bytes };
  });
  const tamperedResult = validateArchive(tampered, built.manifest);
  assert.equal(tamperedResult.valid, false);
  assert.ok(tamperedResult.errors.includes("checksum_mismatch:transactions"));

  const truncated = entries.map((entry) =>
    entry.name === "data/transactions.json"
      ? { name: entry.name, data: entry.data.slice(0, entry.data.length - 1) }
      : entry
  );
  const truncatedResult = validateArchive(truncated, built.manifest);
  assert.ok(truncatedResult.errors.includes("size_mismatch:transactions"));

  const duplicate = [...entries, entries[0]];
  assert.ok(validateArchive(duplicate, built.manifest).errors.includes("duplicate_entries"));

  const extra = [...entries, { name: "extra/notes.txt", data: new Uint8Array([1, 2, 3]) }];
  const extraResult = validateArchive(extra, built.manifest);
  assert.equal(extraResult.valid, true);
  assert.ok(extraResult.warnings.includes("unexpected_entry:extra/notes.txt"));

  const unsafe = [...entries, { name: "../evil", data: new Uint8Array([1]) }];
  assert.ok(validateArchive(unsafe, built.manifest).errors.includes("unsafe_path:../evil"));
});

test("zip reader rejects corrupt, encrypted, compressed, unsafe and oversized archives", () => {
  assert.throws(
    () => readZipEntries(new Uint8Array(4)),
    (error: unknown) => error instanceof ZipFormatError && error.message === "zip_too_small"
  );
  assert.throws(
    () => readZipEntries(new Uint8Array(64)),
    (error: unknown) => error instanceof ZipFormatError && error.message === "eocd_not_found"
  );

  const text = new TextEncoder();
  assert.throws(
    () => readZipEntries(createZip([{ name: "../evil.txt", data: text.encode("x") }], FIXED)),
    (error: unknown) =>
      error instanceof ZipFormatError && error.message.startsWith("unsafe_entry_name:")
  );
  assert.throws(
    () =>
      readZipEntries(
        createZip(
          [
            { name: "a.txt", data: text.encode("one") },
            { name: "a.txt", data: text.encode("two") },
          ],
          FIXED
        )
      ),
    (error: unknown) =>
      error instanceof ZipFormatError && error.message.startsWith("duplicate_entry:")
  );

  const valid = createZip([{ name: "a.txt", data: Uint8Array.from([65, 66, 67]) }], FIXED);
  const central = findSignature(valid, 0x02014b50);
  assert.ok(central > 0);

  const encrypted = valid.slice();
  encrypted[central + 8] = 0x01;
  assert.throws(
    () => readZipEntries(encrypted),
    (error: unknown) =>
      error instanceof ZipFormatError && error.message === "encrypted_entry_unsupported"
  );

  const compressed = valid.slice();
  compressed[central + 10] = 8;
  assert.throws(
    () => readZipEntries(compressed),
    (error: unknown) =>
      error instanceof ZipFormatError && error.message === "compressed_entry_unsupported"
  );

  const crcBad = valid.slice();
  const localNameLen = crcBad[26] | (crcBad[27] << 8);
  const dataOffset = 30 + localNameLen + (crcBad[28] | (crcBad[29] << 8));
  crcBad[dataOffset] = 0;
  assert.throws(
    () => readZipEntries(crcBad),
    (error: unknown) => error instanceof ZipFormatError && error.message === "crc_mismatch:a.txt"
  );

  assert.throws(
    () => readZipEntries(valid, { maxEntryBytes: 1 }),
    (error: unknown) => error instanceof ZipFormatError && error.message === "entry_too_large:a.txt"
  );
  assert.throws(
    () => readZipEntries(valid, { maxEntries: 0 }),
    (error: unknown) => error instanceof ZipFormatError && error.message === "too_many_entries"
  );
  assert.throws(
    () => readZipEntries(valid, { maxTotalBytes: 1 }),
    (error: unknown) => error instanceof ZipFormatError && error.message === "archive_too_large"
  );
});

test("decodeSnapshotArchive rejects malformed archives with explicit errors", () => {
  const text = new TextEncoder();
  assert.throws(
    () => decodeSnapshotArchive(new Uint8Array(4)),
    (error: unknown) =>
      error instanceof ArchiveValidationError && error.errors.includes("zip_too_small")
  );
  assert.throws(
    () =>
      decodeSnapshotArchive(
        createZip([{ name: "data/users.json", data: text.encode("[]") }], FIXED)
      ),
    (error: unknown) =>
      error instanceof ArchiveValidationError && error.errors.includes("manifest_entry_missing")
  );
  assert.throws(
    () =>
      decodeSnapshotArchive(
        createZip([{ name: "manifest.json", data: text.encode("not-json") }], FIXED)
      ),
    (error: unknown) =>
      error instanceof ArchiveValidationError && error.errors.includes("manifest_invalid_json")
  );
  assert.throws(
    () =>
      decodeSnapshotArchive(
        createZip([{ name: "../manifest.json", data: text.encode("{}") }], FIXED)
      ),
    (error: unknown) =>
      error instanceof ArchiveValidationError &&
      error.errors.some((e) => e.startsWith("unsafe_entry_name:"))
  );

  const built = buildValidSnapshot();
  const tamperedFiles = replaceEntryData(
    built.files,
    "data/transactions.json",
    (() => {
      const original = built.files.find((f) => f.name === "data/transactions.json")!.data;
      const bytes = original.slice();
      bytes[bytes.length - 1] = bytes[bytes.length - 1] ^ 0xff;
      return bytes;
    })()
  );
  assert.throws(
    () => decodeSnapshotArchive(zipFor(tamperedFiles)),
    (error: unknown) =>
      error instanceof ArchiveValidationError &&
      error.errors.includes("checksum_mismatch:transactions")
  );

  const badData = baseData();
  badData.transactions = [
    {
      id: "tx-bad",
      accountId: "missing-account",
      categoryId: "cat-1",
      title: "Bad",
      amount: 1,
      date: FIXED,
      createdAt: FIXED,
      updatedAt: FIXED,
    },
  ];
  const badBuilt = buildSnapshot({
    backupId: "rp-bad",
    createdAt: FIXED,
    appVersion: "2.0.0",
    data: badData,
  });
  assert.throws(
    () => decodeSnapshotArchive(zipFor(badBuilt.files)),
    (error: unknown) =>
      error instanceof ArchiveValidationError &&
      error.errors.includes("transactions.accountId:missing-account")
  );
});

test("filterSnapshotByAccountScope keeps referentially valid subset", () => {
  const unfiltered = filterSnapshotByAccountScope(baseData(), null);
  assert.equal(unfiltered.accounts.length, 2);
  assert.equal(unfiltered.transactions.length, 2);

  const scoped = filterSnapshotByAccountScope(baseData(), ["acc-1"]);
  assert.deepEqual(
    scoped.accounts.map((a) => a.id),
    ["acc-1"]
  );
  assert.deepEqual(
    scoped.categories.map((c) => c.id),
    ["cat-1"]
  );
  assert.deepEqual(
    scoped.transactions.map((t) => t.id),
    ["tx-1"]
  );
  assert.deepEqual(
    scoped.saving_goals.map((g) => g.id),
    ["goal-1"]
  );
  assert.deepEqual(
    scoped.saving_goal_entries.map((e) => e.id),
    ["entry-1"]
  );
  assert.deepEqual(
    scoped.attachments.map((a) => a.id),
    ["att-1"]
  );
  // Cross-account transfer is excluded when one side is outside the scope.
  assert.deepEqual(scoped.transfers, []);
  // Profile-level rows remain so foreign keys stay valid on a fresh install.
  assert.equal(scoped.users.length, 1);
  assert.equal(scoped.settings.length, 1);

  const validation = validateRestoreData(scoped);
  assert.equal(validation.valid, true, validation.errors.join(","));
  assert.deepEqual(validation.accountIds, ["acc-1"]);
});

test("reviveEntityDates converts registered fields and leaves others intact", () => {
  const row = reviveEntityDates("transactions", {
    id: "tx-1",
    date: ISO,
    createdAt: ISO,
    title: ISO,
    updatedAt: "not-a-date",
  });
  assert.ok(row.date instanceof Date);
  assert.equal(row.date.toISOString(), ISO);
  assert.ok(row.createdAt instanceof Date);
  assert.equal(row.title, ISO);
  assert.equal(row.updatedAt, "not-a-date");
  const untouched = reviveEntityDates("unknown_entity", { createdAt: ISO });
  assert.equal(untouched.createdAt, ISO);
});

test("planMerge uses IDs, version/updatedAt and reports pending conflicts", () => {
  const local = [
    {
      id: "same",
      version: 2,
      updatedAt: "2026-12-18T10:00:00.000Z",
      syncStatus: "synced",
    },
    {
      id: "pending-newer",
      version: 1,
      updatedAt: "2026-12-18T12:00:00.000Z",
      syncStatus: "pending",
    },
    {
      id: "remote-newer",
      version: 2,
      updatedAt: "2026-12-18T10:00:00.000Z",
      syncStatus: "synced",
    },
    {
      id: "local-newer",
      version: 3,
      updatedAt: "2026-12-18T12:00:00.000Z",
      syncStatus: "synced",
    },
  ];
  const remote = [
    { id: "new-row", version: 1, updatedAt: "2026-12-18T09:00:00.000Z" },
    { id: "same", version: 2, updatedAt: "2026-12-18T10:00:00.000Z" },
    { id: "pending-newer", version: 2, updatedAt: "2026-12-18T11:00:00.000Z" },
    { id: "remote-newer", version: 3, updatedAt: "2026-12-18T09:00:00.000Z" },
    { id: "local-newer", version: 2, updatedAt: "2026-12-18T13:00:00.000Z" },
  ];
  const plan = planMerge(remote, local);
  assert.deepEqual(
    plan.inserts.map((r) => r.id),
    ["new-row"]
  );
  assert.deepEqual(
    plan.updates.map((r) => r.id),
    ["remote-newer"]
  );
  assert.deepEqual(
    plan.skipped.map((r) => r.id),
    ["same", "local-newer"]
  );
  assert.deepEqual(
    plan.conflicts.map((r) => r.id),
    ["pending-newer"]
  );
});

test("planMerge updates when local is pending but remote is strictly newer", () => {
  const plan = planMerge(
    [{ id: "row", version: 2, updatedAt: "2026-12-18T12:00:00.000Z" }],
    [
      {
        id: "row",
        version: 1,
        updatedAt: "2026-12-18T10:00:00.000Z",
        syncStatus: "pending",
      },
    ]
  );
  assert.deepEqual(
    plan.updates.map((r) => r.id),
    ["row"]
  );
  assert.equal(plan.conflicts.length, 0);
});

test("previewSnapshot reports warnings, identity mismatch and schema compatibility", () => {
  const built = buildValidSnapshot();
  const records = decodeSnapshotArchive(zipFor(built.files)).records;
  const preview = previewSnapshot(built.manifest, records, {
    firebaseUid: "fb-1",
    accountIds: ["acc-1"],
  });
  assert.equal(preview.valid, true);
  assert.equal(preview.totalRecords, 13);
  assert.equal(preview.counts.transactions, 2);
  assert.deepEqual(preview.matchesCurrentAccountIds, ["acc-1"]);
  assert.equal(preview.identityMismatch, false);
  assert.equal(preview.schemaCompatible, true);
  assert.equal(preview.containsPendingChanges, false);

  const mismatch = previewSnapshot(built.manifest, records, {
    firebaseUid: "fb-other",
    accountIds: ["unknown"],
  });
  assert.equal(mismatch.identityMismatch, true);
  assert.ok(mismatch.warnings.includes("different_account_identity"));
  assert.equal(mismatch.matchesCurrentAccountIds, null);

  const pendingBuilt = buildValidSnapshot({
    sync: { state: "pending_changes", outboxWatermark: 4, pendingCount: 2 },
  });
  const pendingPreview = previewSnapshot(pendingBuilt.manifest, records);
  assert.equal(pendingPreview.containsPendingChanges, true);
  assert.ok(pendingPreview.warnings.includes("contains_pending_changes"));

  const futureManifest: SnapshotManifest = { ...built.manifest, schemaVersion: 99 };
  const future = previewSnapshot(futureManifest, records);
  assert.equal(future.valid, false);
  assert.equal(future.schemaCompatible, false);
  assert.deepEqual(future.errors, ["unsupported_snapshot_version"]);

  const invalidRecords = {
    ...records,
    transactions: [{ id: "tx-1", accountId: "missing" }],
  };
  const invalid = previewSnapshot(built.manifest, invalidRecords);
  assert.equal(invalid.valid, false);
  assert.ok(invalid.errors.includes("transactions.accountId:missing"));
});

test("parseEntityFile returns an empty array for invalid JSON shapes", () => {
  const text = new TextEncoder();
  assert.deepEqual(parseEntityFile(text.encode('{"a":1}')), []);
  assert.deepEqual(parseEntityFile(text.encode('[{"id":"1"}]')), [{ id: "1" }]);
});

test("emptyRestoreSummary initializes every entity bucket", () => {
  const summary = emptyRestoreSummary("replace");
  assert.equal(summary.mode, "replace");
  assert.equal(summary.inserted, 0);
  assert.equal(summary.updated, 0);
  assert.equal(summary.skipped, 0);
  assert.equal(summary.deleted, 0);
  assert.equal(summary.conflicts, 0);
  assert.deepEqual(Object.keys(summary.perEntity).sort(), [...RESTORE_ENTITY_KEYS].sort());
  for (const key of RESTORE_ENTITY_KEYS) {
    assert.deepEqual(summary.perEntity[key], {
      inserted: 0,
      updated: 0,
      skipped: 0,
      deleted: 0,
      conflicts: 0,
    });
  }
});

test("cloud chunk encoding supports base64 round trips and rejects invalid input", () => {
  assert.equal(bytesToBase64(new TextEncoder().encode("hello")), "aGVsbG8=");
  assert.deepEqual([...base64ToBytes("aGVsbG8=")], [...new TextEncoder().encode("hello")]);
  const samples = [
    new Uint8Array(0),
    Uint8Array.from([0]),
    Uint8Array.from([1, 2]),
    Uint8Array.from([1, 2, 3]),
    Uint8Array.from([255, 0, 128, 64, 7]),
  ];
  for (const sample of samples) {
    assert.deepEqual([...base64ToBytes(bytesToBase64(sample))], [...sample]);
  }
  assert.throws(() => base64ToBytes("abc"), /invalid_base64_length/);
  assert.throws(() => base64ToBytes("!!!!"), /invalid_base64_char/);
});

test("cloud chunks split, checksum and decode snapshots", () => {
  const data = new Uint8Array(5000);
  for (let i = 0; i < data.length; i++) data[i] = i % 251;
  const chunks = encodeSnapshotChunks(data, 1024);
  assert.equal(chunks.length, 5);
  assert.equal(chunks[0].byteLength, 1024);
  assert.equal(chunks[4].byteLength, 5000 - 4 * 1024);
  assert.equal(chunks[0].checksum, crc32(data.slice(0, 1024)));
  assert.deepEqual([...decodeSnapshotChunks(chunks)], [...data]);

  const empty = encodeSnapshotChunks(new Uint8Array(0));
  assert.equal(empty.length, 1);
  assert.equal(empty[0].byteLength, 0);
  assert.deepEqual([...decodeSnapshotChunks(empty)], []);

  assert.throws(() => decodeSnapshotChunks([]), /no_chunks/);
  assert.throws(
    () =>
      decodeSnapshotChunks([{ ...chunks[0], checksum: (chunks[0].checksum + 1) >>> 0 }, chunks[1]]),
    /chunk_checksum_mismatch:0/
  );
  assert.throws(
    () => decodeSnapshotChunks([{ ...chunks[0], byteLength: chunks[0].byteLength + 1 }]),
    /chunk_size_mismatch:0/
  );
  assert.throws(() => decodeSnapshotChunks([chunks[0], chunks[2]]), /chunk_sequence_gap/);
});

test("cloud snapshot metadata and completeness checks", () => {
  const meta = buildCloudSnapshotMeta({
    id: "rp-1",
    name: "Backup",
    description: null,
    createdAt: FIXED,
    appVersion: "2.0.0",
    buildNumber: "2",
    schemaVersion: 9,
    formatVersion: 1,
    checksum: 123,
    totalRecords: 13,
    totalSize: 999,
    chunkCount: 2,
    syncState: "local_only",
    outboxWatermark: 0,
  });
  assert.equal(meta.format, "ajiya-restore-cloud");
  assert.equal(meta.status, "ready");
  assert.equal(meta.id, "rp-1");
  assert.equal(meta.chunkCount, 2);
  assert.equal(meta.createdAt, FIXED);

  const chunks = [{ index: 0 }, { index: 1 }];
  assert.equal(isCloudSnapshotComplete(meta, chunks), true);
  assert.equal(isCloudSnapshotComplete(null, chunks), false);
  assert.equal(isCloudSnapshotComplete({ ...meta, status: "uploading" }, chunks), false);
  assert.equal(isCloudSnapshotComplete({ ...meta, format: "other" }, chunks), false);
  assert.equal(isCloudSnapshotComplete({ ...meta, chunkCount: 0 }, chunks), false);
  assert.equal(isCloudSnapshotComplete(meta, [{ index: 0 }]), false);
  assert.equal(
    isCloudSnapshotComplete({ ...meta, chunkCount: 2 }, [{ index: 0 }, { index: 0 }]),
    false
  );
  assert.equal(
    isCloudSnapshotComplete({ ...meta, chunkCount: 2 }, [{ index: 0 }, { index: 2 }]),
    false
  );
});
