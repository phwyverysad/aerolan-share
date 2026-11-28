import path from 'path';

export class PathTraversalError extends Error {
  constructor(message = 'Invalid path: outside allowed root directory') {
    super(message);
    this.name = 'PathTraversalError';
  }
}

export const INTERNAL_DIRS = new Set(['.lan-trash', '.lan-cache', '.lan-staging']);

/**
 * Normalizes a user-supplied relative path into a clean POSIX-like relative string
 * without leading slashes, null bytes, or traversal segments.
 */
export function normalizeRelativePath(inputPath: string | undefined | null): string {
  if (!inputPath) return '';
  if (inputPath.includes('\0')) {
    throw new PathTraversalError('Null bytes are not permitted in paths');
  }
  const unified = inputPath.replace(/\\/g, '/').trim();
  const stripped = unified.replace(/^\/+/, '');
  const segments = stripped.split('/').filter((seg) => seg.length > 0 && seg !== '.');
  for (const seg of segments) {
    if (seg === '..') {
      throw new PathTraversalError('Parent directory traversal is not permitted');
    }
  }
  return segments.join('/');
}

/**
 * Resolves a user-supplied relative path strictly inside rootDir.
 * Enforces trailing path.sep boundary check so sibling prefix collisions
 * (e.g. /root-evil when root is /root) are always rejected.
 */
export function resolveSafePath(
  rootDir: string,
  userRelPath: string | undefined | null,
  options: { allowInternal?: boolean } = {}
): { absolutePath: string; relativePath: string } {
  const canonicalRoot = path.resolve(rootDir);
  const rel = normalizeRelativePath(userRelPath);

  if (!options.allowInternal && rel) {
    const firstSegment = rel.split('/')[0];
    if (INTERNAL_DIRS.has(firstSegment)) {
      throw new PathTraversalError('Access to internal system directories is restricted');
    }
  }

  const candidate = rel ? path.resolve(canonicalRoot, rel) : canonicalRoot;
  const isInside =
    candidate === canonicalRoot || candidate.startsWith(canonicalRoot + path.sep);

  if (!isInside) {
    throw new PathTraversalError('Resolved path escapes the shared root directory');
  }

  return {
    absolutePath: candidate,
    relativePath: rel,
  };
}

/**
 * Validates a single filename or folder name (no slashes, no dot-only names).
 */
export function sanitizeEntryName(name: string): string {
  const trimmed = name.trim();
  if (
    !trimmed ||
    trimmed === '.' ||
    trimmed === '..' ||
    trimmed.includes('/') ||
    trimmed.includes('\\') ||
    trimmed.includes('\0') ||
    INTERNAL_DIRS.has(trimmed)
  ) {
    throw new PathTraversalError('Invalid file or folder name');
  }
  return trimmed;
}
