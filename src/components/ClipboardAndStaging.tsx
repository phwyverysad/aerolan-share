import React, { useEffect, useState } from 'react';
import type { ClipboardItem, DevicePerspective, StagedItem, TrashRecord } from '../types';
import { formatBytes, formatDateThai } from '../utils/format';
import {
  AnimatedCheckBurstIcon,
  AnimatedTrashIcon,
  CategoryFileIcon,
  CloseIcon,
  CopyIcon,
  DownloadIcon,
  LockIcon,
  StagingTrayIcon,
  UndoIcon,
} from './SvgIcons';

/* -------------------------------------------------------------------------- */
/* 1. iOS Staging Shelf (Floating Pastel-Bordered Card on PC / Queue on iOS)  */
/* -------------------------------------------------------------------------- */
interface StagingShelfCardProps {
  items: StagedItem[];
  perspective: DevicePerspective;
  readOnlyMode: boolean;
  currentPath: string;
  onPullToPc: (id: string) => Promise<void>;
  onDismiss: (id: string) => Promise<void>;
  onStageMore: () => void;
}

export const StagingShelfCard: React.FC<StagingShelfCardProps> = ({
  items,
  perspective,
  readOnlyMode,
  currentPath,
  onPullToPc,
  onDismiss,
  onStageMore,
}) => {
  const [pullingId, setPullingId] = useState<string | null>(null);

  if (items.length === 0) return null;

  const handlePull = async (id: string) => {
    setPullingId(id);
    try {
      await onPullToPc(id);
    } finally {
      setPullingId(null);
    }
  };

  return (
    <aside
      aria-label="iOS Staging Shelf คิวไฟล์ที่รอ PC ดึงเข้าเครื่อง"
      className="staging-pastel-card animate-sheet fixed right-4 bottom-24 z-30 w-[calc(100vw-2rem)] max-w-sm rounded-2xl p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <StagingTrayIcon size={18} className="text-blue-600 shrink-0" />
          <div className="min-w-0">
            <h3 className="text-xs font-semibold text-slate-900 truncate">
              iOS Staging Shelf ({items.length})
            </h3>
            <p className="text-[11px] text-slate-500 truncate">
              {perspective === 'host'
                ? `ปลายทาง: /${currentPath || 'หน้าหลัก'}`
                : 'รอเครื่อง PC กดดึงไฟล์ลงโฟลเดอร์'}
            </p>
          </div>
        </div>
        {perspective === 'ios' && (
          <button
            type="button"
            onClick={onStageMore}
            className="text-xs font-medium text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
          >
            เพิ่มไฟล์
          </button>
        )}
      </div>

      <ul className="mt-3 max-h-52 space-y-2 overflow-y-auto pr-0.5">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex items-center justify-between gap-2.5 rounded-xl bg-white/90 px-3 py-2 border border-slate-900/6"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <CategoryFileIcon
                category={(item.category as 'image' | 'video' | 'audio' | 'document' | 'archive' | 'other') || 'other'}
                size={24}
                className="shrink-0"
              />
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-slate-900">{item.name}</p>
                <p className="text-[11px] text-slate-500 font-mono-tabular">
                  {formatBytes(item.size)} · {item.senderLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {perspective === 'host' && !readOnlyMode && (
                <button
                  type="button"
                  disabled={pullingId === item.id}
                  onClick={() => handlePull(item.id)}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
                >
                  <DownloadIcon size={13} />
                  <span>{pullingId === item.id ? 'กำลังดึง...' : 'ดึงเข้า PC'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onDismiss(item.id)}
                aria-label={`ลบ ${item.name} ออกจากคิว`}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <CloseIcon size={14} />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </aside>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. LAN Clipboard Sync Sheet                                                */
/* -------------------------------------------------------------------------- */
interface ClipboardSheetProps {
  open: boolean;
  items: ClipboardItem[];
  onClose: () => void;
  onSendText: (text: string) => Promise<void>;
}

export const ClipboardSheet: React.FC<ClipboardSheetProps> = ({
  open,
  items,
  onClose,
  onSendText,
}) => {
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    try {
      await onSendText(draft.trim());
      setDraft('');
    } finally {
      setSending(false);
    }
  };

  const handleCopy = async (item: ClipboardItem) => {
    try {
      await navigator.clipboard.writeText(item.text);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="คลิปบอร์ดวง LAN ซิงก์ข้อความข้ามเครื่อง"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/30 backdrop-blur-md p-0 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet glass-surface-strong flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-900/6 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">คลิปบอร์ดวง LAN (Real-time Sync)</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              วางลิงก์หรือข้อความเพื่อส่งข้าม PC และ iPhone ผ่าน WebSocket ทันที
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดคลิปบอร์ด LAN"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-900/8 bg-white text-slate-600 hover:bg-slate-100"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="border-b border-slate-900/6 p-5 bg-white/60">
          <label htmlFor="lan-clipboard-input" className="sr-only">
            ข้อความหรือลิงก์ที่ต้องการแชร์ในวง LAN
          </label>
          <textarea
            id="lan-clipboard-input"
            rows={2}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="วางลิงก์ URL, รหัสผ่านชั่วคราว หรือข้อความที่ต้องการส่ง..."
            className="w-full resize-none rounded-xl border border-slate-900/10 bg-white p-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
          <div className="mt-2.5 flex justify-end">
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="h-10 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
            >
              {sending ? 'กำลังส่ง...' : 'ส่งขึ้นคลิปบอร์ดวง LAN'}
            </button>
          </div>
        </form>

        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {items.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">ยังไม่มีข้อความในคลิปบอร์ดวง LAN</p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="flex items-start justify-between gap-3 rounded-2xl bg-white p-3.5 border border-slate-900/6 shadow-2xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{item.text}</p>
                  <p className="mt-1.5 text-[11px] text-slate-400 tabular-nums">
                    {item.senderLabel} · {formatDateThai(item.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(item)}
                  aria-label="คัดลอกข้อความนี้"
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-900/8 bg-slate-50 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 shrink-0"
                >
                  {copiedId === item.id ? (
                    <>
                      <AnimatedCheckBurstIcon size={15} className="text-emerald-600" />
                      <span className="text-emerald-700">คัดลอกแล้ว</span>
                    </>
                  ) : (
                    <>
                      <CopyIcon size={14} />
                      <span>คัดลอก</span>
                    </>
                  )}
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Soft Trash Recovery Sheet                                               */
/* -------------------------------------------------------------------------- */
interface TrashSheetProps {
  open: boolean;
  items: TrashRecord[];
  readOnlyMode: boolean;
  onClose: () => void;
  onRestore: (id: string) => Promise<void>;
  onEmptyTrash: () => Promise<void>;
}

export const TrashSheet: React.FC<TrashSheetProps> = ({
  open,
  items,
  readOnlyMode,
  onClose,
  onRestore,
  onEmptyTrash,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ถังขยะพักไฟล์ Soft Trash"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/30 backdrop-blur-md p-0 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet glass-surface-strong flex max-h-[82dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-900/6 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">ถังขยะชั่วคราว (.lan-trash)</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              ไฟล์ที่ถูกลบจะถูกพักไว้ที่นี่เพื่อป้องกันมือลั่นบนมือถือ สามารถกู้คืนได้ทันที
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างถังขยะ"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-900/8 bg-white text-slate-600 hover:bg-slate-100"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-2.5">
          {items.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700">ถังขยะว่างเปล่า</p>
              <p className="mt-1 text-xs text-slate-500">ไฟล์ที่คุณลบจะแสดงที่นี่เพื่อให้กู้คืนได้</p>
            </div>
          ) : (
            items.map((rec) => (
              <div
                key={rec.id}
                className="flex items-center justify-between gap-3 rounded-2xl bg-white px-4 py-3 border border-slate-900/6"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{rec.originalName}</p>
                  <p className="mt-0.5 text-xs text-slate-500 font-mono-tabular truncate">
                    /{rec.originalPath} · {rec.isDir ? 'โฟลเดอร์' : formatBytes(rec.size)}
                  </p>
                </div>
                {!readOnlyMode && (
                  <button
                    type="button"
                    onClick={() => onRestore(rec.id)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-medium text-white hover:bg-slate-800 shrink-0"
                  >
                    <UndoIcon size={14} />
                    <span>กู้คืน</span>
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {items.length > 0 && !readOnlyMode && (
          <div className="flex justify-end border-t border-slate-900/6 px-6 py-3.5 bg-white/70">
            <button
              type="button"
              onClick={onEmptyTrash}
              className="group/trash inline-flex h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-semibold text-rose-600 hover:bg-rose-50"
            >
              <AnimatedTrashIcon size={16} />
              <span>ล้างถังขยะถาวร ({items.length})</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. White Soft-Trash Undo Toast with 10s SVG Ring Countdown                 */
/* -------------------------------------------------------------------------- */
interface UndoToastProps {
  message: string;
  trashIds?: string[];
  onUndo?: (ids: string[]) => void;
  onDismiss: () => void;
}

export const UndoToast: React.FC<UndoToastProps> = ({
  message,
  trashIds,
  onUndo,
  onDismiss,
}) => {
  const [remainingMs, setRemainingMs] = useState(10000);

  useEffect(() => {
    setRemainingMs(10000);
    const start = Date.now();
    const interval = setInterval(() => {
      const left = Math.max(0, 10000 - (Date.now() - start));
      setRemainingMs(left);
      if (left <= 0) {
        clearInterval(interval);
        onDismiss();
      }
    }, 100);
    return () => clearInterval(interval);
  }, [message, trashIds, onDismiss]);

  const radius = 9;
  const circ = 2 * Math.PI * radius;
  const offset = circ * (1 - remainingMs / 10000);

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-sheet fixed top-20 left-1/2 z-50 -translate-x-1/2 flex items-center gap-3 rounded-2xl bg-white px-4 py-2.5 border border-slate-900/8 shadow-lg max-w-[92vw]"
    >
      {trashIds && trashIds.length > 0 ? (
        <svg width="24" height="24" viewBox="0 0 24 24" className="shrink-0 -rotate-90" aria-hidden="true">
          <circle cx="12" cy="12" r={radius} fill="none" stroke="rgba(15,23,42,0.08)" strokeWidth="2.2" />
          <circle
            cx="12"
            cy="12"
            r={radius}
            fill="none"
            stroke="#3B82F6"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={offset}
          />
        </svg>
      ) : (
        <AnimatedCheckBurstIcon size={18} className="text-emerald-600 shrink-0" />
      )}

      <span className="text-xs font-medium text-slate-800 truncate">{message}</span>

      {trashIds && trashIds.length > 0 && onUndo && (
        <button
          type="button"
          onClick={() => onUndo(trashIds)}
          className="inline-flex h-8 items-center gap-1 rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <UndoIcon size={13} />
          <span>ย้อนกลับ ({Math.ceil(remainingMs / 1000)} วิ)</span>
        </button>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. Frosted Glass PIN Lock Gate                                             */
/* -------------------------------------------------------------------------- */
interface PinLockGateProps {
  open: boolean;
  pinLength: number;
  onUnlock: (pin: string) => Promise<void>;
  onCancelAsHost?: () => Promise<void>;
}

export const PinLockGate: React.FC<PinLockGateProps> = ({
  open,
  pinLength,
  onUnlock,
  onCancelAsHost,
}) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const submitPin = async (value: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await onUnlock(value);
      setPin('');
    } catch (err) {
      setError((err as Error).message || 'รหัส PIN ไม่ถูกต้อง');
      setPin('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDigit = (digit: string) => {
    if (submitting || pin.length >= 6) return;
    const next = pin + digit;
    setPin(next);
    setError(null);
    if (next.length === pinLength) {
      void submitPin(next);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="ยืนยันรหัส PIN เพื่อเข้าใช้งาน AeroLAN"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-100/75 backdrop-blur-2xl p-4"
    >
      <div className="animate-sheet w-full max-w-sm rounded-3xl bg-white/90 p-7 border border-slate-900/8 shadow-2xl text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-900 text-white">
          <LockIcon size={20} />
        </div>
        <h2 className="mt-4 text-lg font-semibold text-slate-900">ยืนยันรหัส PIN วง LAN</h2>
        <p className="mt-1 text-xs text-slate-500">
          กรอกรหัส PIN {pinLength} หลักที่แสดงอยู่บนเครื่อง PC Host
        </p>

        {/* PIN Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (pin.length >= 4) void submitPin(pin);
          }}
          className="mt-5"
        >
          <label htmlFor="pin-gate-input" className="sr-only">
            รหัส PIN
          </label>
          <input
            id="pin-gate-input"
            type="password"
            inputMode="numeric"
            autoFocus
            maxLength={6}
            value={pin}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/\D/g, '');
              setPin(cleaned);
              setError(null);
            }}
            placeholder="••••"
            className="h-12 w-full rounded-2xl border border-slate-900/12 bg-slate-50 px-4 text-center font-mono-tabular text-2xl tracking-[0.4em] text-slate-900 focus:border-blue-500 focus:bg-white focus:outline-none"
          />

          {error && <p className="mt-2 text-xs font-medium text-rose-600">{error}</p>}

          {/* Tactile Numeric Pad */}
          <div className="mt-5 grid grid-cols-3 gap-2.5">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => handleDigit(d)}
                className="h-12 rounded-2xl border border-slate-900/6 bg-white font-mono-tabular text-lg font-semibold text-slate-900 shadow-2xs transition-transform hover:bg-slate-50 active:scale-[0.95]"
              >
                {d}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPin((p) => p.slice(0, -1))}
              className="h-12 rounded-2xl border border-slate-900/6 bg-slate-50 text-xs font-medium text-slate-600 hover:bg-slate-100"
            >
              ลบออก
            </button>
            <button
              type="button"
              onClick={() => handleDigit('0')}
              className="h-12 rounded-2xl border border-slate-900/6 bg-white font-mono-tabular text-lg font-semibold text-slate-900 shadow-2xs transition-transform hover:bg-slate-50 active:scale-[0.95]"
            >
              0
            </button>
            <button
              type="submit"
              disabled={submitting || pin.length < 4}
              className="h-12 rounded-2xl bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40"
            >
              ตกลง
            </button>
          </div>
        </form>

        {onCancelAsHost && (
          <button
            type="button"
            onClick={onCancelAsHost}
            className="mt-4 text-xs font-medium text-slate-500 hover:text-slate-900 underline-offset-4 hover:underline"
          >
            ปลดล็อกในฐานะเครื่อง PC Host
          </button>
        )}
      </div>
    </div>
  );
};
