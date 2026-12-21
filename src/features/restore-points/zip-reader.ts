import { crc32 } from "@/lib/export/zip";

export interface ParsedZipEntry {
  name: string;
  data: Uint8Array;
  crc: number;
  method: number;
  flags: number;
}

export interface ZipReadLimits {
  maxEntries?: number;
  maxTotalBytes?: number;
  maxEntryBytes?: number;
}

export class ZipFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipFormatError";
  }
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

function readUint16(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readUint32(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

function decodeName(bytes: Uint8Array): string {
  if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(bytes);
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += String.fromCharCode(bytes[i]);
  return out;
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  if (bytes.length < 22) throw new ZipFormatError("zip_too_small");
  const min = Math.max(0, bytes.length - 22 - 0xffff);
  for (let i = bytes.length - 22; i >= min; i--) {
    if (readUint32(bytes, i) === EOCD_SIGNATURE) return i;
  }
  throw new ZipFormatError("eocd_not_found");
}

/**
 * Pure stored-ZIP reader (method 0) with CRC verification and bounds checks.
 * Archives created by `createZip` are stored entries, so compression support
 * is intentionally unnecessary; compressed entries are rejected explicitly.
 */
export function readZipEntries(bytes: Uint8Array, limits: ZipReadLimits = {}): ParsedZipEntry[] {
  const maxEntries = limits.maxEntries ?? 512;
  const maxTotalBytes = limits.maxTotalBytes ?? 64 * 1024 * 1024;
  const maxEntryBytes = limits.maxEntryBytes ?? 32 * 1024 * 1024;

  const eocd = findEndOfCentralDirectory(bytes);
  const entryCount = readUint16(bytes, eocd + 10);
  const centralSize = readUint32(bytes, eocd + 12);
  const centralOffset = readUint32(bytes, eocd + 16);
  if (entryCount > maxEntries) throw new ZipFormatError("too_many_entries");
  if (centralOffset + centralSize > bytes.length) throw new ZipFormatError("central_out_of_bounds");

  const entries: ParsedZipEntry[] = [];
  const seen = new Set<string>();
  let total = 0;
  let cursor = centralOffset;

  for (let i = 0; i < entryCount; i++) {
    if (cursor + 46 > bytes.length) throw new ZipFormatError("central_truncated");
    if (readUint32(bytes, cursor) !== CENTRAL_SIGNATURE) {
      throw new ZipFormatError("central_signature_invalid");
    }
    const flags = readUint16(bytes, cursor + 8);
    const method = readUint16(bytes, cursor + 10);
    const expectedCrc = readUint32(bytes, cursor + 16);
    const compSize = readUint32(bytes, cursor + 20);
    const uncompSize = readUint32(bytes, cursor + 24);
    const nameLen = readUint16(bytes, cursor + 28);
    const extraLen = readUint16(bytes, cursor + 30);
    const commentLen = readUint16(bytes, cursor + 32);
    const localOffset = readUint32(bytes, cursor + 42);
    if (cursor + 46 + nameLen + extraLen + commentLen > bytes.length) {
      throw new ZipFormatError("central_record_truncated");
    }
    const name = decodeName(bytes.subarray(cursor + 46, cursor + 46 + nameLen));
    cursor += 46 + nameLen + extraLen + commentLen;

    if (!name || name.includes("..") || name.startsWith("/") || name.includes("\\")) {
      throw new ZipFormatError(`unsafe_entry_name:${name}`);
    }
    if (seen.has(name)) throw new ZipFormatError(`duplicate_entry:${name}`);
    seen.add(name);
    if (flags & 0x1) throw new ZipFormatError("encrypted_entry_unsupported");
    if (method !== 0) throw new ZipFormatError("compressed_entry_unsupported");
    if (compSize !== uncompSize) throw new ZipFormatError("size_descriptor_unsupported");
    if (compSize > maxEntryBytes) throw new ZipFormatError(`entry_too_large:${name}`);
    total += compSize;
    if (total > maxTotalBytes) throw new ZipFormatError("archive_too_large");

    if (localOffset + 30 > bytes.length) throw new ZipFormatError("local_header_out_of_bounds");
    if (readUint32(bytes, localOffset) !== LOCAL_SIGNATURE) {
      throw new ZipFormatError("local_signature_invalid");
    }
    const localNameLen = readUint16(bytes, localOffset + 26);
    const localExtraLen = readUint16(bytes, localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compSize;
    if (dataEnd > bytes.length) throw new ZipFormatError("entry_data_out_of_bounds");
    const data = bytes.slice(dataStart, dataEnd);
    const actualCrc = crc32(data);
    if (actualCrc !== expectedCrc) throw new ZipFormatError(`crc_mismatch:${name}`);

    entries.push({ name, data, crc: actualCrc, method, flags });
  }

  return entries;
}
