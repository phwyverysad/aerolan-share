import test from 'node:test';
import assert from 'node:assert/strict';
import { computeGridColumns, computeVirtualWindow } from './virtualScroll';

test('computeVirtualWindow handles 10,000 items efficiently with bounded DOM window', () => {
  const win = computeVirtualWindow({
    itemCount: 10000,
    columns: 5,
    rowHeight: 196,
    scrollTop: 196 * 100, // scrolled to row 100
    viewportHeight: 800,
    overscanRows: 2,
  });

  assert.equal(win.totalRows, 2000);
  assert.equal(win.totalHeight, 2000 * 196);
  assert.equal(win.startRow, 98);
  assert.equal(win.endRow, 107); // ceil((19600+800)/196) = 105 + 2 overscan = 107
  assert.equal(win.startIndex, 98 * 5);
  assert.equal(win.endIndex, 107 * 5);
  assert.ok(win.endIndex - win.startIndex <= 60, 'renders only visible + overscan items');
});

test('computeVirtualWindow handles empty lists and clamps tail bounds', () => {
  const empty = computeVirtualWindow({
    itemCount: 0,
    columns: 4,
    rowHeight: 180,
    scrollTop: 0,
    viewportHeight: 600,
  });
  assert.equal(empty.totalHeight, 0);
  assert.equal(empty.endIndex, 0);

  const tail = computeVirtualWindow({
    itemCount: 13,
    columns: 4,
    rowHeight: 180,
    scrollTop: 500,
    viewportHeight: 600,
    overscanRows: 2,
  });
  assert.equal(tail.totalRows, 4);
  assert.equal(tail.endIndex, 13);
});

test('computeGridColumns scales cleanly from iOS mobile to desktop', () => {
  assert.equal(computeGridColumns(360), 2);
  assert.equal(computeGridColumns(600), 3);
  assert.equal(computeGridColumns(900), 4);
  assert.equal(computeGridColumns(1180), 5);
  assert.equal(computeGridColumns(1400), 6);
});
