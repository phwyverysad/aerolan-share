import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  INTERNAL_DIRS,
  normalizeRelativePath,
  resolveSafePath,
  sanitizeEntryName,
} from './pathSafety';

export type FileCategory = 'folder' | 'image' | 'video' | 'audio' | 'document' | 'archive' | 'other';

export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  mtime: number;
  ext: string;
  category: FileCategory;
  mime: string;
  itemCount?: number;
}

export interface TrashRecord {
  id: string;
  originalName: string;
  originalPath: string;
  isDir: boolean;
  size: number;
  deletedAt: number;
  trashEntryName: string;
}

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.heic': 'image/heic',
  '.avif': 'image/avif',
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.m4v': 'video/x-m4v',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.aac': 'audio/aac',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.ts': 'text/plain; charset=utf-8',
  '.tsx': 'text/plain; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.zip': 'application/zip',
  '.tar': 'application/x-tar',
  '.gz': 'application/gzip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
};

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.heic', '.avif', '.bmp']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.mkv', '.m4v', '.avi']);
const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.flac', '.ogg', '.aac']);
const DOC_EXTS = new Set(['.pdf', '.txt', '.md', '.json', '.csv', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.ts', '.tsx', '.js', '.html', '.css']);
const ARCHIVE_EXTS = new Set(['.zip', '.tar', '.gz', '.rar', '.7z']);

export function classifyFile(name: string, isDir: boolean): { category: FileCategory; ext: string; mime: string } {
  if (isDir) {
    return { category: 'folder', ext: '', mime: 'inode/directory' };
  }
  const ext = path.extname(name).toLowerCase();
  const mime = MIME_MAP[ext] || 'application/octet-stream';
  if (IMAGE_EXTS.has(ext)) return { category: 'image', ext, mime };
  if (VIDEO_EXTS.has(ext)) return { category: 'video', ext, mime };
  if (AUDIO_EXTS.has(ext)) return { category: 'audio', ext, mime };
  if (DOC_EXTS.has(ext)) return { category: 'document', ext, mime };
  if (ARCHIVE_EXTS.has(ext)) return { category: 'archive', ext, mime };
  return { category: 'other', ext, mime };
}

export async function listDirectory(rootDir: string, relPath: string): Promise<{
  currentPath: string;
  entries: FileEntry[];
  totalSize: number;
}> {
  const { absolutePath, relativePath } = resolveSafePath(rootDir, relPath);
  const stat = await fs.promises.stat(absolutePath);
  if (!stat.isDirectory()) {
    throw new Error('Target path is not a directory');
  }

  const rawNames = await fs.promises.readdir(absolutePath);
  const entries: FileEntry[] = [];
  let totalSize = 0;

  for (const name of rawNames) {
    if (relativePath === '' && INTERNAL_DIRS.has(name)) continue;
    if (name.startsWith('.lan-')) continue;

    const childAbs = path.join(absolutePath, name);
    try {
      const childStat = await fs.promises.stat(childAbs);
      const isDir = childStat.isDirectory();
      const { category, ext, mime } = classifyFile(name, isDir);
      let itemCount: number | undefined;
      if (isDir) {
        try {
          const sub = await fs.promises.readdir(childAbs);
          itemCount = sub.filter((n) => !n.startsWith('.lan-')).length;
        } catch {
          itemCount = 0;
        }
      } else {
        totalSize += childStat.size;
      }

      entries.push({
        name,
        path: relativePath ? `${relativePath}/${name}` : name,
        isDir,
        size: isDir ? 0 : childStat.size,
        mtime: childStat.mtimeMs,
        ext,
        category,
        mime,
        itemCount,
      });
    } catch {
      // Skip transient or unreadable entries
    }
  }

  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
    return a.name.localeCompare(b.name, 'th', { numeric: true, sensitivity: 'base' });
  });

  return { currentPath: relativePath, entries, totalSize };
}

async function getTrashMetaPath(rootDir: string): Promise<string> {
  const trashDir = path.join(rootDir, '.lan-trash');
  await fs.promises.mkdir(trashDir, { recursive: true });
  return path.join(trashDir, 'manifest.json');
}

export async function readTrashManifest(rootDir: string): Promise<TrashRecord[]> {
  const metaPath = await getTrashMetaPath(rootDir);
  try {
    const raw = await fs.promises.readFile(metaPath, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeTrashManifest(rootDir: string, records: TrashRecord[]): Promise<void> {
  const metaPath = await getTrashMetaPath(rootDir);
  await fs.promises.writeFile(metaPath, JSON.stringify(records, null, 2), 'utf8');
}

async function ensureUniquePath(targetAbs: string): Promise<string> {
  try {
    await fs.promises.access(targetAbs);
  } catch {
    return targetAbs;
  }
  const dir = path.dirname(targetAbs);
  const ext = path.extname(targetAbs);
  const base = ext ? path.basename(targetAbs, ext) : path.basename(targetAbs);
  for (let i = 1; i < 1000; i++) {
    const candidate = path.join(dir, `${base} (${i})${ext}`);
    try {
      await fs.promises.access(candidate);
    } catch {
      return candidate;
    }
  }
  return path.join(dir, `${base}-${Date.now()}${ext}`);
}

export async function performFsOperation(
  rootDir: string,
  payload: {
    action: 'copy' | 'move' | 'rename' | 'mkdir' | 'delete' | 'restore' | 'emptyTrash';
    paths?: string[];
    path?: string;
    destination?: string;
    newName?: string;
    trashId?: string;
    trashIds?: string[];
  }
): Promise<Record<string, unknown>> {
  const { action } = payload;

  if (action === 'mkdir') {
    const parent = resolveSafePath(rootDir, payload.destination ?? payload.path ?? '');
    const safeName = sanitizeEntryName(payload.newName ?? '');
    const target = resolveSafePath(
      rootDir,
      parent.relativePath ? `${parent.relativePath}/${safeName}` : safeName
    );
    await fs.promises.mkdir(target.absolutePath, { recursive: false });
    return { created: target.relativePath };
  }

  if (action === 'rename') {
    const source = resolveSafePath(rootDir, payload.path ?? '');
    if (!source.relativePath) throw new Error('Cannot rename root directory');
    const safeNew = sanitizeEntryName(payload.newName ?? '');
    const parentRel = path.posix.dirname(source.relativePath);
    const destRel = parentRel === '.' ? safeNew : `${parentRel}/${safeNew}`;
    const dest = resolveSafePath(rootDir, destRel);
    await fs.promises.rename(source.absolutePath, dest.absolutePath);
    return { from: source.relativePath, to: dest.relativePath };
  }

  if (action === 'copy' || action === 'move') {
    const items = payload.paths ?? (payload.path ? [payload.path] : []);
    if (items.length === 0) throw new Error('No source paths provided');
    const destDir = resolveSafePath(rootDir, payload.destination ?? '');
    const destStat = await fs.promises.stat(destDir.absolutePath);
    if (!destStat.isDirectory()) throw new Error('Destination must be a directory');

    const processed: Array<{ from: string; to: string }> = [];
    for (const itemRel of items) {
      const src = resolveSafePath(rootDir, itemRel);
      if (!src.relativePath) continue;
      const baseName = path.basename(src.absolutePath);
      const rawTargetAbs = path.join(destDir.absolutePath, baseName);

      // Prevent moving/copying a folder into itself
      if (
        destDir.absolutePath === src.absolutePath ||
        destDir.absolutePath.startsWith(src.absolutePath + path.sep)
      ) {
        throw new Error('ไม่สามารถย้ายหรือคัดลอกโฟลเดอร์เข้าไปในตัวเองได้');
      }

      const finalAbs =
        action === 'copy' || rawTargetAbs !== src.absolutePath
          ? await ensureUniquePath(rawTargetAbs)
          : rawTargetAbs;

      if (action === 'copy') {
        await fs.promises.cp(src.absolutePath, finalAbs, { recursive: true });
      } else if (finalAbs !== src.absolutePath) {
        await fs.promises.rename(src.absolutePath, finalAbs);
      }

      const finalRel = normalizeRelativePath(path.relative(rootDir, finalAbs));
      processed.push({ from: src.relativePath, to: finalRel });
    }
    return { action, processed };
  }

  if (action === 'delete') {
    const items = payload.paths ?? (payload.path ? [payload.path] : []);
    if (items.length === 0) throw new Error('No paths provided for delete');
    const trashDir = path.join(rootDir, '.lan-trash');
    await fs.promises.mkdir(trashDir, { recursive: true });
    const manifest = await readTrashManifest(rootDir);
    const trashed: TrashRecord[] = [];

    for (const itemRel of items) {
      const src = resolveSafePath(rootDir, itemRel);
      if (!src.relativePath) continue;
      const stat = await fs.promises.stat(src.absolutePath);
      const id = crypto.randomBytes(8).toString('hex');
      const trashEntryName = `${id}_${path.basename(src.absolutePath)}`;
      const trashAbs = path.join(trashDir, trashEntryName);
      await fs.promises.rename(src.absolutePath, trashAbs);

      const rec: TrashRecord = {
        id,
        originalName: path.basename(src.absolutePath),
        originalPath: src.relativePath,
        isDir: stat.isDirectory(),
        size: stat.isDirectory() ? 0 : stat.size,
        deletedAt: Date.now(),
        trashEntryName,
      };
      manifest.unshift(rec);
      trashed.push(rec);
    }

    await writeTrashManifest(rootDir, manifest);
    return { trashed };
  }

  if (action === 'restore') {
    const ids = new Set(payload.trashIds ?? (payload.trashId ? [payload.trashId] : []));
    if (ids.size === 0) throw new Error('No trash IDs provided');
    const trashDir = path.join(rootDir, '.lan-trash');
    const manifest = await readTrashManifest(rootDir);
    const remaining: TrashRecord[] = [];
    const restored: string[] = [];

    for (const rec of manifest) {
      if (!ids.has(rec.id)) {
        remaining.push(rec);
        continue;
      }
      const trashAbs = path.join(trashDir, rec.trashEntryName);
      const target = resolveSafePath(rootDir, rec.originalPath);
      await fs.promises.mkdir(path.dirname(target.absolutePath), { recursive: true });
      const finalAbs = await ensureUniquePath(target.absolutePath);
      try {
        await fs.promises.rename(trashAbs, finalAbs);
        restored.push(normalizeRelativePath(path.relative(rootDir, finalAbs)));
      } catch {
        // Item already gone
      }
    }

    await writeTrashManifest(rootDir, remaining);
    return { restored };
  }

  if (action === 'emptyTrash') {
    const trashDir = path.join(rootDir, '.lan-trash');
    const manifest = await readTrashManifest(rootDir);
    for (const rec of manifest) {
      const trashAbs = path.join(trashDir, rec.trashEntryName);
      await fs.promises.rm(trashAbs, { recursive: true, force: true });
    }
    await writeTrashManifest(rootDir, []);
    return { emptied: manifest.length };
  }

  throw new Error(`Unsupported fs operation: ${action}`);
}
