import type { FileEntry } from '../types';

export type SortField = 'name' | 'mtime' | 'size' | 'category';
export type SortDirection = 'asc' | 'desc';

/**
 * Sorts file entries with folders always grouped first, then sorted by field & direction.
 */
export function sortFileEntries(
  entries: FileEntry[],
  field: SortField,
  direction: SortDirection
): FileEntry[] {
  const factor = direction === 'asc' ? 1 : -1;
  return [...entries].sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;

    let cmp = 0;
    if (field === 'name') {
      cmp = a.name.localeCompare(b.name, 'th', { numeric: true, sensitivity: 'base' });
    } else if (field === 'mtime') {
      cmp = a.mtime - b.mtime;
    } else if (field === 'size') {
      cmp = a.size - b.size;
    } else if (field === 'category') {
      cmp = a.category.localeCompare(b.category);
      if (cmp === 0) {
        cmp = a.name.localeCompare(b.name, 'th', { numeric: true, sensitivity: 'base' });
      }
    }
    return cmp * factor;
  });
}

/**
 * Computes contiguous range selection between anchorPath and targetPath (Shift+Click).
 */
export function computeShiftRangeSelection(
  orderedPaths: string[],
  anchorPath: string | null,
  targetPath: string,
  existingSelection: string[]
): string[] {
  const targetIdx = orderedPaths.indexOf(targetPath);
  if (targetIdx === -1) return existingSelection;
  const anchorIdx = anchorPath ? orderedPaths.indexOf(anchorPath) : -1;
  if (anchorIdx === -1) {
    return [targetPath];
  }
  const start = Math.min(anchorIdx, targetIdx);
  const end = Math.max(anchorIdx, targetIdx);
  const range = orderedPaths.slice(start, end + 1);
  return Array.from(new Set([...existingSelection, ...range]));
}

/**
 * Builds the safe relative destination path for an uploaded file, preserving
 * nested directory paths when uploaded via folder picker (webkitRelativePath).
 */
export function buildUploadRelativePath(
  targetDir: string,
  fileName: string,
  webkitRelativePath?: string
): string {
  const cleanDir = targetDir.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const rawRel = (webkitRelativePath && webkitRelativePath.trim()) || fileName;
  const safeSegments = rawRel
    .replace(/\\/g, '/')
    .split('/')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s !== '.' && s !== '..');

  const safeRel = safeSegments.length > 0 ? safeSegments.join('/') : fileName.replace(/[\\/]/g, '_');
  return cleanDir ? `${cleanDir}/${safeRel}` : safeRel;
}

/**
 * Clamps a context menu's (x, y) coordinates so it never overflows the viewport edges.
 */
export function clampContextMenuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  padding = 12
): { left: number; top: number } {
  const maxLeft = Math.max(padding, viewportWidth - menuWidth - padding);
  const maxTop = Math.max(padding, viewportHeight - menuHeight - padding);
  return {
    left: Math.min(Math.max(padding, x), maxLeft),
    top: Math.min(Math.max(padding, y), maxTop),
  };
}

/**
 * Returns true if the active keyboard event target is a text editing control
 * (so global shortcuts like Ctrl+A or Delete do not hijack typing).
 */
export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return false;
}
