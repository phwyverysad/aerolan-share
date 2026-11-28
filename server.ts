import { execFile } from 'child_process';
import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);
import { createServer as createViteServer } from 'vite';
import { AuthManager } from './server/auth';
import {
  classifyFile,
  listDirectory,
  performFsOperation,
  readTrashManifest,
} from './server/fsOps';
import { PathTraversalError, resolveSafePath, sanitizeEntryName } from './server/pathSafety';
import { ensureSeededVault } from './server/seedVault';
import { WsHub } from './server/wsHub';
import { collectZipEntries, streamStoreZip } from './server/zipStream';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = path.resolve(
  process.env.LAN_SHARED_DIR?.trim() || path.join(process.cwd(), 'shared-vault')
);

interface UploadTracker {
  uploadId: string;
  targetPath: string;
  totalSize: number;
  receivedOffsets: Set<number>;
  receivedBytes: number;
  updatedAt: number;
}

function getLanAddresses(): Array<{ name: string; address: string }> {
  const nets = os.networkInterfaces();
  const list: Array<{ name: string; address: string }> = [];
  for (const [name, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    for (const net of addrs) {
      if (net.family === 'IPv4' && !net.internal) {
        list.push({ name, address: net.address });
      }
    }
  }
  return list;
}

async function startServer() {
  await ensureSeededVault(ROOT_DIR);

  const app = express();
  app.set('trust proxy', 1);

  const httpServer = http.createServer(app);
  const auth = new AuthManager();
  const wsHub = new WsHub(httpServer, () => auth.readOnlyMode);
  const uploadTrackers = new Map<string, UploadTracker>();

  // Watch shared vault for real-time filesystem sync (debounced)
  let watchTimer: NodeJS.Timeout | null = null;
  try {
    fs.watch(ROOT_DIR, { recursive: false }, (_event, filename) => {
      if (filename && filename.startsWith('.lan-')) return;
      if (watchTimer) clearTimeout(watchTimer);
      watchTimer = setTimeout(() => {
        wsHub.broadcastFsChange(filename ? String(filename) : '');
      }, 150);
    });
  } catch {
    // fs.watch may be limited in some container filesystems; API mutations always broadcast directly
  }

  // Raw binary parsers specifically for chunked upload & iOS staging routes
  const rawBinaryMiddleware = express.raw({
    type: 'application/octet-stream',
    limit: '32mb',
  });

  app.use('/api', (req, res, next) => {
    // Enable TCP_NODELAY on every API socket for minimal LAN latency
    req.socket?.setNoDelay?.(true);
    next();
  });

  // Apply JSON body parser for non-binary API routes
  app.use('/api', (req, res, next) => {
    if (req.is('application/octet-stream')) {
      next();
      return;
    }
    express.json({ limit: '2mb' })(req, res, next);
  });

  // ---------------------------------------------------------------------------
  // Network & Discovery Info
  // ---------------------------------------------------------------------------
  app.get('/api/network/info', (req, res) => {
    const lanIps = getLanAddresses();
    const hostHeader = (req.headers['x-forwarded-host'] as string) || req.headers.host || `localhost:${PORT}`;
    const proto = (req.headers['x-forwarded-proto'] as string) || 'http';
    const primaryIp = lanIps[0]?.address || '127.0.0.1';
    const hostname = os.hostname().replace(/\.local$/i, '');

    res.json({
      hostname: `${hostname}.local`,
      port: PORT,
      lanIps,
      lanUrl: `http://${primaryIp}:${PORT}`,
      mdnsUrl: `http://${hostname}.local:${PORT}`,
      originUrl: `${proto}://${hostHeader}`,
      sharedFolderName: path.basename(ROOT_DIR),
      readOnlyMode: auth.readOnlyMode,
      pinStatus: auth.getPinStatus(),
    });
  });

  // ---------------------------------------------------------------------------
  // Authentication & Security (PIN / QR Token / Host Session / Read-Only)
  // ---------------------------------------------------------------------------
  app.post('/api/auth/host-session', auth.csrfGuard, (_req, res) => {
    const session = auth.createSession('host', 'PC Host');
    auth.setSessionCookie(res, session.token);
    res.json({
      ok: true,
      token: session.token,
      role: session.role,
      readOnlyMode: auth.readOnlyMode,
    });
  });

  app.post('/api/auth/verify', auth.csrfGuard, (req, res) => {
    const { pin, qrToken, role, deviceLabel } = (req.body || {}) as {
      pin?: string;
      qrToken?: string;
      role?: 'host' | 'ios';
      deviceLabel?: string;
    };

    const validPin = typeof pin === 'string' && auth.verifyPin(pin);
    const validQr = typeof qrToken === 'string' && auth.verifyQrToken(qrToken);

    if (!validPin && !validQr) {
      res.status(401).json({ error: 'รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่อีกครั้ง' });
      return;
    }

    const sessionRole: 'host' | 'ios' = role === 'ios' ? 'ios' : 'host';
    const session = auth.createSession(
      sessionRole,
      deviceLabel?.trim() || (sessionRole === 'ios' ? 'iPhone Safari' : 'PC Host')
    );
    auth.setSessionCookie(res, session.token);
    res.json({
      ok: true,
      token: session.token,
      role: session.role,
      readOnlyMode: auth.readOnlyMode,
    });
  });

  app.post('/api/auth/lock', auth.csrfGuard, (req, res) => {
    const session = auth.getSessionFromRequest(req);
    if (session) auth.revokeSession(session.token);
    auth.clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/host-connect', auth.requireAuth, (_req, res) => {
    res.json(auth.getHostConnectInfo());
  });

  app.post('/api/auth/pin', auth.csrfGuard, auth.requireAuth, (req, res) => {
    const { pin, regenerate } = (req.body || {}) as { pin?: string; regenerate?: boolean };
    if (regenerate) {
      auth.regeneratePin();
      res.json({ ok: true, ...auth.getHostConnectInfo() });
      return;
    }
    if (typeof pin !== 'string' || !/^\d{4,6}$/.test(pin)) {
      res.status(400).json({ error: 'กรุณาระบุรหัส PIN เป็นตัวเลข 4–6 หลัก' });
      return;
    }
    const updated = auth.updatePin(pin);
    if (!updated) {
      res.status(403).json({ error: 'รหัส PIN ถูกกำหนดผ่านตัวแปรระบบ (LAN_SHARE_PIN)' });
      return;
    }
    res.json({ ok: true, ...auth.getHostConnectInfo() });
  });

  app.post('/api/settings/readonly', auth.csrfGuard, auth.requireAuth, (req, res) => {
    const { enabled } = (req.body || {}) as { enabled?: boolean };
    auth.readOnlyMode = Boolean(enabled);
    wsHub.broadcastSettings(auth.readOnlyMode);
    res.json({ ok: true, readOnlyMode: auth.readOnlyMode });
  });

  // ---------------------------------------------------------------------------
  // File System Operations (Protected + Path-Traversal Safe)
  // ---------------------------------------------------------------------------
  app.get('/api/fs/list', auth.requireAuth, async (req, res) => {
    try {
      const relPath = typeof req.query.path === 'string' ? req.query.path : '';
      const result = await listDirectory(ROOT_DIR, relPath);
      res.json(result);
    } catch (err) {
      const status = err instanceof PathTraversalError ? 403 : 400;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  app.get('/api/fs/trash', auth.requireAuth, async (_req, res) => {
    const items = await readTrashManifest(ROOT_DIR);
    res.json({ items });
  });

  app.post('/api/fs/ops', auth.csrfGuard, auth.requireAuth, auth.requireWritable, async (req, res) => {
    try {
      const result = await performFsOperation(ROOT_DIR, req.body || {});
      wsHub.broadcastFsChange(String(req.body?.destination ?? req.body?.path ?? ''));
      res.json({ ok: true, ...result });
    } catch (err) {
      const status = err instanceof PathTraversalError ? 403 : 400;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  // ---------------------------------------------------------------------------
  // High-Throughput Download + HTTP Range (206 Partial Content)
  // ---------------------------------------------------------------------------
  app.get('/api/transfer/download', auth.requireAuth, async (req, res) => {
    try {
      const relPath = typeof req.query.path === 'string' ? req.query.path : '';
      const forceDownload = req.query.download === '1';
      const { absolutePath } = resolveSafePath(ROOT_DIR, relPath);
      const stat = await fs.promises.stat(absolutePath);
      if (!stat.isFile()) {
        res.status(400).json({ error: 'ไม่สามารถดาวน์โหลดโฟลเดอร์โดยตรงได้ กรุณาใช้ ZIP Stream' });
        return;
      }

      const fileName = path.basename(absolutePath);
      const { mime } = classifyFile(fileName, false);
      const totalSize = stat.size;

      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'private, max-age=60');
      if (forceDownload) {
        const encoded = encodeURIComponent(fileName);
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="download"; filename*=UTF-8''${encoded}`
        );
      }

      const rangeHeader = req.headers.range;
      if (rangeHeader) {
        const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
        if (!match) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }
        const start = match[1] ? parseInt(match[1], 10) : 0;
        const end = match[2] ? Math.min(parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
        if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
          res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
          return;
        }

        res.status(206);
        res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
        res.setHeader('Content-Length', String(end - start + 1));
        fs.createReadStream(absolutePath, {
          start,
          end,
          highWaterMark: 1024 * 1024, // 1 MB buffer
        }).pipe(res);
        return;
      }

      res.setHeader('Content-Length', String(totalSize));
      fs.createReadStream(absolutePath, {
        highWaterMark: 1024 * 1024, // 1 MB buffer
      }).pipe(res);
    } catch (err) {
      const status = err instanceof PathTraversalError ? 403 : 404;
      res.status(status).json({ error: (err as Error).message });
    }
  });

  // ---------------------------------------------------------------------------
  // Zero-Compression ZIP Stream (Level 0 Store Mode)
  // ---------------------------------------------------------------------------
  app.post('/api/transfer/zip', auth.csrfGuard, auth.requireAuth, async (req, res) => {
    try {
      const paths = Array.isArray(req.body?.paths) ? (req.body.paths as string[]) : [];
      if (paths.length === 0) {
        res.status(400).json({ error: 'กรุณาเลือกไฟล์อย่างน้อย 1 รายการ' });
        return;
      }
      const resolvedTargets = paths.map((p) => resolveSafePath(ROOT_DIR, p));
      const entries = await collectZipEntries(ROOT_DIR, resolvedTargets);
      if (entries.length === 0) {
        res.status(400).json({ error: 'ไม่พบไฟล์สำหรับสร้าง ZIP' });
        return;
      }

      const zipName = `AeroLAN-Batch-${Date.now()}.zip`;
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);
      res.setHeader('X-Zip-Compression', '0-STORE');

      await streamStoreZip(entries, res);
      res.end();
    } catch (err) {
      const status = err instanceof PathTraversalError ? 403 : 400;
      if (!res.headersSent) {
        res.status(status).json({ error: (err as Error).message });
      } else {
        res.end();
      }
    }
  });

  // ---------------------------------------------------------------------------
  // Parallel Chunked Raw Binary Upload + Direct Offset Writing
  // ---------------------------------------------------------------------------
  app.get('/api/transfer/status', auth.requireAuth, (req, res) => {
    const uploadId = typeof req.query.uploadId === 'string' ? req.query.uploadId : '';
    const tracker = uploadTrackers.get(uploadId);
    if (!tracker) {
      res.json({ exists: false, receivedOffsets: [], receivedBytes: 0 });
      return;
    }
    res.json({
      exists: true,
      receivedOffsets: Array.from(tracker.receivedOffsets),
      receivedBytes: tracker.receivedBytes,
      totalSize: tracker.totalSize,
    });
  });

  app.put(
    '/api/transfer/chunk',
    auth.csrfGuard,
    auth.requireAuth,
    auth.requireWritable,
    rawBinaryMiddleware,
    async (req, res) => {
      try {
        const rawFilePath = req.header('x-file-path');
        const offsetHeader = req.header('x-chunk-offset');
        const totalSizeHeader = req.header('x-total-size');
        const uploadId = req.header('x-upload-id') || crypto.randomBytes(8).toString('hex');

        if (!rawFilePath) {
          res.status(400).json({ error: 'Missing X-File-Path header' });
          return;
        }
        const decodedPath = decodeURIComponent(rawFilePath);
        const offset = Number(offsetHeader ?? '0');
        const totalSize = Number(totalSizeHeader ?? '0');

        if (!Number.isFinite(offset) || offset < 0 || !Number.isFinite(totalSize) || totalSize < 0) {
          res.status(400).json({ error: 'Invalid chunk offset or total size' });
          return;
        }

        const { absolutePath, relativePath } = resolveSafePath(ROOT_DIR, decodedPath);
        await fs.promises.mkdir(path.dirname(absolutePath), { recursive: true });

        const chunkBuffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

        // Open file for random-access direct offset write without truncating existing parallel chunks
        let handle: fs.promises.FileHandle;
        try {
          handle = await fs.promises.open(absolutePath, 'r+');
        } catch {
          handle = await fs.promises.open(absolutePath, 'w+');
        }

        try {
          if (totalSize === 0) {
            await handle.truncate(0);
          } else if (chunkBuffer.length > 0) {
            await handle.write(chunkBuffer, 0, chunkBuffer.length, offset);
          }
        } finally {
          await handle.close();
        }

        let tracker = uploadTrackers.get(uploadId);
        if (!tracker) {
          tracker = {
            uploadId,
            targetPath: relativePath,
            totalSize,
            receivedOffsets: new Set(),
            receivedBytes: 0,
            updatedAt: Date.now(),
          };
          uploadTrackers.set(uploadId, tracker);
        }
        if (!tracker.receivedOffsets.has(offset)) {
          tracker.receivedOffsets.add(offset);
          tracker.receivedBytes += chunkBuffer.length;
        }
        tracker.updatedAt = Date.now();

        const completed = totalSize === 0 || tracker.receivedBytes >= totalSize;
        if (completed) {
          uploadTrackers.delete(uploadId);
          wsHub.broadcastFsChange(path.posix.dirname(relativePath));
        }

        res.json({
          ok: true,
          uploadId,
          offset,
          written: chunkBuffer.length,
          receivedBytes: tracker.receivedBytes,
          completed,
        });
      } catch (err) {
        const status = err instanceof PathTraversalError ? 403 : 500;
        res.status(status).json({ error: (err as Error).message });
      }
    }
  );

  // ---------------------------------------------------------------------------
  // Async Thumbnail Endpoint (Images + Cached Video Frame Posters via ffmpeg)
  // ---------------------------------------------------------------------------
  const pendingVideoThumbs = new Map<string, Promise<string | null>>();

  async function getOrCreateVideoThumb(absVideoPath: string, mtimeMs: number): Promise<string | null> {
    const cacheDir = path.join(ROOT_DIR, '.lan-cache');
    await fs.promises.mkdir(cacheDir, { recursive: true });
    const hash = crypto
      .createHash('sha1')
      .update(`${absVideoPath}:${mtimeMs}`)
      .digest('hex');
    const outPath = path.join(cacheDir, `vthumb_${hash}.jpg`);

    try {
      await fs.promises.access(outPath);
      return outPath;
    } catch {
      // Cache miss — generate once with bounded deduplication
    }

    const existing = pendingVideoThumbs.get(hash);
    if (existing) return existing;

    const job = (async () => {
      try {
        // Safe argument array (no shell: true), fast input seek to 0.5s
        await execFileAsync(
          'ffmpeg',
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-ss',
            '00:00:00.5',
            '-i',
            absVideoPath,
            '-frames:v',
            '1',
            '-vf',
            'scale=400:-2',
            '-q:v',
            '4',
            '-y',
            outPath,
          ],
          { timeout: 10000 }
        );
        await fs.promises.access(outPath);
        return outPath;
      } catch {
        // Fallback: retry at 0s in case video is shorter than 0.5s
        try {
          await execFileAsync(
            'ffmpeg',
            [
              '-hide_banner',
              '-loglevel',
              'error',
              '-i',
              absVideoPath,
              '-frames:v',
              '1',
              '-vf',
              'scale=400:-2',
              '-q:v',
              '4',
              '-y',
              outPath,
            ],
            { timeout: 10000 }
          );
          await fs.promises.access(outPath);
          return outPath;
        } catch {
          return null;
        }
      } finally {
        pendingVideoThumbs.delete(hash);
      }
    })();

    pendingVideoThumbs.set(hash, job);
    return job;
  }

  app.get('/api/thumb', auth.requireAuth, async (req, res) => {
    try {
      const relPath = typeof req.query.path === 'string' ? req.query.path : '';
      const { absolutePath } = resolveSafePath(ROOT_DIR, relPath);
      const stat = await fs.promises.stat(absolutePath);
      if (!stat.isFile()) {
        res.status(404).end();
        return;
      }
      const { category, mime } = classifyFile(path.basename(absolutePath), false);

      if (category === 'image') {
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'private, max-age=3600');
        fs.createReadStream(absolutePath, { highWaterMark: 256 * 1024 }).pipe(res);
        return;
      }

      if (category === 'video') {
        const thumbPath = await getOrCreateVideoThumb(absolutePath, stat.mtimeMs);
        if (!thumbPath) {
          res.status(404).end();
          return;
        }
        res.setHeader('Content-Type', 'image/jpeg');
        res.setHeader('Cache-Control', 'private, max-age=86400');
        fs.createReadStream(thumbPath, { highWaterMark: 128 * 1024 }).pipe(res);
        return;
      }

      res.status(415).json({ error: 'Not a previewable media file' });
    } catch {
      res.status(404).end();
    }
  });

  // ---------------------------------------------------------------------------
  // iOS Staging Shelf (iOS stages files -> PC Host pulls directly into folder)
  // ---------------------------------------------------------------------------
  app.get('/api/staging', auth.requireAuth, (_req, res) => {
    res.json({ items: wsHub.getStagedItems() });
  });

  app.post('/api/staging/stage', auth.csrfGuard, auth.requireAuth, rawBinaryMiddleware, async (req, res) => {
    try {
      const rawName = decodeURIComponent(req.header('x-file-name') || 'staged-file.bin');
      const safeName = sanitizeEntryName(rawName);
      const senderLabel = decodeURIComponent(req.header('x-sender-label') || 'iPhone Safari');
      const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);

      const stagingDir = path.join(ROOT_DIR, '.lan-staging');
      await fs.promises.mkdir(stagingDir, { recursive: true });
      const id = crypto.randomBytes(8).toString('hex');
      const stagedFileName = `${id}_${safeName}`;
      await fs.promises.writeFile(path.join(stagingDir, stagedFileName), body);

      const { category, mime } = classifyFile(safeName, false);
      const item = {
        id,
        name: safeName,
        size: body.length,
        mime,
        category,
        stagedFileName,
        senderLabel,
        stagedAt: Date.now(),
      };
      wsHub.addStagedItem(item);
      res.json({ ok: true, item });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.post('/api/staging/pull', auth.csrfGuard, auth.requireAuth, auth.requireWritable, async (req, res) => {
    try {
      const { id, destination } = (req.body || {}) as { id?: string; destination?: string };
      if (!id) {
        res.status(400).json({ error: 'Missing staged item ID' });
        return;
      }
      const item = wsHub.removeStagedItem(id);
      if (!item) {
        res.status(404).json({ error: 'ไม่พบไฟล์ใน iOS Staging Shelf' });
        return;
      }

      const destDir = resolveSafePath(ROOT_DIR, destination ?? '');
      const stagingAbs = path.join(ROOT_DIR, '.lan-staging', item.stagedFileName);
      const targetRel = destDir.relativePath ? `${destDir.relativePath}/${item.name}` : item.name;
      const target = resolveSafePath(ROOT_DIR, targetRel);

      await fs.promises.mkdir(path.dirname(target.absolutePath), { recursive: true });
      await fs.promises.rename(stagingAbs, target.absolutePath);
      wsHub.broadcastFsChange(destDir.relativePath);
      res.json({ ok: true, savedPath: target.relativePath });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  app.delete('/api/staging/:id', auth.csrfGuard, auth.requireAuth, async (req, res) => {
    const id = String(req.params.id);
    const removed = wsHub.removeStagedItem(id);
    if (removed) {
      const stagingAbs = path.join(ROOT_DIR, '.lan-staging', removed.stagedFileName);
      await fs.promises.rm(stagingAbs, { force: true }).catch(() => {});
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // LAN Clipboard Sync
  // ---------------------------------------------------------------------------
  app.get('/api/clipboard', auth.requireAuth, (_req, res) => {
    res.json({ items: wsHub.getClipboard() });
  });

  app.post('/api/clipboard', auth.csrfGuard, auth.requireAuth, (req, res) => {
    const { text, role, label } = (req.body || {}) as {
      text?: string;
      role?: 'host' | 'ios';
      label?: string;
    };
    if (!text || !text.trim()) {
      res.status(400).json({ error: 'กรุณากรอกข้อความก่อนส่ง' });
      return;
    }
    const item = wsHub.addClipboardItem(
      text.trim(),
      role === 'ios' ? 'ios' : 'host',
      label?.trim() || (role === 'ios' ? 'iPhone Safari' : 'PC Host')
    );
    res.json({ ok: true, item });
  });

  // ---------------------------------------------------------------------------
  // Vite Dev Middleware / Static Production Assets
  // ---------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`AeroLAN Share server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AeroLAN server:', err);
  process.exit(1);
});
