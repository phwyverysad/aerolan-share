import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'path';
import {
  PathTraversalError,
  normalizeRelativePath,
  resolveSafePath,
  sanitizeEntryName,
} from './pathSafety';

const ROOT = path.resolve('/tmp/aerolan-test-vault');

test('resolveSafePath resolves nested files inside root', () => {
  const res = resolveSafePath(ROOT, 'photos/2026/shot.png');
  assert.equal(res.relativePath, 'photos/2026/shot.png');
  assert.equal(res.absolutePath, path.join(ROOT, 'photos', '2026', 'shot.png'));
});

test('resolveSafePath normalizes leading slashes and backslashes', () => {
  assert.equal(normalizeRelativePath('///docs\\report.pdf'), 'docs/report.pdf');
  const res = resolveSafePath(ROOT, '');
  assert.equal(res.absolutePath, ROOT);
  assert.equal(res.relativePath, '');
});

test('resolveSafePath blocks parent directory traversal and null bytes', () => {
  assert.throws(() => resolveSafePath(ROOT, '../etc/passwd'), PathTraversalError);
  assert.throws(() => resolveSafePath(ROOT, 'photos/../../secret.txt'), PathTraversalError);
  assert.throws(() => resolveSafePath(ROOT, 'file\0.txt'), PathTraversalError);
});

test('resolveSafePath blocks access to internal .lan-trash and .lan-cache directories', () => {
  assert.throws(() => resolveSafePath(ROOT, '.lan-trash/item'), PathTraversalError);
  assert.throws(() => resolveSafePath(ROOT, '.lan-cache/thumb.webp'), PathTraversalError);
  assert.doesNotThrow(() => resolveSafePath(ROOT, '.lan-trash/item', { allowInternal: true }));
});

test('sanitizeEntryName rejects slashes and dot-only names', () => {
  assert.equal(sanitizeEntryName('  New Folder 01  '), 'New Folder 01');
  assert.throws(() => sanitizeEntryName('..'), PathTraversalError);
  assert.throws(() => sanitizeEntryName('a/b'), PathTraversalError);
  assert.throws(() => sanitizeEntryName('.lan-trash'), PathTraversalError);
});
