import React, { useEffect, useRef } from 'react';
import { clampContextMenuPosition } from '../utils/selectionLogic';

export interface ContextMenuItem {
  id: string;
  label: string;
  shortcut?: string;
  icon?: React.ReactNode;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onClick: () => void;
}

interface ContextMenuProps {
  open: boolean;
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({ open, x, y, items, onClose }) => {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleScroll = () => onClose();

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open, onClose]);

  if (!open || items.length === 0) return null;

  const estHeight = items.length * 38 + 20;
  const estWidth = 236;
  const { left, top } = clampContextMenuPosition(
    x,
    y,
    estWidth,
    estHeight,
    typeof window !== 'undefined' ? window.innerWidth : 1440,
    typeof window !== 'undefined' ? window.innerHeight : 900
  );

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="เมนูคำสั่งคลิกขวา"
      style={{ left: `${left}px`, top: `${top}px` }}
      onContextMenu={(e) => e.preventDefault()}
      className="animate-sheet glass-surface-strong fixed z-50 w-[236px] rounded-2xl p-1.5 shadow-2xl"
    >
      {items.map((item) => (
        <React.Fragment key={item.id}>
          {item.dividerBefore && <div className="my-1 h-px bg-slate-900/7" role="separator" />}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onClick();
            }}
            className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 text-left text-[13px] font-medium transition-colors disabled:opacity-40 disabled:pointer-events-none ${
              item.danger
                ? 'text-rose-600 hover:bg-rose-50'
                : 'text-slate-800 hover:bg-slate-900/[0.06]'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              {item.icon && <span className="shrink-0 opacity-85">{item.icon}</span>}
              <span className="truncate">{item.label}</span>
            </span>
            {item.shortcut && (
              <span className="font-mono-tabular text-[10.5px] text-slate-400 shrink-0">
                {item.shortcut}
              </span>
            )}
          </button>
        </React.Fragment>
      ))}
    </div>
  );
};
