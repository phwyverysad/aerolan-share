import React, { useRef, useState } from 'react';
import type { FileEntry, ViewMode } from '../types';
import { CATEGORY_ACCENTS, formatBytes, formatDateThai } from '../utils/format';
import { CategoryFileIcon, CheckIcon, DragGripIcon } from './SvgIcons';

interface FileCardProps {
  entry: FileEntry;
  index: number;
  viewMode: ViewMode;
  selected: boolean;
  authToken: string;
  isDropTarget: boolean;
  readOnlyMode: boolean;
  onToggleSelect: (path: string, shiftKey?: boolean) => void;
  onOpen: (entry: FileEntry, originRect: DOMRect | null) => void;
  onDragStartItem: (e: React.DragEvent, entry: FileEntry) => void;
  onDragOverFolder: (e: React.DragEvent, folderPath: string) => void;
  onDragLeaveFolder: (folderPath: string) => void;
  onDropOnFolder: (e: React.DragEvent, folderPath: string) => void;
}

interface RippleState {
  id: number;
  x: number;
  y: number;
}

export const FileCard: React.FC<FileCardProps> = ({
  entry,
  index,
  viewMode,
  selected,
  authToken,
  isDropTarget,
  readOnlyMode,
  onToggleSelect,
  onOpen,
  onDragStartItem,
  onDragOverFolder,
  onDragLeaveFolder,
  onDropOnFolder,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [thumbFailed, setThumbFailed] = useState(false);
  const [ripples, setRipples] = useState<RippleState[]>([]);
  const accent = CATEGORY_ACCENTS[entry.category];

  React.useEffect(() => {
    if (authToken) setThumbFailed(false);
  }, [authToken]);

  const thumbUrl =
    entry.category === 'image' && !thumbFailed && Boolean(authToken)
      ? `/api/thumb?path=${encodeURIComponent(entry.path)}&token=${encodeURIComponent(authToken)}`
      : null;

  const cascadeDelay = `${Math.min(index * 18, 300)}ms`;

  // PC Cursor Spotlight & Subtle 3D Tilt
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse' || !cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    cardRef.current.style.setProperty('--mouse-x', `${x}px`);
    cardRef.current.style.setProperty('--mouse-y', `${y}px`);

    if (viewMode === 'grid') {
      const normX = (x / rect.width - 0.5) * 2;
      const normY = (y / rect.height - 0.5) * 2;
      const rotY = normX * 3.2;
      const rotX = -normY * 3.2;
      cardRef.current.style.transform = `perspective(900px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(-2px)`;
    }
  };

  const handlePointerLeave = () => {
    if (!cardRef.current) return;
    cardRef.current.style.transform = '';
  };

  // Tactile SVG Ripple on press
  const triggerRipple = (e: React.PointerEvent<HTMLElement>) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const id = Date.now() + Math.random();
    setRipples((prev) => [...prev.slice(-2), { id, x, y }]);
    setTimeout(() => {
      setRipples((prev) => prev.filter((r) => r.id !== id));
    }, 540);
  };

  const handlePrimaryActivate = () => {
    const rect = cardRef.current?.getBoundingClientRect() ?? null;
    onOpen(entry, rect);
  };

  const folderDragProps = entry.isDir
    ? {
        onDragOver: (e: React.DragEvent) => onDragOverFolder(e, entry.path),
        onDragLeave: () => onDragLeaveFolder(entry.path),
        onDrop: (e: React.DragEvent) => onDropOnFolder(e, entry.path),
      }
    : {};

  if (viewMode === 'list') {
    return (
      <div
        ref={cardRef}
        draggable={!readOnlyMode}
        onDragStart={(e) => onDragStartItem(e, entry)}
        {...folderDragProps}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={
          {
            animationDelay: cascadeDelay,
            '--card-accent-glow': accent.borderGlow,
          } as React.CSSProperties
        }
        className={`group paper-card animate-cascade relative flex items-center gap-3 rounded-2xl px-3.5 py-2.5 overflow-hidden ${
          selected ? 'ring-2 ring-blue-500/70 bg-blue-50/35' : ''
        } ${isDropTarget ? 'ring-2 ring-blue-500 bg-blue-50/60 scale-[1.01]' : ''}`}
      >
        {/* SVG Ripple Layer */}
        <svg className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden="true">
          {ripples.map((r) => (
            <circle
              key={r.id}
              cx={r.x}
              cy={r.y}
              r="2"
              fill="none"
              stroke={accent.hex}
              className="svg-ripple-circle"
            />
          ))}
        </svg>

        {/* Selection checkbox (44px tap hitbox) */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(entry.path, e.shiftKey);
          }}
          aria-label={selected ? `ยกเลิกเลือก ${entry.name}` : `เลือก ${entry.name}`}
          aria-pressed={selected}
          className="relative z-10 flex h-11 w-11 -ml-1.5 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-blue-500"
        >
          <span
            className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
              selected
                ? 'border-blue-500 bg-blue-500 text-white'
                : 'border-slate-300 bg-white text-transparent group-hover:border-slate-400'
            }`}
          >
            <CheckIcon size={13} />
          </span>
        </button>

        {/* Main clickable row button */}
        <button
          type="button"
          onPointerDown={triggerRipple}
          onClick={handlePrimaryActivate}
          aria-label={entry.isDir ? `เปิดโฟลเดอร์ ${entry.name}` : `เปิดดู ${entry.name}`}
          className="relative z-10 flex min-w-0 flex-1 items-center gap-3.5 text-left py-1 focus-visible:outline-2 focus-visible:outline-blue-500 rounded-lg"
        >
          <div className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-50 border border-slate-900/5">
            {thumbUrl ? (
              <img
                src={thumbUrl}
                alt={entry.name}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setThumbFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <CategoryFileIcon
                category={entry.category}
                size={28}
                isDropTarget={isDropTarget}
              />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold text-slate-900">{entry.name}</p>
            <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500">
              <span>{accent.labelTh}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-tabular">
                {entry.isDir ? `${entry.itemCount ?? 0} รายการ` : formatBytes(entry.size)}
              </span>
              <span className="hidden sm:inline" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline tabular-nums">{formatDateThai(entry.mtime)}</span>
            </div>
          </div>
        </button>

        {!readOnlyMode && (
          <div
            className="drag-handle-touch hidden sm:flex h-9 w-8 shrink-0 cursor-grab items-center justify-center text-slate-300 transition-colors group-hover:text-slate-500 active:cursor-grabbing"
            title="ลากเพื่อย้ายเข้าโฟลเดอร์"
            aria-hidden="true"
          >
            <DragGripIcon size={15} />
          </div>
        )}
      </div>
    );
  }

  // Grid Card Variant
  return (
    <div
      ref={cardRef}
      draggable={!readOnlyMode}
      onDragStart={(e) => onDragStartItem(e, entry)}
      {...folderDragProps}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={
        {
          animationDelay: cascadeDelay,
          '--card-accent-glow': accent.borderGlow,
        } as React.CSSProperties
      }
      className={`group paper-card animate-cascade relative flex flex-col rounded-2xl p-3 overflow-hidden select-none ${
        selected ? 'ring-2 ring-blue-500/80 bg-blue-50/25' : ''
      } ${isDropTarget ? 'ring-2 ring-blue-500 bg-blue-50/60 scale-[1.02]' : ''}`}
    >
      {/* SVG Ripple Layer */}
      <svg className="pointer-events-none absolute inset-0 h-full w-full z-0" aria-hidden="true">
        {ripples.map((r) => (
          <circle
            key={r.id}
            cx={r.x}
            cy={r.y}
            r="2"
            fill="none"
            stroke={accent.hex}
            className="svg-ripple-circle"
          />
        ))}
      </svg>

      {/* Top-right selection hitbox (44x44 for iOS touch ergonomics) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleSelect(entry.path, e.shiftKey);
        }}
        aria-label={selected ? `ยกเลิกเลือก ${entry.name}` : `เลือก ${entry.name}`}
        aria-pressed={selected}
        className={`absolute top-1.5 right-1.5 z-20 flex h-11 w-11 items-center justify-center rounded-xl transition-opacity focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-blue-500 ${
          selected ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
        }`}
      >
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-md border shadow-xs transition-all ${
            selected
              ? 'border-blue-500 bg-blue-500 text-white scale-105'
              : 'border-slate-300/90 bg-white/90 text-transparent hover:border-slate-400'
          }`}
        >
          <CheckIcon size={13} />
        </span>
      </button>

      {/* Card interactive trigger */}
      <button
        type="button"
        onPointerDown={triggerRipple}
        onClick={handlePrimaryActivate}
        aria-label={entry.isDir ? `เปิดโฟลเดอร์ ${entry.name}` : `เปิดดู ${entry.name}`}
        className="relative z-10 flex flex-1 flex-col text-left focus-visible:outline-2 focus-visible:outline-blue-500 rounded-xl"
      >
        {/* Visual Preview Area */}
        <div
          className="relative flex h-28 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-900/5 transition-colors"
          style={{
            backgroundColor: thumbUrl ? '#F1F5F9' : accent.softBg,
          }}
        >
          {thumbUrl ? (
            <img
              src={thumbUrl}
              alt={entry.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setThumbFailed(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
            />
          ) : (
            <CategoryFileIcon
              category={entry.category}
              size={entry.isDir ? 52 : 44}
              isDropTarget={isDropTarget}
              className="transition-transform duration-300 group-hover:scale-105"
            />
          )}

          {isDropTarget && (
            <div className="absolute inset-0 flex items-end justify-center bg-blue-500/10 pb-2">
              <span className="text-xs font-semibold text-blue-700 bg-white/90 px-2.5 py-0.5 rounded-md shadow-xs">
                ปล่อยเพื่อย้ายเข้าโฟลเดอร์นี้
              </span>
            </div>
          )}
        </div>

        {/* Clean Unboxed Metadata (Zero-Pill discipline) */}
        <div className="mt-2.5 min-w-0">
          <p className="truncate text-[13.5px] font-semibold text-slate-900 leading-snug" title={entry.name}>
            {entry.name}
          </p>
          <div className="mt-1 flex items-center gap-1.5 text-[11.5px] text-slate-500">
            <span className="font-mono-tabular truncate">
              {entry.isDir ? `${entry.itemCount ?? 0} รายการ` : formatBytes(entry.size)}
            </span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{accent.labelTh}</span>
          </div>
        </div>
      </button>
    </div>
  );
};
