import React, { useRef, useState } from 'react';
import type { DevicePerspective, FileEntry, ViewMode } from '../types';
import { CATEGORY_ACCENTS, formatBytes, formatDateThai } from '../utils/format';
import { CategoryFileIcon, CheckIcon, DragGripIcon, EyeIcon, MoreVerticalIcon } from './SvgIcons';
import { VideoThumbnail } from './VideoThumbnail';

interface FileCardProps {
  entry: FileEntry;
  index: number;
  viewMode: ViewMode;
  perspective: DevicePerspective;
  selected: boolean;
  isCut: boolean;
  authToken: string;
  isDropTarget: boolean;
  readOnlyMode: boolean;
  onCardClick: (entry: FileEntry, e: React.MouseEvent, originRect: DOMRect | null) => void;
  onToggleSelect: (path: string, shiftKey?: boolean) => void;
  onOpen: (entry: FileEntry, originRect: DOMRect | null) => void;
  onContextMenu: (e: React.MouseEvent, entry: FileEntry) => void;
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
  perspective,
  selected,
  isCut,
  authToken,
  isDropTarget,
  readOnlyMode,
  onCardClick,
  onToggleSelect,
  onOpen,
  onContextMenu,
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
      ? `/api/thumb?path=${encodeURIComponent(entry.path)}&v=${entry.mtime}&token=${encodeURIComponent(authToken)}`
      : null;

  const cascadeDelay = `${Math.min(index * 16, 260)}ms`;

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
      const rotY = normX * 2.8;
      const rotX = -normY * 2.8;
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
    }, 520);
  };

  const handlePrimaryClick = (e: React.MouseEvent) => {
    const rect = cardRef.current?.getBoundingClientRect() ?? null;
    onCardClick(entry, e, rect);
  };

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const rect = cardRef.current?.getBoundingClientRect() ?? null;
    onOpen(entry, rect);
  };

  const openContextFromButton = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    const synthetic = {
      ...e,
      clientX: rect.right,
      clientY: rect.bottom + 4,
      preventDefault: () => e.preventDefault(),
      stopPropagation: () => e.stopPropagation(),
    } as React.MouseEvent;
    onContextMenu(synthetic, entry);
  };

  const folderDragProps = entry.isDir
    ? {
        onDragOver: (e: React.DragEvent) => onDragOverFolder(e, entry.path),
        onDragLeave: () => onDragLeaveFolder(entry.path),
        onDrop: (e: React.DragEvent) => onDropOnFolder(e, entry.path),
      }
    : {};

  const renderMediaPreview = (compact: boolean) => {
    if (thumbUrl) {
      return (
        <img
          src={thumbUrl}
          alt={entry.name}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setThumbFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
        />
      );
    }
    if (entry.category === 'video') {
      return (
        <VideoThumbnail
          filePath={entry.path}
          mtime={entry.mtime}
          authToken={authToken}
          alt={entry.name}
          compact={compact}
        />
      );
    }
    return (
      <CategoryFileIcon
        category={entry.category}
        size={compact ? 28 : entry.isDir ? 52 : 44}
        isDropTarget={isDropTarget}
        className="transition-transform duration-300 group-hover:scale-105"
      />
    );
  };

  if (viewMode === 'list') {
    return (
      <div
        ref={cardRef}
        data-file-card="true"
        data-entry-path={entry.path}
        draggable={!readOnlyMode}
        onDragStart={(e) => onDragStartItem(e, entry)}
        onContextMenu={(e) => onContextMenu(e, entry)}
        {...folderDragProps}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        style={
          {
            animationDelay: cascadeDelay,
            '--card-accent-glow': accent.borderGlow,
          } as React.CSSProperties
        }
        className={`group paper-card animate-cascade relative flex items-center gap-3 rounded-2xl px-3.5 py-2 overflow-hidden select-none ${
          selected ? 'ring-2 ring-blue-500/80 bg-blue-50/40' : ''
        } ${isCut ? 'opacity-55 border-dashed border-slate-400' : ''} ${
          isDropTarget ? 'ring-2 ring-blue-500 bg-blue-50/60 scale-[1.01]' : ''
        }`}
      >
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

        {/* Selection checkbox */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleSelect(entry.path, e.shiftKey);
          }}
          aria-label={selected ? `ยกเลิกเลือก ${entry.name}` : `เลือก ${entry.name}`}
          aria-pressed={selected}
          className="relative z-10 flex h-10 w-10 -ml-1 shrink-0 items-center justify-center rounded-xl focus-visible:outline-2 focus-visible:outline-blue-500"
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

        {/* Main interactive trigger */}
        <button
          type="button"
          onPointerDown={triggerRipple}
          onClick={handlePrimaryClick}
          onDoubleClick={handleDoubleClick}
          aria-label={entry.isDir ? `เปิดโฟลเดอร์ ${entry.name}` : `เปิดดู ${entry.name}`}
          className="relative z-10 flex min-w-0 flex-1 items-center gap-3.5 text-left py-1 focus-visible:outline-2 focus-visible:outline-blue-500 rounded-lg"
        >
          <div className="relative flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-50 border border-slate-900/5">
            {renderMediaPreview(true)}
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

        {/* Quick Open + Context Menu Button */}
        <div className="relative z-10 flex items-center gap-1 shrink-0">
          {perspective === 'host' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const rect = cardRef.current?.getBoundingClientRect() ?? null;
                onOpen(entry, rect);
              }}
              aria-label={`เปิดพรีวิว ${entry.name}`}
              title={entry.isDir ? 'เปิดโฟลเดอร์' : 'เปิดดูตัวอย่าง'}
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 opacity-0 transition-all group-hover:opacity-100 hover:bg-slate-900/6 hover:text-slate-900"
            >
              <EyeIcon size={16} />
            </button>
          )}
          <button
            type="button"
            onClick={openContextFromButton}
            aria-label={`เมนูเพิ่มเติมของ ${entry.name}`}
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-900/6 hover:text-slate-900"
          >
            <MoreVerticalIcon size={16} />
          </button>
          {!readOnlyMode && (
            <div
              className="drag-handle-touch hidden md:flex h-9 w-7 cursor-grab items-center justify-center text-slate-300 group-hover:text-slate-500 active:cursor-grabbing"
              title="ลากเพื่อย้ายเข้าโฟลเดอร์"
              aria-hidden="true"
            >
              <DragGripIcon size={15} />
            </div>
          )}
        </div>
      </div>
    );
  }

  // Grid Card Variant
  return (
    <div
      ref={cardRef}
      data-file-card="true"
      data-entry-path={entry.path}
      draggable={!readOnlyMode}
      onDragStart={(e) => onDragStartItem(e, entry)}
      onContextMenu={(e) => onContextMenu(e, entry)}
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
        selected ? 'ring-2 ring-blue-500/85 bg-blue-50/35' : ''
      } ${isCut ? 'opacity-55 border-dashed border-slate-400' : ''} ${
        isDropTarget ? 'ring-2 ring-blue-500 bg-blue-50/60 scale-[1.02]' : ''
      }`}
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

      {/* Top-left quick checkbox (44px tap zone) */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onToggleSelect(entry.path, e.shiftKey);
        }}
        aria-label={selected ? `ยกเลิกเลือก ${entry.name}` : `เลือก ${entry.name}`}
        aria-pressed={selected}
        className={`absolute top-1.5 left-1.5 z-20 flex h-10 w-10 items-center justify-center rounded-xl transition-opacity focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-blue-500 ${
          selected ? 'opacity-100' : 'opacity-100 sm:opacity-0 sm:group-hover:opacity-100'
        }`}
      >
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-md border shadow-xs transition-all ${
            selected
              ? 'border-blue-500 bg-blue-500 text-white scale-105'
              : 'border-slate-300/90 bg-white/95 text-transparent hover:border-slate-400'
          }`}
        >
          <CheckIcon size={13} />
        </span>
      </button>

      {/* Top-right context menu & quick preview buttons */}
      <div className="absolute top-2 right-2 z-20 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
        {perspective === 'host' && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const rect = cardRef.current?.getBoundingClientRect() ?? null;
              onOpen(entry, rect);
            }}
            aria-label={`เปิดพรีวิว ${entry.name}`}
            title={entry.isDir ? 'เปิดโฟลเดอร์' : 'เปิดดูตัวอย่าง'}
            className="hidden sm:flex h-8 w-8 items-center justify-center rounded-lg bg-white/90 text-slate-700 shadow-xs border border-slate-900/8 backdrop-blur-xs hover:bg-white hover:text-slate-950"
          >
            <EyeIcon size={15} />
          </button>
        )}
        <button
          type="button"
          onClick={openContextFromButton}
          aria-label={`เมนูเพิ่มเติมของ ${entry.name}`}
          title="เมนูคลิกขวา"
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/90 text-slate-700 shadow-xs border border-slate-900/8 backdrop-blur-xs hover:bg-white hover:text-slate-950"
        >
          <MoreVerticalIcon size={15} />
        </button>
      </div>

      {/* Main Card Body */}
      <button
        type="button"
        onPointerDown={triggerRipple}
        onClick={handlePrimaryClick}
        onDoubleClick={handleDoubleClick}
        aria-label={entry.isDir ? `เปิดโฟลเดอร์ ${entry.name}` : `เปิดดู ${entry.name}`}
        className="relative z-10 flex flex-1 flex-col text-left focus-visible:outline-2 focus-visible:outline-blue-500 rounded-xl"
      >
        {/* Real Media / Folder Preview Area */}
        <div
          className="relative flex h-28 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-900/6 transition-colors"
          style={{
            backgroundColor:
              thumbUrl || entry.category === 'video' ? '#F1F5F9' : accent.softBg,
          }}
        >
          {renderMediaPreview(false)}

          {isDropTarget && (
            <div className="absolute inset-0 flex items-end justify-center bg-blue-500/12 pb-2">
              <span className="text-xs font-semibold text-blue-700 bg-white/95 px-2.5 py-0.5 rounded-md shadow-xs">
                ปล่อยเพื่อย้ายเข้าโฟลเดอร์นี้
              </span>
            </div>
          )}
        </div>

        {/* Clean Unboxed Metadata */}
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
