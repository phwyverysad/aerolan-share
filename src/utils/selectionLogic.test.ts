import test from 'node:test';
import assert from 'node:assert/strict';
import type { FileEntry } from '../types';
import {
  buildUploadRelativePath,
  clampContextMenuPosition,
  computeShiftRangeSelection,
  sortFileEntries,
} from './selectionLogic';

const sampleEntries: FileEntry[] = [
  { name: 'b_clip.mp4', path: 'b_clip.mp4', isDir: false, size: 500, mtime: 200, ext: '.mp4', category: 'video', mime: 'video/mp4' },
  { name: 'FolderB', path: 'FolderB', isDir: true, size: 0, mtime: 100, ext: '', category: 'folder', mime: 'inode/directory' },
  { name: 'a_photo.png', path: 'a_photo.png', isDir: false, size: 1200, mtime: 300, ext: '.png', category: 'image', mime: 'image/png' },
  { name: 'FolderA', path: 'FolderA', isDir: true, size: 0, mtime: 400, ext: '', category: 'folder', mime: 'inode/directory' },
];

test('sortFileEntries keeps folders first and sorts by size descending', () => {
  const sorted = sortFileEntries(sampleEntries, 'size', 'desc');
  assert.equal(sorted[0].isDir, true);
  assert.equal(sorted[1].isDir, true);
  assert.equal(sorted[2].name, 'a_photo.png');
  assert.equal(sorted[3].name, 'b_clip.mp4');
});

test('computeShiftRangeSelection selects contiguous items inclusively', () => {
  const order = ['f1', 'f2', 'f3', 'f4', 'f5'];
  const res = computeShiftRangeSelection(order, 'f2', 'f4', ['f2']);
  assert.deepEqual(res, ['f2', 'f3', 'f4']);
});

test('buildUploadRelativePath preserves folder upload hierarchy and strips traversal', () => {
  assert.equal(
    buildUploadRelativePath('Projects', 'clip.mp4', 'Shoot2026/Day1/clip.mp4'),
    'Projects/Shoot2026/Day1/clip.mp4'
  );
  assert.equal(
    buildUploadRelativePath('', 'clip.mp4', '../evil/../../clip.mp4'),
    'evil/clip.mp4'
  );
  assert.equal(
    buildUploadRelativePath('Photos', 'shot.png', ''),
    'Photos/shot.png'
  );
});

test('clampContextMenuPosition keeps menu inside viewport edges', () => {
  const pos = clampContextMenuPosition(1400, 880, 220, 260, 1440, 900);
  assert.equal(pos.left, 1440 - 220 - 12);
  assert.equal(pos.top, 900 - 260 - 12);
});
