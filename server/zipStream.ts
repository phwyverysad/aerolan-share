import fs from 'fs';
import path from 'path';
import type { Writable } from 'stream';

// Precompute IEEE 802.3 CRC-32 lookup table
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

export function crc32Update(crc: number, chunk: Buffer): number {
  let c = crc ^ 0xffffffff;
  for (let i = 0; i < chunk.length; i++) {
    c = CRC_TABLE[(c ^ chunk[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function crc32Buffer(buf: Buffer): number {
  return crc32Update(0, buf);
}

export interface ZipEntrySource {
  archiveName: string; // POSIX relative path inside zip
  absolutePath?: string; // File on disk
  buffer?: Buffer; // In-memory buffer (useful for tests & small items)
  size: number;
  mtime: Date;
}

function toDosTimeDate(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

function writeBuffer(stream: Writable, buf: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    const ok = stream.write(buf, (err) => {
      if (err) reject(err);
    });
    if (ok) {
      resolve();
    } else {
      stream.once('drain', resolve);
    }
  });
}

/**
 * Streams a Level-0 (STORE / Zero-Compression) ZIP archive directly to `outStream`.
 * Uses Data Descriptor (General Purpose Bit 3) so files stream in a single pass
 * with zero RAM buffering and zero CPU compression overhead.
 */
export async function streamStoreZip(
  entries: ZipEntrySource[],
  outStream: Writable
): Promise<{ totalBytes: number; fileCount: number }> {
  interface CentralRecord {
    nameBuf: Buffer;
    crc: number;
    size: number;
    dosTime: number;
    dosDate: number;
    localHeaderOffset: number;
  }

  const centralRecords: CentralRecord[] = [];
  let offset = 0;

  for (const entry of entries) {
    const cleanName = entry.archiveName.replace(/\\/g, '/').replace(/^\/+/, '');
    const nameBuf = Buffer.from(cleanName, 'utf8');
    const { dosTime, dosDate } = toDosTimeDate(entry.mtime);
    const localHeaderOffset = offset;

    // Local File Header (30 bytes + filename)
    // Flags: bit 3 (0x0008 = data descriptor follows data) | bit 11 (0x0800 = UTF-8 filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // Local file header signature
    localHeader.writeUInt16LE(20, 4); // Version needed to extract (2.0)
    localHeader.writeUInt16LE(0x0808, 6); // GP bit flag (UTF-8 + Data Descriptor)
    localHeader.writeUInt16LE(0, 8); // Compression method 0 = STORE (Zero compression)
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(0, 14); // CRC-32 (in data descriptor)
    localHeader.writeUInt32LE(0, 18); // Compressed size (in data descriptor)
    localHeader.writeUInt32LE(0, 22); // Uncompressed size (in data descriptor)
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // Extra field length

    await writeBuffer(outStream, localHeader);
    await writeBuffer(outStream, nameBuf);
    offset += localHeader.length + nameBuf.length;

    let crc = 0;
    let writtenSize = 0;

    if (entry.buffer) {
      crc = crc32Update(crc, entry.buffer);
      writtenSize = entry.buffer.length;
      if (writtenSize > 0) {
        await writeBuffer(outStream, entry.buffer);
        offset += writtenSize;
      }
    } else if (entry.absolutePath) {
      const readStream = fs.createReadStream(entry.absolutePath, {
        highWaterMark: 1024 * 1024, // 1 MB high-throughput chunk buffer
      });
      for await (const chunk of readStream) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        crc = crc32Update(crc, buf);
        writtenSize += buf.length;
        await writeBuffer(outStream, buf);
        offset += buf.length;
      }
    }

    // Data Descriptor (16 bytes with optional PK\x07\x08 signature)
    const descriptor = Buffer.alloc(16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc >>> 0, 4);
    descriptor.writeUInt32LE(writtenSize >>> 0, 8);
    descriptor.writeUInt32LE(writtenSize >>> 0, 12);
    await writeBuffer(outStream, descriptor);
    offset += descriptor.length;

    centralRecords.push({
      nameBuf,
      crc,
      size: writtenSize,
      dosTime,
      dosDate,
      localHeaderOffset,
    });
  }

  const centralDirStart = offset;
  let centralDirSize = 0;

  for (const rec of centralRecords) {
    const cdHeader = Buffer.alloc(46);
    cdHeader.writeUInt32LE(0x02014b50, 0); // Central directory signature
    cdHeader.writeUInt16LE(20, 4); // Version made by
    cdHeader.writeUInt16LE(20, 6); // Version needed
    cdHeader.writeUInt16LE(0x0808, 8); // GP bit flag
    cdHeader.writeUInt16LE(0, 10); // Compression method 0 = STORE
    cdHeader.writeUInt16LE(rec.dosTime, 12);
    cdHeader.writeUInt16LE(rec.dosDate, 14);
    cdHeader.writeUInt32LE(rec.crc >>> 0, 16);
    cdHeader.writeUInt32LE(rec.size >>> 0, 20);
    cdHeader.writeUInt32LE(rec.size >>> 0, 24);
    cdHeader.writeUInt16LE(rec.nameBuf.length, 28);
    cdHeader.writeUInt16LE(0, 30); // Extra length
    cdHeader.writeUInt16LE(0, 32); // Comment length
    cdHeader.writeUInt16LE(0, 34); // Disk start
    cdHeader.writeUInt16LE(0, 36); // Internal attrs
    cdHeader.writeUInt32LE(0, 38); // External attrs
    cdHeader.writeUInt32LE(rec.localHeaderOffset >>> 0, 42);

    await writeBuffer(outStream, cdHeader);
    await writeBuffer(outStream, rec.nameBuf);
    const len = cdHeader.length + rec.nameBuf.length;
    centralDirSize += len;
    offset += len;
  }

  // End of Central Directory (22 bytes)
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4); // Disk number
  eocd.writeUInt16LE(0, 6); // Central dir start disk
  eocd.writeUInt16LE(centralRecords.length, 8);
  eocd.writeUInt16LE(centralRecords.length, 10);
  eocd.writeUInt32LE(centralDirSize >>> 0, 12);
  eocd.writeUInt32LE(centralDirStart >>> 0, 16);
  eocd.writeUInt16LE(0, 20); // Comment length

  await writeBuffer(outStream, eocd);
  offset += eocd.length;

  return { totalBytes: offset, fileCount: centralRecords.length };
}

/**
 * Recursively collects file entries from disk paths for Store ZIP streaming.
 */
export async function collectZipEntries(
  baseDir: string,
  targets: Array<{ absolutePath: string; relativePath: string }>
): Promise<ZipEntrySource[]> {
  const results: ZipEntrySource[] = [];

  async function walk(absPath: string, archivePrefix: string) {
    const stat = await fs.promises.stat(absPath);
    if (stat.isDirectory()) {
      const children = await fs.promises.readdir(absPath);
      for (const child of children) {
        if (child.startsWith('.lan-')) continue;
        await walk(path.join(absPath, child), `${archivePrefix}/${child}`);
      }
    } else if (stat.isFile()) {
      results.push({
        archiveName: archivePrefix,
        absolutePath: absPath,
        size: stat.size,
        mtime: stat.mtime,
      });
    }
  }

  for (const t of targets) {
    const name = path.basename(t.absolutePath) || path.basename(baseDir);
    await walk(t.absolutePath, name);
  }

  return results;
}
