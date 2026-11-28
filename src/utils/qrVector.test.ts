import test from 'node:test';
import assert from 'node:assert/strict';
import { generateQrMatrix } from './qrVector';

test('generateQrMatrix produces valid square matrix with three finder patterns', () => {
  const qr = generateQrMatrix('http://192.168.1.42:3000/?qr=testtoken123');
  assert.ok(qr.size >= 25 && qr.size <= 49);
  assert.equal(qr.modules.length, qr.size);
  assert.equal(qr.modules[0].length, qr.size);

  // Top-left finder core (3x3 solid)
  assert.equal(qr.modules[3][3], true);
  // Top-right finder core
  assert.equal(qr.modules[3][qr.size - 4], true);
  // Bottom-left finder core
  assert.equal(qr.modules[qr.size - 4][3], true);
  // Top-left separator white ring
  assert.equal(qr.modules[0][7], false);
  assert.equal(qr.modules[7][0], false);
  // Dark module at (size - 8, 8)
  assert.equal(qr.modules[qr.size - 8][8], true);
});
