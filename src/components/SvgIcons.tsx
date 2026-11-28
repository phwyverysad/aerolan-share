import React, { useMemo } from 'react';
import type { FileCategory } from '../types';
import { CATEGORY_ACCENTS } from '../utils/format';
import { generateQrMatrix } from '../utils/qrVector';

interface IconProps {
  className?: string;
  size?: number;
  strokeWidth?: number;
}

const baseProps = (size = 20, strokeWidth = 1.75) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true as const,
});

/**
 * Brand AeroLAN Vector Mark — concentric signal arcs + clean upward stream arrow.
 */
export const AeroLanLogoIcon: React.FC<IconProps> = ({ className = '', size = 24 }) => (
  <svg width={size} height={size} viewBox="0 0 28 28" fill="none" className={className} aria-hidden="true">
    <rect x="1.5" y="1.5" width="25" height="25" rx="7.5" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1.5" />
    <circle cx="14" cy="14" r="9" stroke="#3B82F6" strokeOpacity="0.24" strokeWidth="1.75" />
    <path
      d="M14 8.5L18 12.5M14 8.5L10 12.5M14 8.5V19.5"
      stroke="#0F172A"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <circle cx="14" cy="19.5" r="1.5" fill="#3B82F6" />
  </svg>
);

/**
 * Multi-part Animated Folder SVG:
 * Separates back plate, inner peeking document slip, and hinged front flap
 * that tilts open on hover or file drag-over.
 */
export const AnimatedFolderIcon: React.FC<{
  size?: number;
  className?: string;
  isDropTarget?: boolean;
}> = ({ size = 44, className = '', isDropTarget = false }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    className={`${isDropTarget ? 'folder-drop-active' : ''} ${className}`}
    aria-hidden="true"
  >
    {/* Back Plate */}
    <path
      d="M3 7.5C3 6.12 4.12 5 5.5 5H9.2C9.8 5 10.36 5.28 10.72 5.75L11.78 7.12C12.14 7.59 12.7 7.87 13.3 7.87H18.5C19.88 7.87 21 9 21 10.37V17.5C21 18.88 19.88 20 18.5 20H5.5C4.12 20 3 18.88 3 17.5V7.5Z"
      fill="rgba(59, 130, 246, 0.14)"
      stroke="#3B82F6"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Peeking Document Sheet */}
    <g className="svg-folder-doc">
      <rect
        x="6.2"
        y="7.6"
        width="11.6"
        height="7"
        rx="1.4"
        fill="#FFFFFF"
        stroke="rgba(59, 130, 246, 0.45)"
        strokeWidth="1.2"
      />
      <path d="M8.5 10H14.5" stroke="rgba(59, 130, 246, 0.5)" strokeWidth="1.2" strokeLinecap="round" />
    </g>
    {/* Hinged Front Flap */}
    <g className="svg-folder-flap">
      <path
        d="M2.8 10.8C2.8 9.8 3.6 9 4.6 9H19.4C20.4 9 21.2 9.8 21.2 10.8L20.6 17.8C20.5 19.05 19.45 20 18.2 20H5.8C4.55 20 3.5 19.05 3.4 17.8L2.8 10.8Z"
        fill="rgba(59, 130, 246, 0.22)"
        stroke="#3B82F6"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  </svg>
);

/**
 * Multi-part Animated Trash Can SVG — lid tilts open on hover/focus.
 */
export const AnimatedTrashIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size, 1.75)} className={className}>
    <g className="svg-trash-lid">
      <path d="M3 6h18" />
      <path d="M8 6V4.4A1.4 1.4 0 0 1 9.4 3h5.2A1.4 1.4 0 0 1 16 4.4V6" />
    </g>
    <path d="M19 6l-.8 13.1A2 2 0 0 1 16.2 21H7.8a2 2 0 0 1-2-1.9L5 6" />
    <path d="M10 11v5.5" />
    <path d="M14 11v5.5" />
  </svg>
);

/**
 * Animated Checkmark with stroke-dashoffset draw + radial vector burst rays.
 */
export const AnimatedCheckBurstIcon: React.FC<IconProps> = ({ className = '', size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      className="svg-check-path"
      d="M5.5 12.5L10 17L18.5 7.5"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <g stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.65">
      <path className="svg-burst-ray" d="M12 2.5V4.5" />
      <path className="svg-burst-ray" d="M19.5 4.5L18 6" />
      <path className="svg-burst-ray" d="M21.5 12H19.5" />
      <path className="svg-burst-ray" d="M4.5 4.5L6 6" />
      <path className="svg-burst-ray" d="M12 21.5V19.5" />
    </g>
  </svg>
);

/**
 * Category-colored 100% vector icon for each file type.
 */
export const CategoryFileIcon: React.FC<{
  category: FileCategory;
  size?: number;
  className?: string;
  isDropTarget?: boolean;
}> = ({ category, size = 36, className = '', isDropTarget = false }) => {
  if (category === 'folder') {
    return <AnimatedFolderIcon size={size} className={className} isDropTarget={isDropTarget} />;
  }

  const accent = CATEGORY_ACCENTS[category];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="3.5"
        y="2.5"
        width="17"
        height="19"
        rx="3.5"
        fill={accent.softBg}
        stroke={accent.hex}
        strokeWidth="1.5"
      />
      {category === 'image' && (
        <>
          <circle cx="9.2" cy="9" r="1.5" stroke={accent.hex} strokeWidth="1.6" />
          <path
            d="M5.5 17.2L9.8 12.8L13 15.8L15.4 13.5L18.5 17.2"
            stroke={accent.hex}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}
      {category === 'video' && (
        <path
          d="M10 8.8L15.8 12L10 15.2V8.8Z"
          fill={accent.hex}
          stroke={accent.hex}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      )}
      {category === 'audio' && (
        <g stroke={accent.hex} strokeWidth="1.75" strokeLinecap="round">
          <path d="M8 10.5V13.5" />
          <path d="M11 8V16" />
          <path d="M14 9.5V14.5" />
          <path d="M17 11V13" />
        </g>
      )}
      {category === 'document' && (
        <g stroke={accent.hex} strokeWidth="1.6" strokeLinecap="round">
          <path d="M8 8.5H16" />
          <path d="M8 12H16" />
          <path d="M8 15.5H13" />
        </g>
      )}
      {category === 'archive' && (
        <g stroke={accent.hex} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 6V18" strokeDasharray="2 2.4" />
          <rect x="9.8" y="10.2" width="4.4" height="4.4" rx="1" fill="#FFFFFF" />
        </g>
      )}
      {category === 'other' && (
        <g stroke={accent.hex} strokeWidth="1.6" strokeLinecap="round">
          <path d="M8.5 10H15.5" />
          <path d="M8.5 14H13.5" />
        </g>
      )}
    </svg>
  );
};

/**
 * Pure Rounded-Module Vector QR Code SVG (sharp at any zoom level).
 */
export const VectorQrCode: React.FC<{ value: string; size?: number; className?: string }> = ({
  value,
  size = 188,
  className = '',
}) => {
  const qr = useMemo(() => generateQrMatrix(value), [value]);
  const quiet = 2;
  const total = qr.size + quiet * 2;

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${total} ${total}`}
      className={className}
      role="img"
      aria-label={`QR Code เชื่อมต่อ ${value}`}
    >
      <rect width={total} height={total} rx="1.8" fill="#FFFFFF" />
      {qr.modules.map((row, r) =>
        row.map((dark, c) => {
          if (!dark) return null;
          const finder = qr.isFinderCell(r, c);
          return (
            <rect
              key={`${r}-${c}`}
              x={c + quiet + 0.04}
              y={r + quiet + 0.04}
              width={0.92}
              height={0.92}
              rx={finder ? 0.22 : 0.32}
              fill={finder ? '#0F172A' : '#1E293B'}
            />
          );
        })
      )}
    </svg>
  );
};

/**
 * Live Telemetry SVG Sparkline + Gradient Progress Ring.
 */
export const TelemetrySparkline: React.FC<{
  points: number[];
  progress: number;
  width?: number;
  height?: number;
}> = ({ points, progress, width = 104, height = 28 }) => {
  const safePoints = points.length >= 2 ? points : [0, ...points, 0];
  const maxVal = Math.max(10, ...safePoints) * 1.15;
  const stepX = width / Math.max(1, safePoints.length - 1);

  const coords = safePoints.map((v, i) => {
    const x = i * stepX;
    const y = height - 3 - (Math.max(0, v) / maxVal) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const linePath = `M ${coords.join(' L ')}`;
  const areaPath = `${linePath} L ${width},${height} L 0,${height} Z`;

  const radius = 10;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (Math.min(100, Math.max(0, progress)) / 100) * circumference;

  return (
    <div className="flex items-center gap-2.5">
      <svg width="26" height="26" viewBox="0 0 26 26" className="shrink-0 -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="aerolanRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#3B82F6" />
            <stop offset="100%" stopColor="#8B5CF6" />
          </linearGradient>
        </defs>
        <circle cx="13" cy="13" r={radius} fill="none" stroke="rgba(15,23,42,0.08)" strokeWidth="2.4" />
        <circle
          cx="13"
          cy="13"
          r={radius}
          fill="none"
          stroke="url(#aerolanRingGrad)"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={strokeDashoffset}
          style={{ transition: 'stroke-dashoffset 180ms ease' }}
        />
      </svg>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible" aria-hidden="true">
        <defs>
          <linearGradient id="aerolanSparkFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#3B82F6" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#aerolanSparkFill)" />
        <path
          d={linePath}
          fill="none"
          stroke="#3B82F6"
          strokeWidth="1.75"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

// Standard Functional Affordance SVGs (strictly 100% vector, uniform 1.75 stroke)
export const SearchIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <circle cx="11" cy="11" r="7" />
    <path d="M20 20L16.2 16.2" />
  </svg>
);

export const GridIcon: React.FC<IconProps> = ({ className = '', size = 17 }) => (
  <svg {...baseProps(size)} className={className}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" />
  </svg>
);

export const ListIcon: React.FC<IconProps> = ({ className = '', size = 17 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M8 6H20" />
    <path d="M8 12H20" />
    <path d="M8 18H20" />
    <circle cx="4" cy="6" r="1" fill="currentColor" stroke="none" />
    <circle cx="4" cy="12" r="1" fill="currentColor" stroke="none" />
    <circle cx="4" cy="18" r="1" fill="currentColor" stroke="none" />
  </svg>
);

export const UploadIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M12 16V4" />
    <path d="M7.5 8.5L12 4L16.5 8.5" />
    <path d="M4 16.5V18A2 2 0 0 0 6 20H18A2 2 0 0 0 20 18V16.5" />
  </svg>
);

export const DownloadIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M12 4V16" />
    <path d="M7.5 11.5L12 16L16.5 11.5" />
    <path d="M4 16.5V18A2 2 0 0 0 6 20H18A2 2 0 0 0 20 18V16.5" />
  </svg>
);

export const FolderPlusIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M3 7.5A2 2 0 0 1 5 5.5H9.5L11.5 8H19A2 2 0 0 1 21 10V17.5A2 2 0 0 1 19 19.5H5A2 2 0 0 1 3 17.5V7.5Z" />
    <path d="M12 11.5V16" />
    <path d="M9.75 13.75H14.25" />
  </svg>
);

export const CopyIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <rect x="9" y="9" width="11" height="11" rx="2.2" />
    <path d="M5 15H4.5A1.5 1.5 0 0 1 3 13.5V4.5A1.5 1.5 0 0 1 4.5 3H13.5A1.5 1.5 0 0 1 15 4.5V5" />
  </svg>
);

export const MoveIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M4 12H19" />
    <path d="M14 7L19 12L14 17" />
    <path d="M4 6V18" />
  </svg>
);

export const RenameIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M15.5 4.5L19.5 8.5L8.5 19.5H4.5V15.5L15.5 4.5Z" />
    <path d="M13 7L17 11" />
  </svg>
);

export const QrIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1.2" />
    <rect x="14" y="3.5" width="6.5" height="6.5" rx="1.2" />
    <rect x="3.5" y="14" width="6.5" height="6.5" rx="1.2" />
    <path d="M14 14H17V17" />
    <path d="M20.5 14V17.5" />
    <path d="M14 20.5H20.5" />
  </svg>
);

export const ClipboardIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <rect x="5" y="4.5" width="14" height="16.5" rx="2.5" />
    <path d="M9 4.5V3.8A1.3 1.3 0 0 1 10.3 2.5H13.7A1.3 1.3 0 0 1 15 3.8V4.5" />
    <path d="M8.5 11H15.5" />
    <path d="M8.5 15H13" />
  </svg>
);

export const LockIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
    <path d="M8 10.5V7.5A4 4 0 0 1 16 7.5V10.5" />
    <circle cx="12" cy="15.5" r="1.2" fill="currentColor" stroke="none" />
  </svg>
);

export const ShieldIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M12 3L19 6V11.8C19 16.2 16 19.8 12 21C8 19.8 5 16.2 5 11.8V6L12 3Z" />
    <path d="M9.2 12.2L11.2 14.2L15 10" />
  </svg>
);

export const CloseIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M6 6L18 18" />
    <path d="M18 6L6 18" />
  </svg>
);

export const ChevronRightIcon: React.FC<IconProps> = ({ className = '', size = 15 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M9 6L15 12L9 18" />
  </svg>
);

export const UndoIcon: React.FC<IconProps> = ({ className = '', size = 17 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M4.5 9.5H14.5A4.5 4.5 0 1 1 14.5 18.5H11" />
    <path d="M8 6L4.5 9.5L8 13" />
  </svg>
);

export const DeviceDesktopIcon: React.FC<IconProps> = ({ className = '', size = 16 }) => (
  <svg {...baseProps(size)} className={className}>
    <rect x="3" y="4" width="18" height="12" rx="2" />
    <path d="M8.5 20H15.5" />
    <path d="M12 16V20" />
  </svg>
);

export const DevicePhoneIcon: React.FC<IconProps> = ({ className = '', size = 16 }) => (
  <svg {...baseProps(size)} className={className}>
    <rect x="6.5" y="2.5" width="11" height="19" rx="2.6" />
    <path d="M10.5 18.5H13.5" />
  </svg>
);

export const StagingTrayIcon: React.FC<IconProps> = ({ className = '', size = 18 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M4 13L6.2 6.5A2 2 0 0 1 8.1 5H15.9A2 2 0 0 1 17.8 6.5L20 13" />
    <path d="M4 13H8.5L10 15.2H14L15.5 13H20V17.5A2 2 0 0 1 18 19.5H6A2 2 0 0 1 4 17.5V13Z" />
  </svg>
);

export const RefreshIcon: React.FC<IconProps> = ({ className = '', size = 16 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M20 12A8 8 0 1 1 17.6 6.3" />
    <path d="M20 4V9H15" />
  </svg>
);

export const DragGripIcon: React.FC<IconProps> = ({ className = '', size = 15 }) => (
  <svg {...baseProps(size)} className={className}>
    <circle cx="9" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="6.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="9" cy="12" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="9" cy="17.5" r="1.1" fill="currentColor" stroke="none" />
    <circle cx="15" cy="17.5" r="1.1" fill="currentColor" stroke="none" />
  </svg>
);

export const CheckIcon: React.FC<IconProps> = ({ className = '', size = 15 }) => (
  <svg {...baseProps(size, 2.2)} className={className}>
    <path d="M5 12.5L9.5 17L19 7.5" />
  </svg>
);

export const ShareIOSIcon: React.FC<IconProps> = ({ className = '', size = 17 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M12 15V4" />
    <path d="M8.5 7.5L12 4L15.5 7.5" />
    <path d="M5 12V18A2 2 0 0 0 7 20H17A2 2 0 0 0 19 18V12" />
  </svg>
);

export const FileUploadIcon: React.FC<IconProps> = ({ className = '', size = 17 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M14 3H7A2 2 0 0 0 5 5V19A2 2 0 0 0 7 21H17A2 2 0 0 0 19 19V8L14 3Z" />
    <path d="M14 3V8H19" />
    <path d="M12 17V11" />
    <path d="M9.5 13.5L12 11L14.5 13.5" />
  </svg>
);

export const FolderUploadIcon: React.FC<IconProps> = ({ className = '', size = 17 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M3 7.5A2 2 0 0 1 5 5.5H9.4L11.4 8H19A2 2 0 0 1 21 10V17.5A2 2 0 0 1 19 19.5H5A2 2 0 0 1 3 17.5V7.5Z" />
    <path d="M12 16.5V11.2" />
    <path d="M9.5 13.6L12 11.2L14.5 13.6" />
  </svg>
);

export const CutIcon: React.FC<IconProps> = ({ className = '', size = 16 }) => (
  <svg {...baseProps(size)} className={className}>
    <circle cx="6.5" cy="6.5" r="2.5" />
    <circle cx="6.5" cy="17.5" r="2.5" />
    <path d="M8.6 8.6L19.5 18.5" />
    <path d="M14.2 12L19.5 5.5" />
    <path d="M8.6 15.4L11.8 12.6" />
  </svg>
);

export const PasteIcon: React.FC<IconProps> = ({ className = '', size = 16 }) => (
  <svg {...baseProps(size)} className={className}>
    <rect x="6" y="4.5" width="12" height="16.5" rx="2.2" />
    <path d="M9.5 4.5V3.5A1 1 0 0 1 10.5 2.5H13.5A1 1 0 0 1 14.5 3.5V4.5" />
    <path d="M9.5 12.5H14.5" />
    <path d="M12 10V15" />
  </svg>
);

export const EyeIcon: React.FC<IconProps> = ({ className = '', size = 16 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M2.5 12S6 6 12 6S21.5 12 21.5 12S18 18 12 18S2.5 12 2.5 12Z" />
    <circle cx="12" cy="12" r="2.7" />
  </svg>
);

export const MoreVerticalIcon: React.FC<IconProps> = ({ className = '', size = 16 }) => (
  <svg {...baseProps(size)} className={className}>
    <circle cx="12" cy="5.5" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="12" cy="18.5" r="1.2" fill="currentColor" stroke="none" />
  </svg>
);

export const SortIcon: React.FC<IconProps> = ({ className = '', size = 15 }) => (
  <svg {...baseProps(size)} className={className}>
    <path d="M4 7H14" />
    <path d="M4 12H11" />
    <path d="M4 17H8" />
    <path d="M17 6V18" />
    <path d="M14.5 15.5L17 18L19.5 15.5" />
  </svg>
);

export const SelectAllIcon: React.FC<IconProps> = ({ className = '', size = 16 }) => (
  <svg {...baseProps(size)} className={className}>
    <rect x="4" y="4" width="16" height="16" rx="3" strokeDasharray="3 2.5" />
    <path d="M8.5 12.2L11 14.7L15.8 9.5" />
  </svg>
);

