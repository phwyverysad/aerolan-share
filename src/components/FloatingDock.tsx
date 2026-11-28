import React from 'react';
import type { DevicePerspective } from '../types';
import { formatEta } from '../utils/format';
import type { TelemetrySnapshot } from '../utils/transferEngine';
import {
  AnimatedTrashIcon,
  ClipboardIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  FolderPlusIcon,
  MoveIcon,
  RenameIcon,
  StagingTrayIcon,
  TelemetrySparkline,
  UploadIcon,
} from './SvgIcons';

interface FloatingDockProps {
  selectedCount: number;
  perspective: DevicePerspective;
  readOnlyMode: boolean;
  trashCount: number;
  stagedCount: number;
  telemetry: TelemetrySnapshot | null;
  onUploadClick: () => void;
  onStageClick: () => void;
  onNewFolderClick: () => void;
  onClipboardClick: () => void;
  onTrashClick: () => void;
  onCopySelected: () => void;
  onMoveSelected: () => void;
  onRenameSelected: () => void;
  onDownloadSelected: () => void;
  onDeleteSelected: () => void;
  onClearSelection: () => void;
}

export const FloatingDock: React.FC<FloatingDockProps> = ({
  selectedCount,
  perspective,
  readOnlyMode,
  trashCount,
  stagedCount,
  telemetry,
  onUploadClick,
  onStageClick,
  onNewFolderClick,
  onClipboardClick,
  onTrashClick,
  onCopySelected,
  onMoveSelected,
  onRenameSelected,
  onDownloadSelected,
  onDeleteSelected,
  onClearSelection,
}) => {
  const isTransferring = Boolean(telemetry && telemetry.direction !== 'idle');

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3">
      <div
        role="toolbar"
        aria-label={selectedCount > 0 ? 'คำสั่งจัดการไฟล์ที่เลือก' : 'แถบคำสั่งหลัก'}
        className="floating-dock glass-surface-strong pointer-events-auto relative mb-4 flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-2"
      >
        {selectedCount > 0 ? (
          /* Spring-Morphed Selection Action Bar */
          <div className="flex items-center gap-1 overflow-x-auto max-w-[92vw] px-1">
            <span className="px-2.5 text-xs font-semibold text-slate-900 whitespace-nowrap shrink-0 tabular-nums">
              เลือก {selectedCount} รายการ
            </span>
            <span className="h-5 w-px bg-slate-900/10 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={onDownloadSelected}
              className="inline-flex h-11 items-center gap-1.5 rounded-full bg-slate-900 px-4 text-xs font-medium text-white transition-transform hover:bg-slate-800 active:scale-[0.96] whitespace-nowrap shrink-0"
            >
              <DownloadIcon size={16} />
              <span>{selectedCount > 1 ? 'โหลด ZIP (Level 0)' : 'ดาวน์โหลด'}</span>
            </button>

            {!readOnlyMode && (
              <>
                <button
                  type="button"
                  onClick={onCopySelected}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <CopyIcon size={16} />
                  <span className="hidden sm:inline">คัดลอก</span>
                </button>

                <button
                  type="button"
                  onClick={onMoveSelected}
                  className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <MoveIcon size={16} />
                  <span className="hidden sm:inline">ย้าย</span>
                </button>

                {selectedCount === 1 && (
                  <button
                    type="button"
                    onClick={onRenameSelected}
                    className="inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    <RenameIcon size={16} />
                    <span className="hidden sm:inline">เปลี่ยนชื่อ</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onDeleteSelected}
                  aria-label="ย้ายไฟล์ที่เลือกลงถังขยะ"
                  className="group/trash inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 whitespace-nowrap shrink-0"
                >
                  <AnimatedTrashIcon size={16} />
                  <span className="hidden sm:inline">ลบ</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClearSelection}
              aria-label="ยกเลิกการเลือกทั้งหมด"
              className="flex h-11 w-11 items-center justify-center rounded-full text-slate-500 hover:bg-slate-900/6 hover:text-slate-900 shrink-0"
            >
              <CloseIcon size={16} />
            </button>
          </div>
        ) : (
          /* Resting Capsule Dock + Live Telemetry Speedometer */
          <div className="flex items-center gap-1.5">
            {isTransferring && telemetry ? (
              <div className="flex items-center gap-3 px-2.5 py-0.5">
                <TelemetrySparkline points={telemetry.history} progress={telemetry.progress} />
                <div className="min-w-0 pr-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 font-mono-tabular">
                    <span>{telemetry.speedMBps.toFixed(1)} MB/s</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-blue-600">{Math.round(telemetry.progress)}%</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate max-w-[170px]">
                    <span className="truncate">{telemetry.activeFileName}</span>
                    <span>·</span>
                    <span className="tabular-nums shrink-0">{formatEta(telemetry.etaSeconds)}</span>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {!readOnlyMode && (
                  <button
                    type="button"
                    onClick={onUploadClick}
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-slate-900 px-4.5 text-xs font-medium text-white shadow-xs transition-transform hover:bg-slate-800 active:scale-[0.96] whitespace-nowrap shrink-0"
                  >
                    <UploadIcon size={16} />
                    <span>อัปโหลดไฟล์</span>
                  </button>
                )}

                {perspective === 'ios' && (
                  <button
                    type="button"
                    onClick={onStageClick}
                    className="inline-flex h-11 items-center gap-1.5 rounded-full bg-blue-600 px-4 text-xs font-medium text-white transition-transform hover:bg-blue-700 active:scale-[0.96] whitespace-nowrap shrink-0"
                  >
                    <StagingTrayIcon size={16} />
                    <span>พักคิวให้ PC ดึง</span>
                    {stagedCount > 0 && (
                      <span className="font-mono-tabular text-[11px] opacity-90">({stagedCount})</span>
                    )}
                  </button>
                )}

                {!readOnlyMode && (
                  <button
                    type="button"
                    onClick={onNewFolderClick}
                    aria-label="สร้างโฟลเดอร์ใหม่"
                    className="inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    <FolderPlusIcon size={17} />
                    <span className="hidden sm:inline">โฟลเดอร์ใหม่</span>
                  </button>
                )}

                <span className="h-5 w-px bg-slate-900/10" aria-hidden="true" />

                <button
                  type="button"
                  onClick={onClipboardClick}
                  aria-label="เปิดคลิปบอร์ดวง LAN"
                  className="inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <ClipboardIcon size={17} />
                  <span className="hidden sm:inline">คลิปบอร์ด LAN</span>
                </button>

                <button
                  type="button"
                  onClick={onTrashClick}
                  aria-label={`เปิดถังขยะ (${trashCount} รายการ)`}
                  className="group/trash inline-flex h-11 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <AnimatedTrashIcon size={16} />
                  {trashCount > 0 && (
                    <span className="font-mono-tabular text-[11px] font-semibold text-rose-600">
                      {trashCount}
                    </span>
                  )}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
