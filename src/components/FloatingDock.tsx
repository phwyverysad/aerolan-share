import React from 'react';
import type { DevicePerspective } from '../types';
import { formatEta } from '../utils/format';
import type { TelemetrySnapshot } from '../utils/transferEngine';
import {
  AnimatedTrashIcon,
  ClipboardIcon,
  CloseIcon,
  CopyIcon,
  CutIcon,
  DownloadIcon,
  FileUploadIcon,
  FolderPlusIcon,
  FolderUploadIcon,
  MoveIcon,
  PasteIcon,
  RenameIcon,
  StagingTrayIcon,
  TelemetrySparkline,
} from './SvgIcons';

interface FloatingDockProps {
  selectedCount: number;
  perspective: DevicePerspective;
  readOnlyMode: boolean;
  trashCount: number;
  stagedCount: number;
  fileClipboardCount: number;
  fileClipboardMode: 'copy' | 'cut' | null;
  telemetry: TelemetrySnapshot | null;
  onUploadFilesClick: () => void;
  onUploadFolderClick: () => void;
  onStageClick: () => void;
  onNewFolderClick: () => void;
  onClipboardClick: () => void;
  onTrashClick: () => void;
  onCutSelected: () => void;
  onCopySelected: () => void;
  onPasteHere: () => void;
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
  fileClipboardCount,
  fileClipboardMode,
  telemetry,
  onUploadFilesClick,
  onUploadFolderClick,
  onStageClick,
  onNewFolderClick,
  onClipboardClick,
  onTrashClick,
  onCutSelected,
  onCopySelected,
  onPasteHere,
  onMoveSelected,
  onRenameSelected,
  onDownloadSelected,
  onDeleteSelected,
  onClearSelection,
}) => {
  const isTransferring = Boolean(telemetry && telemetry.direction !== 'idle');

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-2.5 sm:px-4">
      <div
        role="toolbar"
        aria-label={selectedCount > 0 ? 'คำสั่งจัดการไฟล์ที่เลือก' : 'แถบคำสั่งหลัก'}
        className="floating-dock glass-surface-strong pointer-events-auto relative mb-3.5 sm:mb-4 flex max-w-full items-center gap-1.5 rounded-full px-2 sm:px-2.5 py-2"
      >
        {selectedCount > 0 ? (
          /* Spring-Morphed Selection Action Bar */
          <div className="flex items-center gap-1 overflow-x-auto max-w-[94vw] px-1">
            <span className="px-2 text-xs font-semibold text-slate-900 whitespace-nowrap shrink-0 tabular-nums">
              เลือก {selectedCount}
            </span>
            <span className="h-5 w-px bg-slate-900/10 shrink-0" aria-hidden="true" />

            <button
              type="button"
              onClick={onDownloadSelected}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-slate-900 px-3.5 text-xs font-medium text-white transition-transform hover:bg-slate-800 active:scale-[0.96] whitespace-nowrap shrink-0"
            >
              <DownloadIcon size={15} />
              <span>{selectedCount > 1 ? 'โหลด ZIP' : 'ดาวน์โหลด'}</span>
            </button>

            {!readOnlyMode && (
              <>
                <button
                  type="button"
                  onClick={onCutSelected}
                  title="ตัด (Ctrl+X)"
                  aria-label="ตัดรายการที่เลือก"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <CutIcon size={15} />
                  <span className="hidden md:inline">ตัด</span>
                </button>

                <button
                  type="button"
                  onClick={onCopySelected}
                  title="คัดลอก (Ctrl+C)"
                  aria-label="คัดลอกรายการที่เลือก"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <CopyIcon size={15} />
                  <span className="hidden md:inline">คัดลอก</span>
                </button>

                <button
                  type="button"
                  onClick={onMoveSelected}
                  title="ย้ายไปยังโฟลเดอร์อื่น"
                  aria-label="ย้ายรายการที่เลือก"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <MoveIcon size={15} />
                  <span className="hidden md:inline">ย้าย</span>
                </button>

                {selectedCount === 1 && (
                  <button
                    type="button"
                    onClick={onRenameSelected}
                    title="เปลี่ยนชื่อ (F2)"
                    aria-label="เปลี่ยนชื่อรายการที่เลือก"
                    className="inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    <RenameIcon size={15} />
                    <span className="hidden md:inline">เปลี่ยนชื่อ</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onDeleteSelected}
                  title="ย้ายลงถังขยะ (Delete)"
                  aria-label="ย้ายไฟล์ที่เลือกลงถังขยะ"
                  className="group/trash inline-flex h-10 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 whitespace-nowrap shrink-0"
                >
                  <AnimatedTrashIcon size={15} />
                  <span className="hidden sm:inline">ลบ</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClearSelection}
              title="ยกเลิกการเลือก (Esc)"
              aria-label="ยกเลิกการเลือกทั้งหมด"
              className="flex h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-slate-900/6 hover:text-slate-900 shrink-0"
            >
              <CloseIcon size={16} />
            </button>
          </div>
        ) : (
          /* Resting Capsule Dock with Separated File vs Folder Upload Controls */
          <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto max-w-[94vw]">
            {isTransferring && telemetry ? (
              <div className="flex items-center gap-3 px-2.5 py-0.5">
                <TelemetrySparkline points={telemetry.history} progress={telemetry.progress} />
                <div className="min-w-0 pr-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 font-mono-tabular">
                    <span>{telemetry.speedMBps.toFixed(1)} MB/s</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-blue-600">{Math.round(telemetry.progress)}%</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 truncate max-w-[180px]">
                    <span className="truncate">{telemetry.activeFileName}</span>
                    <span>·</span>
                    <span className="tabular-nums shrink-0">{formatEta(telemetry.etaSeconds)}</span>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {!readOnlyMode && (
                  <div className="flex items-center gap-1 shrink-0" role="group" aria-label="เลือกอัปโหลดไฟล์หรือโฟลเดอร์">
                    <button
                      type="button"
                      onClick={onUploadFilesClick}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full bg-slate-900 px-3.5 sm:px-4 text-xs font-medium text-white shadow-xs transition-transform hover:bg-slate-800 active:scale-[0.96] whitespace-nowrap shrink-0"
                    >
                      <FileUploadIcon size={16} />
                      <span>เลือกไฟล์</span>
                    </button>

                    <button
                      type="button"
                      onClick={onUploadFolderClick}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full border border-slate-900/12 bg-white px-3 sm:px-3.5 text-xs font-medium text-slate-800 transition-all hover:bg-slate-50 hover:border-slate-900/20 active:scale-[0.96] whitespace-nowrap shrink-0"
                    >
                      <FolderUploadIcon size={16} className="text-blue-600" />
                      <span>เลือกโฟลเดอร์</span>
                    </button>
                  </div>
                )}

                {perspective === 'ios' && (
                  <button
                    type="button"
                    onClick={onStageClick}
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-blue-600 px-3.5 text-xs font-medium text-white transition-transform hover:bg-blue-700 active:scale-[0.96] whitespace-nowrap shrink-0"
                  >
                    <StagingTrayIcon size={15} />
                    <span>พักคิวให้ PC</span>
                    {stagedCount > 0 && (
                      <span className="font-mono-tabular text-[11px] opacity-90">({stagedCount})</span>
                    )}
                  </button>
                )}

                {!readOnlyMode && fileClipboardCount > 0 && (
                  <button
                    type="button"
                    onClick={onPasteHere}
                    title="วางรายการที่คัดลอก/ตัดไว้ (Ctrl+V)"
                    className="inline-flex h-10 items-center gap-1.5 rounded-full bg-blue-50 border border-blue-500/25 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-100 whitespace-nowrap shrink-0"
                  >
                    <PasteIcon size={15} />
                    <span>
                      {fileClipboardMode === 'cut' ? 'ย้ายมาวาง' : 'วางที่นี่'} ({fileClipboardCount})
                    </span>
                  </button>
                )}

                <span className="h-5 w-px bg-slate-900/10 shrink-0" aria-hidden="true" />

                {!readOnlyMode && (
                  <button
                    type="button"
                    onClick={onNewFolderClick}
                    title="สร้างโฟลเดอร์ใหม่"
                    aria-label="สร้างโฟลเดอร์ใหม่"
                    className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                  >
                    <FolderPlusIcon size={16} />
                    <span className="hidden md:inline">โฟลเดอร์ใหม่</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onClipboardClick}
                  title="คลิปบอร์ดวง LAN"
                  aria-label="เปิดคลิปบอร์ดวง LAN"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  <ClipboardIcon size={16} />
                  <span className="hidden lg:inline">คลิปบอร์ด LAN</span>
                </button>

                <button
                  type="button"
                  onClick={onTrashClick}
                  title="ถังขยะชั่วคราว"
                  aria-label={`เปิดถังขยะ (${trashCount} รายการ)`}
                  className="group/trash inline-flex h-10 items-center gap-1 rounded-full px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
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
