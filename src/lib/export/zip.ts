/**
 * Minimal ZIP writer (stored entries, no compression) — pure and
 * dependency-free so multi-file exports can be packaged on-device
 * without a native zip library (Phase H).
 */

export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function utf8Bytes(text: string): Uint8Array {
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(text);
  }
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    bytes.push(text.charCodeAt(i) & 0xff);
  }
  return Uint8Array.from(bytes);
}

function dosDateTime(date: Date): { time: number; date: number } {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime =
    (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return { time: dosTime, date: dosDate };
}

class ByteWriter {
  private chunks: Uint8Array[] = [];
  length = 0;

  write(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.length += bytes.length;
  }

  uint16(value: number): void {
    const b = new Uint8Array(2);
    new DataView(b.buffer).setUint16(0, value, true);
    this.write(b);
  }

  uint32(value: number): void {
    const b = new Uint8Array(4);
    new DataView(b.buffer).setUint32(0, value, true);
    this.write(b);
  }

  concat(): Uint8Array {
    const out = new Uint8Array(this.length);
    let offset = 0;
    for (const chunk of this.chunks) {
      out.set(chunk, offset);
      offset += chunk.length;
    }
    return out;
  }
}

/** Creates a ZIP archive with stored (uncompressed) entries. */
export function createZip(entries: ZipEntry[], date: Date = new Date()): Uint8Array {
  const { time, date: dosDate } = dosDateTime(date);
  const writer = new ByteWriter();
  const central: Uint8Array[] = [];

  for (const entry of entries) {
    const nameBytes = utf8Bytes(entry.name);
    const crc = crc32(entry.data);
    const localOffset = writer.length;

    // Local file header
    writer.uint32(0x04034b50);
    writer.uint16(20); // version needed
    writer.uint16(0x800); // UTF-8 filename flag
    writer.uint16(0); // method: stored
    writer.uint16(time);
    writer.uint16(dosDate);
    writer.uint32(crc);
    writer.uint32(entry.data.length);
    writer.uint32(entry.data.length);
    writer.uint16(nameBytes.length);
    writer.uint16(0); // extra length
    writer.write(nameBytes);
    writer.write(entry.data);

    // Central directory record
    const record = new ByteWriter();
    record.uint32(0x02014b50);
    record.uint16(20); // version made by
    record.uint16(20); // version needed
    record.uint16(0x800);
    record.uint16(0);
    record.uint16(time);
    record.uint16(dosDate);
    record.uint32(crc);
    record.uint32(entry.data.length);
    record.uint32(entry.data.length);
    record.uint16(nameBytes.length);
    record.uint16(0); // extra
    record.uint16(0); // comment
    record.uint16(0); // disk number
    record.uint16(0); // internal attrs
    record.uint32(0); // external attrs
    record.uint32(localOffset);
    record.write(nameBytes);
    central.push(record.concat());
  }

  const centralStart = writer.length;
  for (const record of central) {
    writer.write(record);
  }
  const centralSize = writer.length - centralStart;

  // End of central directory
  writer.uint32(0x06054b50);
  writer.uint16(0);
  writer.uint16(0);
  writer.uint16(entries.length);
  writer.uint16(entries.length);
  writer.uint32(centralSize);
  writer.uint32(centralStart);
  writer.uint16(0);

  return writer.concat();
}
