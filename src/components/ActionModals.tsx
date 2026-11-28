import React, { useEffect, useState } from 'react';
import type { FileEntry } from '../types';
import { AnimatedFolderIcon, CloseIcon } from './SvgIcons';

interface NamePromptModalProps {
  mode: 'mkdir' | 'rename' | null;
  initialValue?: string;
  onClose: () => void;
  onConfirm: (name: string) => Promise<void>;
}

export const NamePromptModal: React.FC<NamePromptModalProps> = ({
  mode,
  initialValue = '',
  onClose,
  onConfirm,
}) => {
  const [value, setValue] = useState(initialValue);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setValue(initialValue);
    setError(null);
  }, [initialValue, mode]);

  if (!mode) return null;

  const title = mode === 'mkdir' ? 'สร้างโฟลเดอร์ใหม่' : 'เปลี่ยนชื่อรายการ';
  const placeholder = mode === 'mkdir' ? 'ระบุชื่อโฟลเดอร์...' : 'ระบุชื่อไฟล์หรือโฟลเดอร์ใหม่...';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) {
      setError('กรุณาระบุชื่อก่อนบันทึก');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(value.trim());
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet glass-surface-strong w-full max-w-md rounded-3xl p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่าง"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-900/6"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        <label htmlFor="entry-name-input" className="sr-only">
          {mode === 'mkdir' ? 'ชื่อโฟลเดอร์ใหม่' : 'ชื่อรายการใหม่'}
        </label>
        <input
          id="entry-name-input"
          type="text"
          autoFocus
          value={value}
          onChange={(e) => setValue(e.target.value)}
          placeholder={placeholder}
          className="mt-4 h-12 w-full rounded-2xl border border-slate-900/12 bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
        />
        {error && <p className="mt-2 text-xs font-medium text-rose-600">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl px-4 text-xs font-medium text-slate-600 hover:bg-slate-900/6"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={submitting || !value.trim()}
            className="h-10 rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            {submitting ? 'กำลังบันทึก...' : 'ยืนยัน'}
          </button>
        </div>
      </form>
    </div>
  );
};

interface DestinationPickerModalProps {
  action: 'copy' | 'move' | null;
  selectedCount: number;
  currentPath: string;
  folders: FileEntry[];
  onClose: () => void;
  onConfirm: (destinationPath: string) => Promise<void>;
}

export const DestinationPickerModal: React.FC<DestinationPickerModalProps> = ({
  action,
  selectedCount,
  currentPath,
  folders,
  onClose,
  onConfirm,
}) => {
  const [selectedDest, setSelectedDest] = useState<string>(currentPath);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setSelectedDest(currentPath);
  }, [currentPath, action]);

  if (!action) return null;

  const title =
    action === 'copy'
      ? `คัดลอก ${selectedCount} รายการไปยัง...`
      : `ย้าย ${selectedCount} รายการไปยัง...`;

  const options = [
    { path: '', label: 'หน้าหลัก (Shared Vault Root)' },
    ...folders.map((f) => ({ path: f.path, label: f.name })),
  ];

  const handleConfirm = async () => {
    setSubmitting(true);
    try {
      await onConfirm(selectedDest);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/30 backdrop-blur-md p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet glass-surface-strong w-full max-w-md rounded-3xl p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างเลือกโฟลเดอร์ปลายทาง"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-900/6"
          >
            <CloseIcon size={17} />
          </button>
        </div>

        <div className="mt-4 max-h-64 space-y-1.5 overflow-y-auto">
          {options.map((opt) => {
            const active = selectedDest === opt.path;
            return (
              <button
                key={opt.path || '__root__'}
                type="button"
                onClick={() => setSelectedDest(opt.path)}
                className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-left text-sm transition-colors ${
                  active
                    ? 'bg-blue-50 text-blue-700 font-semibold ring-1 ring-blue-500/40'
                    : 'bg-white text-slate-700 hover:bg-slate-50 border border-slate-900/6'
                }`}
              >
                <AnimatedFolderIcon size={24} className="shrink-0" />
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl px-4 text-xs font-medium text-slate-600 hover:bg-slate-900/6"
          >
            ยกเลิก
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleConfirm}
            className="h-10 rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
          >
            {submitting ? 'กำลังดำเนินการ...' : action === 'copy' ? 'คัดลอกที่นี่' : 'ย้ายมาที่นี่'}
          </button>
        </div>
      </div>
    </div>
  );
};
