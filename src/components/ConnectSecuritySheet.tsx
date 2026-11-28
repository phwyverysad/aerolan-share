import React, { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { ClientPresence, HostConnectInfo, NetworkInfo } from '../types';
import {
  AnimatedCheckBurstIcon,
  CloseIcon,
  CopyIcon,
  DeviceDesktopIcon,
  DevicePhoneIcon,
  DownloadIcon,
  LockIcon,
  RefreshIcon,
  ShareIOSIcon,
  ShieldIcon,
  VectorQrCode,
} from './SvgIcons';

interface ConnectSecuritySheetProps {
  open: boolean;
  networkInfo: NetworkInfo | null;
  hostConnect: HostConnectInfo | null;
  devices: ClientPresence[];
  readOnlyMode: boolean;
  onClose: () => void;
  onToggleReadOnly: (next: boolean) => Promise<void>;
  onRegeneratePin: () => Promise<void>;
  onSetCustomPin: (pin: string) => Promise<void>;
  onLockScreen: () => Promise<void>;
}

export const ConnectSecuritySheet: React.FC<ConnectSecuritySheetProps> = ({
  open,
  networkInfo,
  hostConnect,
  devices,
  readOnlyMode,
  onClose,
  onToggleReadOnly,
  onRegeneratePin,
  onSetCustomPin,
  onLockScreen,
}) => {
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [customPin, setCustomPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);
  const [showIosPwaGuide, setShowIosPwaGuide] = useState(false);
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();

  if (!open) return null;

  const baseUrl = networkInfo?.lanUrl || window.location.origin;
  const qrValue = hostConnect?.qrToken
    ? `${baseUrl}/?qr=${encodeURIComponent(hostConnect.qrToken)}&role=ios`
    : baseUrl;

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    if (!/^\d{4,6}$/.test(customPin.trim())) {
      setPinError('กรุณากรอกตัวเลข 4–6 หลัก');
      return;
    }
    setSavingPin(true);
    try {
      await onSetCustomPin(customPin.trim());
      setCustomPin('');
    } catch (err) {
      setPinError((err as Error).message);
    } finally {
      setSavingPin(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="เชื่อมต่อ iOS และความปลอดภัยวง LAN"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/30 backdrop-blur-md p-0 sm:p-5"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="animate-sheet glass-surface-strong flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl sm:rounded-3xl shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-slate-900/6 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">เชื่อมต่อ iOS และความปลอดภัยวง LAN</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              สแกน QR Code จากกล้อง iPhone เพื่อเข้าใช้งานทันทีโดยไม่ต้องพิมพ์ IP
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างเชื่อมต่อ"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-900/8 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900 shrink-0"
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="overflow-y-auto p-6 space-y-6">
          {/* QR + Network Info Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-[212px_1fr] gap-6 items-start">
            <div className="flex flex-col items-center rounded-2xl bg-white p-4 border border-slate-900/6 shadow-xs mx-auto sm:mx-0">
              <VectorQrCode value={qrValue} size={180} />
              <p className="mt-2.5 text-[11px] text-slate-500 text-center">
                Vector SVG QR · ฝัง Token เข้าใช้งานทันที
              </p>
            </div>

            <div className="space-y-4 min-w-0">
              {/* LAN IP */}
              <div>
                <p className="text-xs font-medium text-slate-500">ที่อยู่เซิร์ฟเวอร์ในวง LAN</p>
                <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl bg-white px-3.5 py-2.5 border border-slate-900/8">
                  <span className="truncate font-mono-tabular text-sm font-medium text-slate-900">
                    {networkInfo?.lanUrl || 'http://127.0.0.1:3000'}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyValue('lan', networkInfo?.lanUrl || window.location.origin)}
                    aria-label="คัดลอก LAN URL"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
                  >
                    {copiedField === 'lan' ? (
                      <AnimatedCheckBurstIcon size={17} className="text-emerald-600" />
                    ) : (
                      <CopyIcon size={16} />
                    )}
                  </button>
                </div>
                {networkInfo?.mdnsUrl && (
                  <p className="mt-1.5 text-xs text-slate-500 font-mono-tabular truncate">
                    mDNS / Bonjour: {networkInfo.mdnsUrl}
                  </p>
                )}
              </div>

              {/* Ephemeral PIN */}
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-slate-500">รหัส PIN ยืนยันอุปกรณ์</p>
                  {!hostConnect?.isEnvManaged && (
                    <button
                      type="button"
                      onClick={onRegeneratePin}
                      className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 hover:text-blue-700"
                    >
                      <RefreshIcon size={13} />
                      <span>สุ่มรหัสใหม่</span>
                    </button>
                  )}
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2 rounded-xl bg-white px-4 py-2.5 border border-slate-900/8">
                  <span
                    data-testid="host-pin-display"
                    className="font-mono-tabular text-xl font-bold tracking-[0.28em] text-slate-900"
                  >
                    {hostConnect?.pin || '----'}
                  </span>
                  <button
                    type="button"
                    onClick={() => hostConnect?.pin && copyValue('pin', hostConnect.pin)}
                    aria-label="คัดลอกรหัส PIN"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 shrink-0"
                  >
                    {copiedField === 'pin' ? (
                      <AnimatedCheckBurstIcon size={17} className="text-emerald-600" />
                    ) : (
                      <CopyIcon size={16} />
                    )}
                  </button>
                </div>

                {!hostConnect?.isEnvManaged && (
                  <form onSubmit={handlePinSubmit} className="mt-2.5 flex items-center gap-2">
                    <label htmlFor="custom-pin-input" className="sr-only">
                      ตั้งรหัส PIN ใหม่ 4 ถึง 6 หลัก
                    </label>
                    <input
                      id="custom-pin-input"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={customPin}
                      onChange={(e) => setCustomPin(e.target.value.replace(/\D/g, ''))}
                      placeholder="ตั้งรหัส PIN เอง (4–6 หลัก)"
                      className="h-10 flex-1 rounded-xl border border-slate-900/10 bg-white px-3 text-sm font-mono-tabular text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={savingPin || customPin.length < 4}
                      className="h-10 rounded-xl bg-slate-900 px-3.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      บันทึก PIN
                    </button>
                  </form>
                )}
                {pinError && <p className="mt-1 text-xs text-rose-600">{pinError}</p>}
              </div>
            </div>
          </div>

          <hr className="border-slate-900/6" />

          {/* Security Controls Row */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Read-Only Mode */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 border border-slate-900/6">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <ShieldIcon size={17} className={readOnlyMode ? 'text-amber-600' : 'text-emerald-600'} />
                  <span>โหมดอ่านอย่างเดียว</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {readOnlyMode
                    ? 'ปิดสิทธิ์แก้ไข ลบ และอัปโหลดชั่วคราว'
                    : 'อนุญาตให้ iOS อัปโหลดและจัดการไฟล์บน PC'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={readOnlyMode}
                aria-label="สลับโหมดอ่านอย่างเดียว"
                onClick={() => onToggleReadOnly(!readOnlyMode)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-blue-500 ${
                  readOnlyMode ? 'bg-amber-500' : 'bg-slate-200'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                    readOnlyMode ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>

            {/* Lock Screen with PIN Gate */}
            <div className="flex items-center justify-between gap-3 rounded-2xl bg-white p-4 border border-slate-900/6">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <LockIcon size={17} className="text-slate-700" />
                  <span>ล็อกหน้าจอด้วย PIN</span>
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  แสดงหน้าต่างกระจกฝ้าเพื่อยืนยันรหัส PIN ก่อนเข้าถึง
                </p>
              </div>
              <button
                type="button"
                onClick={onLockScreen}
                className="h-10 rounded-xl border border-slate-900/10 bg-slate-50 px-3.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 whitespace-nowrap shrink-0"
              >
                ล็อกทันที
              </button>
            </div>
          </div>

          {/* Connected Devices + PWA Install */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div>
              <p className="text-xs font-medium text-slate-500">
                อุปกรณ์ที่เชื่อมต่ออยู่ในวง LAN ({devices.length})
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-700">
                {devices.map((dev) => (
                  <span key={dev.id} className="inline-flex items-center gap-1.5">
                    {dev.role === 'ios' ? (
                      <DevicePhoneIcon size={14} className="text-blue-600" />
                    ) : (
                      <DeviceDesktopIcon size={14} className="text-slate-700" />
                    )}
                    <span>{dev.label}</span>
                  </span>
                ))}
              </div>
            </div>

            {!isInstalled && (
              <div className="shrink-0">
                {isInstallable ? (
                  <button
                    type="button"
                    onClick={install}
                    className="inline-flex h-10 items-center gap-2 rounded-xl bg-blue-600 px-4 text-xs font-medium text-white hover:bg-blue-700 whitespace-nowrap"
                  >
                    <DownloadIcon size={15} />
                    <span>ติดตั้งเป็นแอป (PWA)</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowIosPwaGuide((v) => !v)}
                    className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-900/10 bg-white px-3.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <ShareIOSIcon size={15} />
                    <span>{isIOS ? 'เพิ่มลงหน้าจอโฮม iPhone' : 'วิธีติดตั้งบน iOS Safari'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {showIosPwaGuide && (
            <div className="rounded-2xl bg-blue-50/70 border border-blue-200/70 p-4 text-xs text-slate-700 leading-relaxed">
              <p className="font-semibold text-slate-900">วิธีติดตั้งเต็มจอแบบ Native บน iPhone / iPad</p>
              <p className="mt-1">
                1. เปิดลิงก์วง LAN นี้ใน Safari บน iPhone แล้วแตะปุ่ม <strong>แชร์ (Share)</strong> ด้านล่าง
              </p>
              <p className="mt-0.5">
                2. เลื่อนลงแล้วเลือก <strong>เพิ่มไปยังหน้าจอโฮม (Add to Home Screen)</strong> เพื่อใช้งานแบบเต็มจอไม่มีแถบ URL
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
