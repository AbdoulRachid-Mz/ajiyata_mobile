import { crc32 } from "@/lib/export/zip";

export const DEFAULT_CLOUD_CHUNK_BYTES = 256 * 1024;

const B64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const B64_LOOKUP = (() => {
  const map = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64_ALPHABET.length; i++) map[B64_ALPHABET.charCodeAt(i)] = i;
  return map;
})();

export function bytesToBase64(bytes: Uint8Array): string {
  let out = "";
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_ALPHABET[(triplet >> 18) & 63];
    out += B64_ALPHABET[(triplet >> 12) & 63];
    out += i + 1 < len ? B64_ALPHABET[(triplet >> 6) & 63] : "=";
    out += i + 2 < len ? B64_ALPHABET[triplet & 63] : "=";
  }
  return out;
}

export function base64ToBytes(input: string): Uint8Array {
  const clean = input.replace(/[\r\n\s]/g, "");
  if (clean.length % 4 !== 0) throw new Error("invalid_base64_length");
  const padding = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0;
  const outLen = (clean.length / 4) * 3 - padding;
  const out = new Uint8Array(outLen);
  let outPos = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = clean.charCodeAt(i);
    const c1 = clean.charCodeAt(i + 1);
    const c2 = clean.charCodeAt(i + 2);
    const c3 = clean.charCodeAt(i + 3);
    const v0 = c0 < 128 ? B64_LOOKUP[c0] : -1;
    const v1 = c1 < 128 ? B64_LOOKUP[c1] : -1;
    const v2 = c2 === 61 ? 0 : c2 < 128 ? B64_LOOKUP[c2] : -1;
    const v3 = c3 === 61 ? 0 : c3 < 128 ? B64_LOOKUP[c3] : -1;
    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) throw new Error("invalid_base64_char");
    const triplet = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (outPos < outLen) out[outPos++] = (triplet >> 16) & 255;
    if (outPos < outLen) out[outPos++] = (triplet >> 8) & 255;
    if (outPos < outLen) out[outPos++] = triplet & 255;
  }
  return out;
}

export interface SnapshotChunk {
  index: number;
  dataBase64: string;
  byteLength: number;
  checksum: number;
}

export function encodeSnapshotChunks(
  bytes: Uint8Array,
  chunkSize: number = DEFAULT_CLOUD_CHUNK_BYTES
): SnapshotChunk[] {
  const size = Math.max(1024, Math.floor(chunkSize));
  const chunks: SnapshotChunk[] = [];
  for (let offset = 0, index = 0; offset < bytes.length || index === 0; offset += size, index++) {
    const slice = bytes.slice(offset, Math.min(bytes.length, offset + size));
    chunks.push({
      index,
      dataBase64: bytesToBase64(slice),
      byteLength: slice.length,
      checksum: crc32(slice),
    });
    if (bytes.length === 0) break;
  }
  return chunks;
}

export interface SnapshotChunkMeta {
  index: number;
  byteLength: number;
  checksum: number;
}

export function decodeSnapshotChunks(
  chunks: Array<SnapshotChunkMeta & { dataBase64: string }>
): Uint8Array {
  if (chunks.length === 0) throw new Error("no_chunks");
  const sorted = [...chunks].sort((a, b) => a.index - b.index);
  const parts: Uint8Array[] = [];
  let total = 0;
  for (let i = 0; i < sorted.length; i++) {
    const chunk = sorted[i];
    if (chunk.index !== i) throw new Error("chunk_sequence_gap");
    const bytes = base64ToBytes(chunk.dataBase64);
    if (bytes.length !== chunk.byteLength) throw new Error(`chunk_size_mismatch:${i}`);
    if (crc32(bytes) !== chunk.checksum) throw new Error(`chunk_checksum_mismatch:${i}`);
    parts.push(bytes);
    total += bytes.length;
  }
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of parts) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

export interface CloudSnapshotMetaInput {
  id: string;
  name: string;
  description?: string | null;
  createdAt: Date;
  appVersion: string;
  buildNumber?: string | null;
  schemaVersion: number;
  formatVersion: number;
  checksum: number;
  totalRecords: number;
  totalSize: number;
  chunkCount: number;
  syncState: string;
  outboxWatermark: number;
}

export function buildCloudSnapshotMeta(input: CloudSnapshotMetaInput): Record<string, unknown> {
  return {
    id: input.id,
    name: input.name,
    description: input.description ?? null,
    createdAt: input.createdAt,
    appVersion: input.appVersion,
    buildNumber: input.buildNumber ?? null,
    schemaVersion: input.schemaVersion,
    formatVersion: input.formatVersion,
    checksum: input.checksum,
    totalRecords: input.totalRecords,
    totalSize: input.totalSize,
    chunkCount: input.chunkCount,
    syncState: input.syncState,
    outboxWatermark: input.outboxWatermark,
    status: "ready",
    format: "ajiya-restore-cloud",
  };
}

export function isCloudSnapshotComplete(
  meta: Record<string, any> | null | undefined,
  chunks: Array<Record<string, any>>
): boolean {
  if (!meta || meta.status !== "ready" || meta.format !== "ajiya-restore-cloud") return false;
  if (typeof meta.chunkCount !== "number" || meta.chunkCount < 1) return false;
  if (chunks.length !== meta.chunkCount) return false;
  const indices = new Set(chunks.map((c) => c.index));
  for (let i = 0; i < meta.chunkCount; i++) if (!indices.has(i)) return false;
  return true;
}
