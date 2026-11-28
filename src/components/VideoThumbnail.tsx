import React, { useEffect, useRef, useState } from 'react';
import { CategoryFileIcon } from './SvgIcons';

interface CachedThumb {
  dataUrl: string;
  durationSec: number;
}

// In-memory LRU cache so virtual scrolling through hundreds of videos stays 60-120fps
const thumbCache = new Map<string, CachedThumb>();
const MAX_CACHE = 300;

// Bounded concurrency queue so 20+ video cards on screen never saturate browser video decoders
type CaptureJob = () => Promise<void>;
const jobQueue: CaptureJob[] = [];
let activeJobs = 0;
const MAX_CONCURRENT_DECODERS = 3;

function enqueueCapture(job: CaptureJob) {
  jobQueue.push(job);
  pumpQueue();
}

function pumpQueue() {
  while (activeJobs < MAX_CONCURRENT_DECODERS && jobQueue.length > 0) {
    const next = jobQueue.shift();
    if (!next) break;
    activeJobs++;
    next().finally(() => {
      activeJobs--;
      pumpQueue();
    });
  }
}

function formatDuration(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

function captureVideoFrame(src: string): Promise<CachedThumb | null> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.crossOrigin = 'anonymous';

    let settled = false;
    const finish = (result: CachedThumb | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.pause();
      video.removeAttribute('src');
      video.load();
      resolve(result);
    };

    const timer = setTimeout(() => finish(null), 9000);

    const drawFrame = () => {
      try {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh) {
          finish(null);
          return;
        }
        const targetW = Math.min(360, vw);
        const targetH = Math.max(1, Math.round((vh / vw) * targetW));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          finish(null);
          return;
        }
        ctx.drawImage(video, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        finish({ dataUrl, durationSec: video.duration || 0 });
      } catch {
        finish(null);
      }
    };

    video.onloadedmetadata = () => {
      const seekTarget =
        Number.isFinite(video.duration) && video.duration > 0
          ? Math.min(1.0, video.duration * 0.15)
          : 0.1;
      if (seekTarget > 0.05) {
        try {
          video.currentTime = seekTarget;
        } catch {
          drawFrame();
        }
      } else {
        video.onloadeddata = drawFrame;
      }
    };

    video.onseeked = drawFrame;
    video.onerror = () => finish(null);
    video.src = src;
  });
}

interface VideoThumbnailProps {
  filePath: string;
  mtime: number;
  authToken: string;
  alt: string;
  compact?: boolean;
}

export const VideoThumbnail: React.FC<VideoThumbnailProps> = ({
  filePath,
  mtime,
  authToken,
  alt,
  compact = false,
}) => {
  const cacheKey = `${filePath}::${mtime}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const [serverThumbFailed, setServerThumbFailed] = useState(false);
  const [cached, setCached] = useState<CachedThumb | null>(() => thumbCache.get(cacheKey) ?? null);
  const [clientFailed, setClientFailed] = useState(false);

  useEffect(() => {
    setServerThumbFailed(false);
    setClientFailed(false);
  }, [cacheKey, authToken]);

  // Only invoke client-side decoder if the server poster endpoint failed (e.g. host PC has no ffmpeg)
  useEffect(() => {
    if (!authToken || !serverThumbFailed) return;
    const hit = thumbCache.get(cacheKey);
    if (hit) {
      setCached(hit);
      return;
    }

    let cancelled = false;
    const el = containerRef.current;
    if (!el) return;

    const startCapture = () => {
      const url = `/api/transfer/download?path=${encodeURIComponent(filePath)}&token=${encodeURIComponent(authToken)}`;
      enqueueCapture(async () => {
        if (cancelled) return;
        const existing = thumbCache.get(cacheKey);
        if (existing) {
          if (!cancelled) setCached(existing);
          return;
        }
        const result = await captureVideoFrame(url);
        if (cancelled) return;
        if (result) {
          if (thumbCache.size >= MAX_CACHE) {
            const oldestKey = thumbCache.keys().next().value;
            if (oldestKey) thumbCache.delete(oldestKey);
          }
          thumbCache.set(cacheKey, result);
          setCached(result);
        } else {
          setClientFailed(true);
        }
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          startCapture();
        }
      },
      { rootMargin: '160px' }
    );
    observer.observe(el);

    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [cacheKey, filePath, authToken, serverThumbFailed]);

  const serverUrl =
    authToken && !serverThumbFailed
      ? `/api/thumb?path=${encodeURIComponent(filePath)}&v=${mtime}&token=${encodeURIComponent(authToken)}`
      : null;

  const imgSrc = serverUrl || (cached && !clientFailed ? cached.dataUrl : null);
  const durationLabel = cached?.durationSec ? formatDuration(cached.durationSec) : '';

  return (
    <div ref={containerRef} className="relative h-full w-full flex items-center justify-center overflow-hidden bg-slate-900/5">
      {imgSrc ? (
        <>
          <img
            src={imgSrc}
            alt={alt}
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => {
              if (serverUrl) {
                setServerThumbFailed(true);
              } else {
                setClientFailed(true);
              }
            }}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
          />
          <div
            className={`pointer-events-none absolute flex items-center justify-center rounded-full bg-slate-950/55 text-white backdrop-blur-xs transition-transform duration-200 group-hover:scale-110 ${
              compact ? 'h-6 w-6' : 'h-9 w-9'
            }`}
            aria-hidden="true"
          >
            <svg width={compact ? 11 : 15} height={compact ? 11 : 15} viewBox="0 0 24 24" fill="currentColor">
              <path d="M8 5.5L19 12L8 18.5V5.5Z" />
            </svg>
          </div>
          {!compact && durationLabel && (
            <span className="pointer-events-none absolute right-2 bottom-2 rounded-md bg-slate-950/72 px-1.5 py-0.5 font-mono-tabular text-[10.5px] font-medium text-white backdrop-blur-xs">
              {durationLabel}
            </span>
          )}
        </>
      ) : (
        <CategoryFileIcon
          category="video"
          size={compact ? 26 : 44}
          className="transition-transform duration-300 group-hover:scale-105"
        />
      )}
    </div>
  );
};
