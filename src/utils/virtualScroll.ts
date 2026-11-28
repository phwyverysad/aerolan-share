export interface VirtualRangeInput {
  itemCount: number;
  columns: number;
  rowHeight: number;
  scrollTop: number;
  viewportHeight: number;
  overscanRows?: number;
}

export interface VirtualRangeResult {
  totalRows: number;
  totalHeight: number;
  startRow: number;
  endRow: number; // exclusive
  startIndex: number;
  endIndex: number; // exclusive
  offsetY: number;
}

/**
 * Computes the exact visible window of rows and item indices for a virtualized
 * grid or list container. Pure function designed for 10,000+ item folders at 120Hz.
 */
export function computeVirtualWindow(input: VirtualRangeInput): VirtualRangeResult {
  const columns = Math.max(1, Math.floor(input.columns));
  const rowHeight = Math.max(1, input.rowHeight);
  const overscanRows = Math.max(0, input.overscanRows ?? 2);
  const itemCount = Math.max(0, input.itemCount);

  if (itemCount === 0) {
    return {
      totalRows: 0,
      totalHeight: 0,
      startRow: 0,
      endRow: 0,
      startIndex: 0,
      endIndex: 0,
      offsetY: 0,
    };
  }

  const totalRows = Math.ceil(itemCount / columns);
  const totalHeight = totalRows * rowHeight;
  const clampedScroll = Math.max(0, input.scrollTop);
  const viewportHeight = Math.max(rowHeight, input.viewportHeight);

  const firstVisibleRow = Math.floor(clampedScroll / rowHeight);
  const lastVisibleRow = Math.ceil((clampedScroll + viewportHeight) / rowHeight);

  const startRow = Math.max(0, firstVisibleRow - overscanRows);
  const endRow = Math.min(totalRows, lastVisibleRow + overscanRows);

  const startIndex = startRow * columns;
  const endIndex = Math.min(itemCount, endRow * columns);
  const offsetY = startRow * rowHeight;

  return {
    totalRows,
    totalHeight,
    startRow,
    endRow,
    startIndex,
    endIndex,
    offsetY,
  };
}

/**
 * Computes responsive grid column count from container width.
 */
export function computeGridColumns(containerWidth: number): number {
  if (containerWidth < 460) return 2;
  if (containerWidth < 740) return 3;
  if (containerWidth < 1040) return 4;
  if (containerWidth < 1320) return 5;
  return 6;
}
