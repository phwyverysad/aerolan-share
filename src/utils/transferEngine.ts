import type { TransferTask } from '../types';
import { buildUploadRelativePath } from './selectionLogic';

export interface TelemetrySnapshot {
  speedMBps: number;
  progress: number;
  etaSeconds: number;
  streams: number;
  history: number[];
  activeFileName: string;
  direction: 'upload' | 'download' | 'stage' | 'idle';
}

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

/**
 * Acquires Screen Wake Lock on iOS / Mobile browsers during large LAN transfers
 * so Safari does not suspend background sockets mid-stream.
 */
async function acquireWakeLock(): Promise<WakeLockSentinelLike | null> {
  try {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
    };
    if (nav.wakeLock?.request) {
      return await nav.wakeLock.request('screen');
    }
  } catch {
    // Fallback gracefully when Wake Lock is unsupported or denied
  }
  return null;
}

export interface UploadOptions {
  file: File;
  targetDir: string;
  relativePath?: string;
  authToken: string;
  onTaskUpdate: (task: TransferTask) => void;
  onTelemetry: (snap: TelemetrySnapshot) => void;
}

/**
 * Parallel Chunked Raw Binary Upload Engine.
 * - Uses File.slice() to avoid reading full files into Safari RAM.
 * - Preserves nested folder paths via webkitRelativePath or explicit relativePath.
 * - Sends application/octet-stream directly with X-File-Path & X-Chunk-Offset headers.
 * - Auto-tunes concurrency between 2 and 6 parallel streams based on throughput stability.
 * - Queries /api/transfer/status for resumable chunk recovery.
 */
export async function uploadFileParallel(opts: UploadOptions): Promise<void> {
  const { file, targetDir, relativePath, authToken, onTaskUpdate, onTelemetry } = opts;
  const taskId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const relFromPicker =
    relativePath ||
    (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
    '';
  const targetPath = buildUploadRelativePath(targetDir, file.name, relFromPicker);

  // Choose chunk size: 8 MB for large files (>= 32 MB), 1 MB for smaller files so progress is responsive
  const chunkSize = file.size >= 32 * 1024 * 1024 ? 8 * 1024 * 1024 : 1024 * 1024;
  const totalChunks = Math.max(1, Math.ceil(file.size / chunkSize));
  const uploadId = `${file.name}-${file.size}-${file.lastModified}`.replace(/[^a-zA-Z0-9._-]/g, '_');

  const wakeLock = await acquireWakeLock();
  const speedHistory: number[] = [];
  let activeStreams = file.size > 4 * 1024 * 1024 ? 4 : 2;
  let loadedBytes = 0;
  const startTime = performance.now();

  const emitState = (status: TransferTask['status'], error?: string) => {
    const elapsedSec = Math.max(0.05, (performance.now() - startTime) / 1000);
    const speedMBps = loadedBytes / (1024 * 1024) / elapsedSec;
    const remainingBytes = Math.max(0, file.size - loadedBytes);
    const etaSeconds = speedMBps > 0.01 ? remainingBytes / (speedMBps * 1024 * 1024) : 0;
    const progress = file.size > 0 ? Math.min(100, (loadedBytes / file.size) * 100) : 100;

    if (status === 'active') {
      speedHistory.push(Number(speedMBps.toFixed(2)));
      if (speedHistory.length > 24) speedHistory.shift();
    }

    onTaskUpdate({
      id: taskId,
      fileName: file.name,
      direction: 'upload',
      totalBytes: file.size,
      loadedBytes,
      speedMBps,
      etaSeconds,
      streams: activeStreams,
      status,
      error,
    });

    onTelemetry({
      speedMBps,
      progress,
      etaSeconds,
      streams: activeStreams,
      history: [...speedHistory],
      activeFileName: file.name,
      direction: status === 'active' ? 'upload' : 'idle',
    });
  };

  try {
    emitState('active');

    // Check server for already-written offsets (resumable upload)
    let completedOffsets = new Set<number>();
    try {
      const statusRes = await fetch(`/api/transfer/status?uploadId=${encodeURIComponent(uploadId)}`, {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
        credentials: 'include',
      });
      if (statusRes.ok) {
        const statusData = (await statusRes.json()) as {
          receivedOffsets?: number[];
          receivedBytes?: number;
        };
        if (Array.isArray(statusData.receivedOffsets)) {
          completedOffsets = new Set(statusData.receivedOffsets);
          loadedBytes = statusData.receivedBytes ?? 0;
        }
      }
    } catch {
      // Fresh upload
    }

    // Build chunk queue
    const pendingOffsets: number[] = [];
    for (let i = 0; i < totalChunks; i++) {
      const offset = i * chunkSize;
      if (!completedOffsets.has(offset)) {
        pendingOffsets.push(offset);
      }
    }

    let prevChunkSpeed = 0;

    const uploadOneChunk = async (offset: number): Promise<void> => {
      const end = Math.min(file.size, offset + chunkSize);
      const blob = file.slice(offset, end);
      const chunkStart = performance.now();

      const res = await fetch('/api/transfer/chunk', {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/octet-stream',
          'X-Requested-With': 'AeroLAN',
          Authorization: `Bearer ${authToken}`,
          'X-File-Path': encodeURIComponent(targetPath),
          'X-Chunk-Offset': String(offset),
          'X-Total-Size': String(file.size),
          'X-Upload-Id': uploadId,
        },
        body: blob,
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error((errBody as { error?: string }).error || `อัปโหลดล้มเหลว (${res.status})`);
      }

      const chunkElapsed = Math.max(0.01, (performance.now() - chunkStart) / 1000);
      const chunkSpeed = blob.size / (1024 * 1024) / chunkElapsed;

      // Auto-tune concurrency (2..6 streams)
      if (prevChunkSpeed > 0) {
        if (chunkSpeed < prevChunkSpeed * 0.65 && activeStreams > 2) {
          activeStreams -= 1;
        } else if (chunkSpeed > prevChunkSpeed * 1.15 && activeStreams < 6) {
          activeStreams += 1;
        }
      }
      prevChunkSpeed = chunkSpeed;

      loadedBytes = Math.min(file.size, loadedBytes + blob.size);
      emitState('active');
    };

    // Execute worker pool
    let cursor = 0;
    const workers = Array.from({ length: Math.min(activeStreams, pendingOffsets.length) }, async () => {
      while (cursor < pendingOffsets.length) {
        const idx = cursor++;
        await uploadOneChunk(pendingOffsets[idx]);
      }
    });

    await Promise.all(workers);
    loadedBytes = file.size;
    emitState('done');
  } catch (err) {
    emitState('error', (err as Error).message);
    throw err;
  } finally {
    await wakeLock?.release().catch(() => {});
  }
}

/**
 * Triggers Zero-Compression Level-0 ZIP streaming download for multiple selected paths.
 */
export async function downloadZipStream(
  paths: string[],
  authToken: string
): Promise<void> {
  const res = await fetch('/api/transfer/zip', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'AeroLAN',
      Authorization: `Bearer ${authToken}`,
    },
    body: JSON.stringify({ paths }),
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { error?: string }).error || 'ไม่สามารถสร้างไฟล์ ZIP ได้');
  }

  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `AeroLAN-Files-${paths.length}.zip`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
