import type { FileCategory } from '../types';

export interface CategoryAccent {
  hex: string;
  softBg: string;
  borderGlow: string;
  labelTh: string;
}

export const CATEGORY_ACCENTS: Record<FileCategory, CategoryAccent> = {
  folder: {
    hex: '#3B82F6',
    softBg: 'rgba(59, 130, 246, 0.08)',
    borderGlow: 'rgba(59, 130, 246, 0.28)',
    labelTh: 'โฟลเดอร์',
  },
  image: {
    hex: '#8B5CF6',
    softBg: 'rgba(139, 92, 246, 0.08)',
    borderGlow: 'rgba(139, 92, 246, 0.28)',
    labelTh: 'รูปภาพ',
  },
  video: {
    hex: '#F43F5E',
    softBg: 'rgba(244, 63, 94, 0.08)',
    borderGlow: 'rgba(244, 63, 94, 0.28)',
    labelTh: 'วิดีโอ',
  },
  audio: {
    hex: '#F59E0B',
    softBg: 'rgba(245, 158, 11, 0.09)',
    borderGlow: 'rgba(245, 158, 11, 0.28)',
    labelTh: 'เสียง',
  },
  document: {
    hex: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.08)',
    borderGlow: 'rgba(16, 185, 129, 0.28)',
    labelTh: 'เอกสาร',
  },
  archive: {
    hex: '#10B981',
    softBg: 'rgba(16, 185, 129, 0.08)',
    borderGlow: 'rgba(16, 185, 129, 0.28)',
    labelTh: 'ไฟล์บีบอัด',
  },
  other: {
    hex: '#64748B',
    softBg: 'rgba(100, 116, 139, 0.08)',
    borderGlow: 'rgba(100, 116, 139, 0.22)',
    labelTh: 'ไฟล์ทั่วไป',
  },
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  const decimals = exp === 0 ? 0 : val >= 100 ? 0 : val >= 10 ? 1 : 2;
  return `${val.toFixed(decimals)} ${units[exp]}`;
}

export function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return 'เสร็จสิ้น';
  if (seconds < 60) return `${Math.ceil(seconds)} วิ`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  if (mins < 60) return `${mins} น. ${secs} วิ`;
  const hrs = Math.floor(mins / 60);
  return `${hrs} ชม. ${mins % 60} น.`;
}

export function formatDateThai(timestamp: number): string {
  if (!timestamp) return '-';
  const d = new Date(timestamp);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();

  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (sameDay) return `วันนี้ ${hh}:${mm}`;

  const day = d.getDate();
  const months = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  return `${day} ${months[d.getMonth()]} ${hh}:${mm}`;
}
