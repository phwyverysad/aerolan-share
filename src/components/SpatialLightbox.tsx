import React, { useEffect, useRef, useState } from 'react';
import type { FileEntry } from '../types';
import { CATEGORY_ACCENTS, formatBytes, formatDateThai } from '../utils/format';
import { CategoryFileIcon, CloseIcon, DownloadIcon } from './SvgIcons';

interface SpatialLightboxProps {
  entry: FileEntry | null;
  originRect: DOMRect | null;
  authToken: string;
  onClose: () => void;
}

const TEXT_PREVIEW_EXTS = new Set(['.txt', '.md', '.json', '.csv', '.ts', '.tsx', '.js', '.html', '.css']);

export const SpatialLightbox: React.FC<SpatialLightboxProps> = ({
  entry,
  originRect,
  authToken,
  onClose,
}) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const [textContent, setTextContent] = useState<string | null>(null);
  const [textLoading, setTextLoading] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const touchStartY = useRef<number | null>(null);

  // FLIP Shared-Element Entry Animation using Web Animations API (WAAPI)
  useEffect(() => {
    if (!entry || !modalRef.current) return;
    const el = modalRef.current;

    if (originRect && typeof el.animate === 'function') {
      const targetRect = el.getBoundingClientRect();
      const dx = originRect.left + originRect.width / 2 - (targetRect.left + targetRect.width / 2);
      const dy = originRect.top + originRect.height / 2 - (targetRect.top + targetRect.height / 2);
      const sx = Math.max(0.18, originRect.width / Math.max(1, targetRect.width));
      const sy = Math.max(0.18, originRect.height / Math.max(1, targetRect.height));

      el.animate(
        [
          { transform: `translate3d(${dx}px, ${dy}px, 0) scale(${sx}, ${sy})`, opacity: 0.35 },
          { transform: 'translate3d(0, 0, 0) scale(1, 1)', opacity: 1 },
        ],
        {
          duration: 340,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'none',
        }
      );
    }
  }, [entry, originRect]);

  // Escape key closes lightbox
  useEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entry, onClose]);

  // Load text content for document previews
  useEffect(() => {
    if (!entry || !TEXT_PREVIEW_EXTS.has(entry.ext)) {
      setTextContent(null);
      return;
    }
    let cancelled = false;
    setTextLoading(true);
    fetch(`/api/transfer/download?path=${encodeURIComponent(entry.path)}`, {
      headers: { Authorization: `Bearer ${authToken}` },
      credentials: 'include',
    })
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error('load failed'))))
      .then((txt) => {
        if (!cancelled) setTextContent(txt.slice(0, 60000));
      })
      .catch(() => {
        if (!cancelled) setTextContent('ไม่สามารถอ่านเนื้อหาไฟล์นี้ได้');
      })
      .finally(() => {
        if (!cancelled) setTextLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [entry, authToken]);

  if (!entry) return null;

  const streamUrl = `/api/transfer/download?path=${encodeURIComponent(entry.path)}&token=${encodeURIComponent(authToken)}`;
  const downloadUrl = `${streamUrl}&download=1`;
  const accent = CATEGORY_ACCENTS[entry.category];

  // Swipe-down to dismiss on iOS touch
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      touchStartY.current = e.touches[0].clientY;
    }
  };
  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartY.current === null) return;
    const dy = e.touches[0].clientY - touchStartY.current;
    if (dy > 0) setDragOffsetY(dy);
  };
  const handleTouchEnd = () => {
    if (dragOffsetY > 95) {
      setDragOffsetY(0);
      touchStartY.current = null;
      onClose();
    } else {
      setDragOffsetY(0);
      touchStartY.current = null;
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`พรีวิวไฟล์ ${entry.name}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/35 backdrop-blur-md p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        ref={modalRef}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          transform: dragOffsetY > 0 ? `translate3d(0, ${dragOffsetY}px, 0) scale(${Math.max(0.88, 1 - dragOffsetY / 900)})` : undefined,
          transition: dragOffsetY === 0 ? 'transform 260ms cubic-bezier(0.22, 1, 0.36, 1)' : 'none',
        }}
        className="glass-surface-strong relative flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl shadow-2xl"
      >
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-900/6 px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <CategoryFileIcon category={entry.category} size={30} className="shrink-0" />
            <div className="min-w-0">
              <h2 className="truncate text-[15px] font-semibold text-slate-900">{entry.name}</h2>
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <span>{accent.labelTh}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{formatBytes(entry.size)}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{formatDateThai(entry.mtime)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadUrl}
              download={entry.name}
              className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white transition-transform hover:bg-slate-800 active:scale-[0.97] whitespace-nowrap shrink-0"
            >
              <DownloadIcon size={15} />
              <span>ดาวน์โหลด</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างพรีวิว"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-900/8 bg-white text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
            >
              <CloseIcon size={18} />
            </button>
          </div>
        </div>

        {/* Content Viewport */}
        <div className="flex-1 overflow-auto bg-[#F8FAFC] p-4 sm:p-6 flex items-center justify-center min-h-[320px]">
          {entry.category === 'image' && (
            <img
              src={streamUrl}
              alt={entry.name}
              referrerPolicy="no-referrer"
              className="max-h-[68dvh] max-w-full rounded-2xl object-contain shadow-sm border border-slate-900/6 bg-white"
            />
          )}

          {entry.category === 'video' && (
            <div className="w-full max-w-3xl">
              <video
                src={streamUrl}
                controls
                playsInline
                preload="metadata"
                className="max-h-[66dvh] w-full rounded-2xl bg-slate-950 shadow-md"
              />
              <p className="mt-2.5 text-center text-xs text-slate-500">
                สตรีมผ่าน HTTP Range (206 Partial Content) — เลื่อนข้ามช่วงเวลาได้ทันทีโดยไม่ต้องรอโหลดทั้งไฟล์
              </p>
            </div>
          )}

          {entry.category === 'audio' && (
            <div className="flex w-full max-w-md flex-col items-center rounded-2xl bg-white p-7 border border-slate-900/6 shadow-sm">
              <div className="flex h-20 items-end gap-1.5 mb-5" aria-hidden="true">
                {[0.4, 0.85, 0.6, 1, 0.72, 0.9, 0.5, 0.78, 0.45].map((h, i) => (
                  <span
                    key={i}
                    className="eq-bar w-2 rounded-full bg-amber-500/80"
                    style={{
                      height: `${Math.round(h * 64)}px`,
                      animationDelay: `${i * 110}ms`,
                    }}
                  />
                ))}
              </div>
              <p className="text-sm font-semibold text-slate-900 mb-4 text-center truncate max-w-full">
                {entry.name}
              </p>
              <audio src={streamUrl} controls className="w-full" />
            </div>
          )}

          {TEXT_PREVIEW_EXTS.has(entry.ext) && (
            <div className="w-full max-w-3xl self-stretch rounded-2xl bg-white p-5 border border-slate-900/6 shadow-xs overflow-auto max-h-[66dvh]">
              {textLoading ? (
                <div className="space-y-2.5 animate-pulse">
                  <div className="h-4 w-2/3 rounded bg-slate-200" />
                  <div className="h-4 w-full rounded bg-slate-100" />
                  <div className="h-4 w-5/6 rounded bg-slate-100" />
                </div>
              ) : (
                <pre className="whitespace-pre-wrap break-words font-mono-tabular text-[13px] leading-relaxed text-slate-800">
                  {textContent}
                </pre>
              )}
            </div>
          )}

          {entry.category !== 'image' &&
            entry.category !== 'video' &&
            entry.category !== 'audio' &&
            !TEXT_PREVIEW_EXTS.has(entry.ext) && (
              <div className="flex flex-col items-center text-center py-8">
                <CategoryFileIcon category={entry.category} size={64} />
                <p className="mt-4 text-base font-semibold text-slate-900">{entry.name}</p>
                <p className="mt-1 text-sm text-slate-500">
                  ไฟล์ประเภท {entry.ext || 'Binary'} ขนาด <span className="font-mono-tabular">{formatBytes(entry.size)}</span>
                </p>
                <a
                  href={downloadUrl}
                  download={entry.name}
                  className="mt-5 inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-medium text-white shadow-sm hover:bg-blue-700 transition-colors"
                >
                  <DownloadIcon size={17} />
                  <span>ดาวน์โหลดลงเครื่องด้วยความเร็วสูง</span>
                </a>
              </div>
            )}
        </div>
      </div>
    </div>
  );
};
