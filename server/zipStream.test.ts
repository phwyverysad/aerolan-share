import test from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'stream';
import { crc32Buffer, streamStoreZip } from './zipStream';

test('crc32Buffer matches standard IEEE 802.3 vector', () => {
  const vector = Buffer.from('123456789', 'ascii');
  assert.equal(crc32Buffer(vector), 0xcbf43926);
});

test('streamStoreZip outputs valid uncompressed Level-0 ZIP archive structure', async () => {
  const out = new PassThrough();
  const chunks: Buffer[] = [];
  out.on('data', (c: Buffer) => chunks.push(c));

  const payloadA = Buffer.from('Hello AeroLAN Zero-Compression ZIP', 'utf8');
  const payloadB = Buffer.from('Second file payload 12345', 'utf8');

  const summary = await streamStoreZip(
    [
      { archiveName: 'docs/hello.txt', buffer: payloadA, size: payloadA.length, mtime: new Date('2026-01-15T10:00:00Z') },
      { archiveName: 'notes.txt', buffer: payloadB, size: payloadB.length, mtime: new Date('2026-01-15T10:05:00Z') },
    ],
    out
  );
  out.end();

  const zipBuf = Buffer.concat(chunks);
  assert.equal(summary.fileCount, 2);
  assert.equal(summary.totalBytes, zipBuf.length);

  // Local file header signature PK\x03\x04
  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);
  // Compression method 0 (STORE)
  assert.equal(zipBuf.readUInt16LE(8), 0);
  // End of Central Directory signature PK\x05\x06 at tail - 22
  assert.equal(zipBuf.readUInt32LE(zipBuf.length - 22), 0x06054b50);
  // Entry count in EOCD = 2
  assert.equal(zipBuf.readUInt16LE(zipBuf.length - 12), 2);
  // Uncompressed raw payload must be present verbatim (Level 0)
  assert.ok(zipBuf.includes(payloadA));
  assert.ok(zipBuf.includes(payloadB));
});
