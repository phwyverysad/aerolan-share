import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DestinationPickerModal, NamePromptModal } from './components/ActionModals';
import {
  ClipboardSheet,
  PinLockGate,
  StagingShelfCard,
  TrashSheet,
  UndoToast,
} from './components/ClipboardAndStaging';
import { ConnectSecuritySheet } from './components/ConnectSecuritySheet';
import { ContextMenu, type ContextMenuItem } from './components/ContextMenu';
import { FileCard } from './components/FileCard';
import { FloatingDock } from './components/FloatingDock';
import { MorphingSegmented } from './components/MorphingSegmented';
import { SpatialLightbox } from './components/SpatialLightbox';
import {
  AeroLanLogoIcon,
  AnimatedTrashIcon,
  ChevronRightIcon,
  CloseIcon,
  CopyIcon,
  CutIcon,
  DeviceDesktopIcon,
  DevicePhoneIcon,
  DownloadIcon,
  EyeIcon,
  FileUploadIcon,
  FolderPlusIcon,
  FolderUploadIcon,
  GridIcon,
  ListIcon,
  MoveIcon,
  PasteIcon,
  QrIcon,
  RefreshIcon,
  RenameIcon,
  SearchIcon,
  SelectAllIcon,
  ShieldIcon,
  SortIcon,
  UploadIcon,
} from './components/SvgIcons';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type {
  AmbientSystemState,
  ClientPresence,
  ClipboardItem,
  DevicePerspective,
  FileCategory,
  FileEntry,
  HostConnectInfo,
  NetworkInfo,
  StagedItem,
  TransferTask,
  TrashRecord,
  ViewMode,
} from './types';
import { formatBytes } from './utils/format';
import {
  computeShiftRangeSelection,
  isEditableElement,
  sortFileEntries,
  type SortDirection,
  type SortField,
} from './utils/selectionLogic';
import {
  downloadZipStream,
  uploadFileParallel,
  type TelemetrySnapshot,
} from './utils/transferEngine';
import { computeGridColumns, computeVirtualWindow } from './utils/virtualScroll';

interface ToastState {
  id: number;
  message: string;
  trashIds?: string[];
}

interface FileClipboardState {
  mode: 'copy' | 'cut';
  paths: string[];
}

interface ContextMenuState {
  open: boolean;
  x: number;
  y: number;
  targetEntry: FileEntry | null;
}

interface MarqueeRect {
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

interface DroppedFileItem {
  file: File;
  relativePath: string;
}

async function collectDroppedFiles(dataTransfer: DataTransfer): Promise<DroppedFileItem[]> {
  const results: DroppedFileItem[] = [];
  const items = Array.from(dataTransfer.items || []);

  const readEntry = async (entry: FileSystemEntry, prefix: string): Promise<void> => {
    if (entry.isFile) {
      const fileEntry = entry as FileSystemFileEntry;
      await new Promise<void>((resolve) => {
        fileEntry.file(
          (file) => {
            results.push({
              file,
              relativePath: prefix ? `${prefix}/${file.name}` : file.name,
            });
            resolve();
          },
          () => resolve()
        );
      });
    } else if (entry.isDirectory) {
      const dirEntry = entry as FileSystemDirectoryEntry;
      const reader = dirEntry.createReader();
      const readAll = async (): Promise<FileSystemEntry[]> => {
        const all: FileSystemEntry[] = [];
        while (true) {
          const batch = await new Promise<FileSystemEntry[]>((resolve) =>
            reader.readEntries(resolve, () => resolve([]))
          );
          if (batch.length === 0) break;
          all.push(...batch);
        }
        return all;
      };
      const children = await readAll();
      const nextPrefix = prefix ? `${prefix}/${dirEntry.name}` : dirEntry.name;
      for (const child of children) {
        await readEntry(child, nextPrefix);
      }
    }
  };

  let usedEntries = false;
  for (const item of items) {
    const webkitEntry = (
      item as DataTransferItem & { webkitGetAsEntry?: () => FileSystemEntry | null }
    ).webkitGetAsEntry?.();
    if (webkitEntry) {
      usedEntries = true;
      await readEntry(webkitEntry, '');
    }
  }

  if (!usedEntries && dataTransfer.files?.length) {
    for (const file of Array.from(dataTransfer.files)) {
      results.push({
        file,
        relativePath: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
      });
    }
  }
  return results;
}

export default function App() {
  const isOnline = useOnlineStatus();

  // Auth & Session (kept strictly in React memory + HttpOnly cookie, never localStorage)
  const [authToken, setAuthToken] = useState<string>('');
  const [isLocked, setIsLocked] = useState<boolean>(false);
  const [authReady, setAuthReady] = useState<boolean>(false);

  // Network & Device Perspective
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [hostConnect, setHostConnect] = useState<HostConnectInfo | null>(null);
  const [readOnlyMode, setReadOnlyMode] = useState<boolean>(false);
  const [devices, setDevices] = useState<ClientPresence[]>([]);
  const [perspective, setPerspective] = useState<DevicePerspective>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('role') === 'ios') return 'ios';
    const isMobileIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
    return isMobileIOS ? 'ios' : 'host';
  });

  // File System State
  const [currentPath, setCurrentPath] = useState<string>('');
  const [entries, setEntries] = useState<FileEntry[]>([]);
  const [totalFolderSize, setTotalFolderSize] = useState<number>(0);
  const [loadingFiles, setLoadingFiles] = useState<boolean>(true);
  const [fsError, setFsError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FileCategory>('all');
  const [sortField, setSortField] = useState<SortField>('name');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [selectedPaths, setSelectedPaths] = useState<string[]>([]);
  const [selectionAnchor, setSelectionAnchor] = useState<string | null>(null);

  // Internal File Clipboard (Ctrl+C / Ctrl+X / Ctrl+V)
  const [fileClipboard, setFileClipboard] = useState<FileClipboardState | null>(null);

  // Right-Click Custom Context Menu
  const [contextMenu, setContextMenu] = useState<ContextMenuState>({
    open: false,
    x: 0,
    y: 0,
    targetEntry: null,
  });

  // Marquee Rubber-Band Selection
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);

  // Real-time Shared State (WebSocket synced)
  const [clipboardItems, setClipboardItems] = useState<ClipboardItem[]>([]);
  const [stagedItems, setStagedItems] = useState<StagedItem[]>([]);
  const [trashItems, setTrashItems] = useState<TrashRecord[]>([]);

  // Telemetry & Ambient State
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);
  const [, setTransferTasks] = useState<TransferTask[]>([]);
  const [ambientState, setAmbientState] = useState<AmbientSystemState>('idle');

  // Layer 4 Overlays
  const [lightboxEntry, setLightboxEntry] = useState<FileEntry | null>(null);
  const [lightboxOrigin, setLightboxOrigin] = useState<DOMRect | null>(null);
  const [connectOpen, setConnectOpen] = useState<boolean>(false);
  const [clipboardOpen, setClipboardOpen] = useState<boolean>(false);
  const [trashOpen, setTrashOpen] = useState<boolean>(false);
  const [nameModalMode, setNameModalMode] = useState<'mkdir' | 'rename' | null>(null);
  const [destModalAction, setDestModalAction] = useState<'copy' | 'move' | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  // Drag & Drop State
  const [dropTargetFolder, setDropTargetFolder] = useState<string | null>(null);
  const [externalFileDragOver, setExternalFileDragOver] = useState<boolean>(false);
  const draggedPathsRef = useRef<string[]>([]);

  // Virtual Scroller Refs & Dimensions
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState<number>(1280);
  const [scrollTop, setScrollTop] = useState<number>(0);
  const [viewportHeight, setViewportHeight] = useState<number>(720);

  // Separated Native File vs Folder Pickers
  const uploadFilesInputRef = useRef<HTMLInputElement>(null);
  const uploadFolderInputRef = useRef<HTMLInputElement>(null);
  const stageInputRef = useRef<HTMLInputElement>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const currentPathRef = useRef<string>('');
  currentPathRef.current = currentPath;

  // Apply webkitdirectory/directory attributes cleanly to the folder picker input
  useEffect(() => {
    const el = uploadFolderInputRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  const isAnySheetOpen = Boolean(
    lightboxEntry || connectOpen || clipboardOpen || trashOpen || nameModalMode || destModalAction || isLocked
  );

  const showToast = useCallback((message: string, trashIds?: string[]) => {
    setToast({ id: Date.now(), message, trashIds });
  }, []);

  const flashSuccessAmbient = useCallback(() => {
    setAmbientState('success');
    setTimeout(() => {
      setAmbientState((prev) => (prev === 'success' ? 'idle' : prev));
    }, 2400);
  }, []);

  const apiFetch = useCallback(
    async (url: string, init: RequestInit = {}, overrideToken?: string) => {
      const token = overrideToken ?? authToken;
      const headers = new Headers(init.headers || {});
      headers.set('X-Requested-With', 'AeroLAN');
      if (token) headers.set('Authorization', `Bearer ${token}`);
      const res = await fetch(url, {
        ...init,
        headers,
        credentials: 'include',
      });
      if (res.status === 401) {
        setIsLocked(true);
      }
      return res;
    },
    [authToken]
  );

  const fetchDirectory = useCallback(
    async (relPath: string, overrideToken?: string) => {
      setLoadingFiles(true);
      setFsError(null);
      try {
        const res = await apiFetch(
          `/api/fs/list?path=${encodeURIComponent(relPath)}`,
          {},
          overrideToken
        );
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          throw new Error((data as { error?: string }).error || 'ไม่สามารถโหลดรายการไฟล์ได้');
        }
        const data = (await res.json()) as {
          currentPath: string;
          entries: FileEntry[];
          totalSize: number;
        };
        setCurrentPath(data.currentPath);
        setEntries(data.entries);
        setTotalFolderSize(data.totalSize);
      } catch (err) {
        setFsError((err as Error).message);
      } finally {
        setLoadingFiles(false);
      }
    },
    [apiFetch]
  );

  const fetchAuxiliaryData = useCallback(
    async (overrideToken?: string) => {
      const [connectRes, trashRes, stagingRes, clipRes] = await Promise.all([
        apiFetch('/api/auth/host-connect', {}, overrideToken),
        apiFetch('/api/fs/trash', {}, overrideToken),
        apiFetch('/api/staging', {}, overrideToken),
        apiFetch('/api/clipboard', {}, overrideToken),
      ]);
      if (connectRes.ok) {
        const info = (await connectRes.json()) as HostConnectInfo;
        setHostConnect(info);
        setReadOnlyMode(info.readOnlyMode);
      }
      if (trashRes.ok) {
        const data = (await trashRes.json()) as { items: TrashRecord[] };
        setTrashItems(data.items || []);
      }
      if (stagingRes.ok) {
        const data = (await stagingRes.json()) as { items: StagedItem[] };
        setStagedItems(data.items || []);
      }
      if (clipRes.ok) {
        const data = (await clipRes.json()) as { items: ClipboardItem[] };
        setClipboardItems(data.items || []);
      }
    },
    [apiFetch]
  );

  // Initial Bootstrap: Network info + QR token / Host session
  useEffect(() => {
    let cancelled = false;
    async function bootstrap() {
      try {
        const netRes = await fetch('/api/network/info');
        if (netRes.ok && !cancelled) {
          const info = (await netRes.json()) as NetworkInfo;
          setNetworkInfo(info);
          setReadOnlyMode(info.readOnlyMode);
        }

        const params = new URLSearchParams(window.location.search);
        const qrParam = params.get('qr');
        const lockParam = params.get('lock');

        if (lockParam === '1') {
          if (!cancelled) {
            setIsLocked(true);
            setAuthReady(true);
            setLoadingFiles(false);
          }
          return;
        }

        if (qrParam) {
          const verifyRes = await fetch('/api/auth/verify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Requested-With': 'AeroLAN',
            },
            credentials: 'include',
            body: JSON.stringify({
              qrToken: qrParam,
              role: params.get('role') === 'ios' ? 'ios' : 'host',
              deviceLabel: params.get('role') === 'ios' ? 'iPhone Safari' : 'PC Host',
            }),
          });
          if (verifyRes.ok && !cancelled) {
            const authData = (await verifyRes.json()) as { token: string };
            setAuthToken(authData.token);
            setIsLocked(false);
            setAuthReady(true);
            window.history.replaceState({}, '', '/');
            await Promise.all([
              fetchDirectory('', authData.token),
              fetchAuxiliaryData(authData.token),
            ]);
            return;
          }
        }

        const hostRes = await fetch('/api/auth/host-session', {
          method: 'POST',
          headers: { 'X-Requested-With': 'AeroLAN' },
          credentials: 'include',
        });
        if (hostRes.ok && !cancelled) {
          const data = (await hostRes.json()) as { token: string; readOnlyMode: boolean };
          setAuthToken(data.token);
          setReadOnlyMode(data.readOnlyMode);
          setIsLocked(false);
          setAuthReady(true);
          await Promise.all([fetchDirectory('', data.token), fetchAuxiliaryData(data.token)]);
        } else if (!cancelled) {
          setIsLocked(true);
          setAuthReady(true);
          setLoadingFiles(false);
        }
      } catch {
        if (!cancelled) {
          setAuthReady(true);
          setLoadingFiles(false);
        }
      }
    }
    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  // Real-time WebSocket Hub with automatic reconnection
  useEffect(() => {
    if (!authReady || isLocked || !authToken) return;
    let disposed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectWs = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'presence:identify',
            payload: {
              role: perspective,
              label: perspective === 'ios' ? 'iPhone Safari' : 'PC Host',
            },
          })
        );
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as {
            type: string;
            payload: Record<string, unknown>;
          };
          if (msg.type === 'init') {
            if (Array.isArray(msg.payload.clipboard)) {
              setClipboardItems(msg.payload.clipboard as ClipboardItem[]);
            }
            if (Array.isArray(msg.payload.stagedItems)) {
              setStagedItems(msg.payload.stagedItems as StagedItem[]);
            }
            if (Array.isArray(msg.payload.devices)) {
              setDevices(msg.payload.devices as ClientPresence[]);
            }
            if (typeof msg.payload.readOnlyMode === 'boolean') {
              setReadOnlyMode(msg.payload.readOnlyMode);
            }
          } else if (msg.type === 'fs:changed') {
            void fetchDirectory(currentPathRef.current);
            void apiFetch('/api/fs/trash')
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => d && setTrashItems((d as { items: TrashRecord[] }).items || []));
          } else if (msg.type === 'clipboard:sync') {
            setClipboardItems((msg.payload.items as ClipboardItem[]) || []);
          } else if (msg.type === 'staging:update') {
            setStagedItems((msg.payload.items as StagedItem[]) || []);
          } else if (msg.type === 'presence:update') {
            setDevices((msg.payload.devices as ClientPresence[]) || []);
          } else if (msg.type === 'settings:update') {
            if (typeof msg.payload.readOnlyMode === 'boolean') {
              setReadOnlyMode(msg.payload.readOnlyMode);
            }
          }
        } catch {
          // ignore malformed frames
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          reconnectTimer = setTimeout(connectWs, 2500);
        }
      };
    };

    connectWs();
    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [authReady, isLocked, authToken, perspective, fetchDirectory, apiFetch]);

  // Measure Virtual Scroll Container
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const updateSize = () => {
      setContainerWidth(el.clientWidth || 1280);
      setViewportHeight(el.clientHeight || window.innerHeight - 200);
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    window.addEventListener('resize', updateSize);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateSize);
    };
  }, []);

  // Filtered & Sorted Entries
  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = entries.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (q && !item.name.toLowerCase().includes(q)) return false;
      return true;
    });
    return sortFileEntries(filtered, sortField, sortDir);
  }, [entries, searchQuery, categoryFilter, sortField, sortDir]);

  const orderedVisiblePaths = useMemo(
    () => filteredEntries.map((e) => e.path),
    [filteredEntries]
  );

  const currentFolders = useMemo(
    () => entries.filter((e) => e.isDir && !selectedPaths.includes(e.path)),
    [entries, selectedPaths]
  );

  // Virtual Window Calculation
  const gridColumns = viewMode === 'grid' ? computeGridColumns(containerWidth) : 1;
  const rowHeight = viewMode === 'grid' ? 204 : 76;
  const virtualWindow = useMemo(
    () =>
      computeVirtualWindow({
        itemCount: filteredEntries.length,
        columns: gridColumns,
        rowHeight,
        scrollTop,
        viewportHeight,
        overscanRows: 3,
      }),
    [filteredEntries.length, gridColumns, rowHeight, scrollTop, viewportHeight]
  );

  const visibleEntries = useMemo(
    () => filteredEntries.slice(virtualWindow.startIndex, virtualWindow.endIndex),
    [filteredEntries, virtualWindow.startIndex, virtualWindow.endIndex]
  );

  // Navigation & Selection
  const navigateTo = useCallback(
    (nextPath: string) => {
      setSelectedPaths([]);
      setSelectionAnchor(null);
      setSearchQuery('');
      setCategoryFilter('all');
      setContextMenu((m) => ({ ...m, open: false }));
      if (scrollContainerRef.current) scrollContainerRef.current.scrollTop = 0;
      setScrollTop(0);
      void fetchDirectory(nextPath);
    },
    [fetchDirectory]
  );

  const handleToggleSelect = useCallback(
    (entryPath: string, shiftKey = false) => {
      if (shiftKey && selectionAnchor) {
        setSelectedPaths((prev) =>
          computeShiftRangeSelection(orderedVisiblePaths, selectionAnchor, entryPath, prev)
        );
      } else {
        setSelectedPaths((prev) =>
          prev.includes(entryPath) ? prev.filter((p) => p !== entryPath) : [...prev, entryPath]
        );
        setSelectionAnchor(entryPath);
      }
    },
    [orderedVisiblePaths, selectionAnchor]
  );

  const handleOpenEntry = useCallback(
    (entry: FileEntry, originRect: DOMRect | null) => {
      if (entry.isDir) {
        navigateTo(entry.path);
      } else {
        setLightboxOrigin(originRect);
        setLightboxEntry(entry);
      }
    },
    [navigateTo]
  );

  // Unified Card Click (Finder-like on PC Host, Single-tap Open on iOS Client)
  const handleCardClick = useCallback(
    (entry: FileEntry, e: React.MouseEvent, originRect: DOMRect | null) => {
      e.stopPropagation();
      setContextMenu((m) => ({ ...m, open: false }));

      if (perspective === 'ios') {
        if (selectedPaths.length > 0) {
          handleToggleSelect(entry.path, e.shiftKey);
        } else {
          handleOpenEntry(entry, originRect);
        }
        return;
      }

      // Desktop PC Host control:
      if (e.shiftKey) {
        setSelectedPaths((prev) =>
          computeShiftRangeSelection(orderedVisiblePaths, selectionAnchor, entry.path, prev)
        );
      } else if (e.ctrlKey || e.metaKey) {
        handleToggleSelect(entry.path, false);
      } else {
        setSelectedPaths([entry.path]);
        setSelectionAnchor(entry.path);
      }
    },
    [perspective, selectedPaths.length, handleToggleSelect, handleOpenEntry, orderedVisiblePaths, selectionAnchor]
  );

  // Parallel Chunked File / Folder Upload
  const handleUploadItems = useCallback(
    async (items: DroppedFileItem[], labelPrefix = 'ไฟล์') => {
      if (items.length === 0) return;
      if (readOnlyMode) {
        showToast('โหมดอ่านอย่างเดียวเปิดใช้งานอยู่ ไม่สามารถอัปโหลดได้');
        return;
      }

      setAmbientState('transferring');
      let successCount = 0;

      for (const item of items) {
        try {
          await uploadFileParallel({
            file: item.file,
            targetDir: currentPath,
            relativePath: item.relativePath,
            authToken,
            onTaskUpdate: (task) => {
              setTransferTasks((prev) => {
                const idx = prev.findIndex((t) => t.id === task.id);
                if (idx === -1) return [task, ...prev].slice(0, 12);
                const next = [...prev];
                next[idx] = task;
                return next;
              });
            },
            onTelemetry: (snap) => {
              setTelemetry(snap);
              if (wsRef.current?.readyState === WebSocket.OPEN) {
                wsRef.current.send(
                  JSON.stringify({
                    type: 'telemetry:report',
                    payload: {
                      active: snap.direction !== 'idle',
                      direction: snap.direction,
                      speedMBps: snap.speedMBps,
                      progress: snap.progress,
                      etaSeconds: snap.etaSeconds,
                      streams: snap.streams,
                      fileName: snap.activeFileName,
                    },
                  })
                );
              }
            },
          });
          successCount++;
        } catch (err) {
          showToast((err as Error).message);
        }
      }

      setTelemetry(null);
      if (successCount > 0) {
        flashSuccessAmbient();
        showToast(`อัปโหลด${labelPrefix}สำเร็จ ${successCount} ไฟล์ด้วย Parallel Chunk Stream`);
        await fetchDirectory(currentPath);
      } else {
        setAmbientState('idle');
      }
    },
    [authToken, currentPath, fetchDirectory, flashSuccessAmbient, readOnlyMode, showToast]
  );

  // iOS Staging Shelf
  const handleStageFiles = useCallback(
    async (files: FileList | File[]) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      setAmbientState('transferring');
      let count = 0;
      for (const file of list) {
        const res = await apiFetch('/api/staging/stage', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name),
            'X-Sender-Label': encodeURIComponent(
              perspective === 'ios' ? 'iPhone Safari' : 'PC Host'
            ),
          },
          body: file,
        });
        if (res.ok) count++;
      }
      if (count > 0) {
        flashSuccessAmbient();
        showToast(`พักคิวไฟล์ ${count} รายการบน iOS Staging Shelf แล้ว`);
      } else {
        setAmbientState('idle');
      }
    },
    [apiFetch, flashSuccessAmbient, perspective, showToast]
  );

  const handlePullStagedToPc = useCallback(
    async (id: string) => {
      const res = await apiFetch('/api/staging/pull', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, destination: currentPath }),
      });
      if (res.ok) {
        flashSuccessAmbient();
        showToast('ดึงไฟล์จาก iOS Staging Shelf เข้าโฟลเดอร์ PC สำเร็จ');
        await fetchDirectory(currentPath);
      } else {
        const d = await res.json().catch(() => ({}));
        showToast((d as { error?: string }).error || 'ไม่สามารถดึงไฟล์ได้');
      }
    },
    [apiFetch, currentPath, fetchDirectory, flashSuccessAmbient, showToast]
  );

  const handleDismissStaged = useCallback(
    async (id: string) => {
      await apiFetch(`/api/staging/${encodeURIComponent(id)}`, { method: 'DELETE' });
    },
    [apiFetch]
  );

  // Cut / Copy / Paste Internal File Clipboard
  const handleStageFileClipboard = useCallback(
    (mode: 'copy' | 'cut', pathsToStore?: string[]) => {
      const list = pathsToStore ?? selectedPaths;
      if (list.length === 0) return;
      setFileClipboard({ mode, paths: list });
      showToast(
        mode === 'cut'
          ? `ตัด ${list.length} รายการแล้ว — กด Ctrl+V หรือคลิกขวาเพื่อวาง`
          : `คัดลอก ${list.length} รายการแล้ว — กด Ctrl+V หรือคลิกขวาเพื่อวาง`
      );
    },
    [selectedPaths, showToast]
  );

  const handlePasteClipboard = useCallback(async () => {
    if (!fileClipboard || fileClipboard.paths.length === 0) return;
    if (readOnlyMode) {
      showToast('โหมดอ่านอย่างเดียวเปิดใช้งานอยู่ ไม่สามารถวางไฟล์ได้');
      return;
    }
    const action = fileClipboard.mode === 'cut' ? 'move' : 'copy';
    const res = await apiFetch('/api/fs/ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action,
        paths: fileClipboard.paths,
        destination: currentPath,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      showToast((d as { error?: string }).error || 'วางไฟล์ไม่สำเร็จ');
      return;
    }
    const count = fileClipboard.paths.length;
    if (fileClipboard.mode === 'cut') {
      setFileClipboard(null);
    }
    flashSuccessAmbient();
    showToast(
      action === 'move' ? `ย้าย ${count} รายการมาที่นี่แล้ว` : `วางสำเนา ${count} รายการเรียบร้อยแล้ว`
    );
    await fetchDirectory(currentPath);
  }, [apiFetch, currentPath, fetchDirectory, fileClipboard, flashSuccessAmbient, readOnlyMode, showToast]);

  // FS Operations
  const handleCreateOrRename = async (name: string) => {
    if (nameModalMode === 'mkdir') {
      const res = await apiFetch('/api/fs/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mkdir', destination: currentPath, newName: name }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error((d as { error?: string }).error || 'สร้างโฟลเดอร์ไม่สำเร็จ');
      }
      flashSuccessAmbient();
      showToast(`สร้างโฟลเดอร์ "${name}" เรียบร้อยแล้ว`);
      await fetchDirectory(currentPath);
    } else if (nameModalMode === 'rename' && selectedPaths.length === 1) {
      const res = await apiFetch('/api/fs/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'rename', path: selectedPaths[0], newName: name }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error((d as { error?: string }).error || 'เปลี่ยนชื่อไม่สำเร็จ');
      }
      setSelectedPaths([]);
      showToast(`เปลี่ยนชื่อเป็น "${name}" เรียบร้อยแล้ว`);
      await fetchDirectory(currentPath);
    }
  };

  const handleCopyOrMove = async (destination: string) => {
    if (!destModalAction || selectedPaths.length === 0) return;
    const res = await apiFetch('/api/fs/ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: destModalAction,
        paths: selectedPaths,
        destination,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      showToast((d as { error?: string }).error || 'ดำเนินการไม่สำเร็จ');
      return;
    }
    const label = destModalAction === 'copy' ? 'คัดลอก' : 'ย้าย';
    showToast(`${label} ${selectedPaths.length} รายการเรียบร้อยแล้ว`);
    setSelectedPaths([]);
    await fetchDirectory(currentPath);
  };

  const handleSoftDelete = useCallback(
    async (explicitPaths?: string[]) => {
      const targetPaths = explicitPaths ?? selectedPaths;
      if (targetPaths.length === 0) return;
      if (readOnlyMode) {
        showToast('โหมดอ่านอย่างเดียวเปิดใช้งานอยู่ ไม่สามารถลบไฟล์ได้');
        return;
      }
      const res = await apiFetch('/api/fs/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete', paths: targetPaths }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        showToast((d as { error?: string }).error || 'ลบไฟล์ไม่สำเร็จ');
        return;
      }
      const data = (await res.json()) as { trashed?: TrashRecord[] };
      const trashedIds = (data.trashed || []).map((t) => t.id);
      setSelectedPaths([]);
      showToast(`ย้าย ${trashedIds.length} รายการลงถังขยะชั่วคราวแล้ว`, trashedIds);
      await fetchDirectory(currentPath);
      const trashRes = await apiFetch('/api/fs/trash');
      if (trashRes.ok) {
        const td = (await trashRes.json()) as { items: TrashRecord[] };
        setTrashItems(td.items || []);
      }
    },
    [apiFetch, currentPath, fetchDirectory, readOnlyMode, selectedPaths, showToast]
  );

  const handleRestoreTrash = useCallback(
    async (ids: string[]) => {
      const res = await apiFetch('/api/fs/ops', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore', trashIds: ids }),
      });
      if (res.ok) {
        setToast(null);
        flashSuccessAmbient();
        showToast(`กู้คืนไฟล์ ${ids.length} รายการกลับคืนเดิมแล้ว`);
        await fetchDirectory(currentPath);
        const trashRes = await apiFetch('/api/fs/trash');
        if (trashRes.ok) {
          const td = (await trashRes.json()) as { items: TrashRecord[] };
          setTrashItems(td.items || []);
        }
      }
    },
    [apiFetch, currentPath, fetchDirectory, flashSuccessAmbient, showToast]
  );

  const handleEmptyTrash = async () => {
    const res = await apiFetch('/api/fs/ops', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'emptyTrash' }),
    });
    if (res.ok) {
      setTrashItems([]);
      showToast('ล้างถังขยะเรียบร้อยแล้ว');
    }
  };

  // Download Single or Level-0 Store ZIP
  const handleDownloadSelected = useCallback(
    async (explicitPaths?: string[]) => {
      const targetPaths = explicitPaths ?? selectedPaths;
      if (targetPaths.length === 0) return;
      if (targetPaths.length === 1) {
        const item = entries.find((e) => e.path === targetPaths[0]);
        if (item && !item.isDir) {
          const a = document.createElement('a');
          a.href = `/api/transfer/download?path=${encodeURIComponent(item.path)}&download=1&token=${encodeURIComponent(authToken)}`;
          a.download = item.name;
          document.body.appendChild(a);
          a.click();
          a.remove();
          showToast(`เริ่มดาวน์โหลด "${item.name}"`);
          return;
        }
      }
      try {
        setAmbientState('transferring');
        await downloadZipStream(targetPaths, authToken);
        flashSuccessAmbient();
        showToast(`ดาวน์โหลด ZIP (Level 0 Store) ${targetPaths.length} รายการสำเร็จ`);
      } catch (err) {
        setAmbientState('idle');
        showToast((err as Error).message);
      }
    },
    [authToken, entries, flashSuccessAmbient, selectedPaths, showToast]
  );

  // Global Desktop Keyboard Shortcuts (Ctrl+A, Ctrl+C/X/V, F2, Delete, Enter, Escape, Ctrl+Z, Arrows)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isAnySheetOpen) return;
      if (isEditableElement(e.target)) return;

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      // Ctrl/Cmd + A -> Select All visible items
      if (mod && key === 'a') {
        e.preventDefault();
        setSelectedPaths(orderedVisiblePaths);
        if (orderedVisiblePaths.length > 0) setSelectionAnchor(orderedVisiblePaths[0]);
        return;
      }

      // Ctrl/Cmd + C -> Copy selected
      if (mod && key === 'c' && selectedPaths.length > 0 && !readOnlyMode) {
        e.preventDefault();
        handleStageFileClipboard('copy');
        return;
      }

      // Ctrl/Cmd + X -> Cut selected
      if (mod && key === 'x' && selectedPaths.length > 0 && !readOnlyMode) {
        e.preventDefault();
        handleStageFileClipboard('cut');
        return;
      }

      // Ctrl/Cmd + V -> Paste here
      if (mod && key === 'v' && fileClipboard && !readOnlyMode) {
        e.preventDefault();
        void handlePasteClipboard();
        return;
      }

      // Ctrl/Cmd + Z -> Undo recent delete
      if (mod && key === 'z' && toast?.trashIds?.length) {
        e.preventDefault();
        void handleRestoreTrash(toast.trashIds);
        return;
      }

      // F2 -> Rename single selected item
      if (e.key === 'F2' && selectedPaths.length === 1 && !readOnlyMode) {
        e.preventDefault();
        setNameModalMode('rename');
        return;
      }

      // Delete / Backspace -> Soft Delete
      if ((e.key === 'Delete' || e.key === 'Backspace') && selectedPaths.length > 0 && !readOnlyMode) {
        e.preventDefault();
        void handleSoftDelete();
        return;
      }

      // Enter -> Open single selected item
      if (e.key === 'Enter' && selectedPaths.length === 1) {
        e.preventDefault();
        const entry = filteredEntries.find((f) => f.path === selectedPaths[0]);
        if (entry) handleOpenEntry(entry, null);
        return;
      }

      // Escape -> Close context menu or clear selection
      if (e.key === 'Escape') {
        if (contextMenu.open) {
          setContextMenu((m) => ({ ...m, open: false }));
        } else if (selectedPaths.length > 0) {
          setSelectedPaths([]);
          setSelectionAnchor(null);
        }
        return;
      }

      // Arrow spatial navigation
      if (
        ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key) &&
        orderedVisiblePaths.length > 0
      ) {
        e.preventDefault();
        const step =
          e.key === 'ArrowRight'
            ? 1
            : e.key === 'ArrowLeft'
              ? -1
              : e.key === 'ArrowDown'
                ? gridColumns
                : -gridColumns;
        const currIdx = selectionAnchor ? orderedVisiblePaths.indexOf(selectionAnchor) : -1;
        const nextIdx =
          currIdx === -1
            ? 0
            : Math.min(orderedVisiblePaths.length - 1, Math.max(0, currIdx + step));
        const nextPath = orderedVisiblePaths[nextIdx];
        if (e.shiftKey) {
          setSelectedPaths((prev) =>
            computeShiftRangeSelection(orderedVisiblePaths, selectionAnchor ?? nextPath, nextPath, prev)
          );
        } else {
          setSelectedPaths([nextPath]);
        }
        setSelectionAnchor(nextPath);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    contextMenu.open,
    fileClipboard,
    filteredEntries,
    gridColumns,
    handleOpenEntry,
    handlePasteClipboard,
    handleRestoreTrash,
    handleSoftDelete,
    handleStageFileClipboard,
    isAnySheetOpen,
    orderedVisiblePaths,
    readOnlyMode,
    selectedPaths,
    selectionAnchor,
    toast,
  ]);

  // Marquee Rubber-band Selection on Empty Canvas
  const handleCanvasMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-file-card="true"]')) return;
    setContextMenu((m) => ({ ...m, open: false }));
    if (!e.ctrlKey && !e.metaKey && !e.shiftKey) {
      setSelectedPaths([]);
      setSelectionAnchor(null);
    }
    setMarquee({
      startX: e.clientX,
      startY: e.clientY,
      currentX: e.clientX,
      currentY: e.clientY,
    });
  };

  useEffect(() => {
    if (!marquee) return;
    const onMove = (e: MouseEvent) => {
      setMarquee((prev) => (prev ? { ...prev, currentX: e.clientX, currentY: e.clientY } : null));
      const left = Math.min(marquee.startX, e.clientX);
      const right = Math.max(marquee.startX, e.clientX);
      const top = Math.min(marquee.startY, e.clientY);
      const bottom = Math.max(marquee.startY, e.clientY);
      if (right - left < 8 && bottom - top < 8) return;

      const cards = document.querySelectorAll<HTMLElement>('[data-file-card="true"]');
      const hits: string[] = [];
      cards.forEach((card) => {
        const r = card.getBoundingClientRect();
        const intersects = !(r.right < left || r.left > right || r.bottom < top || r.top > bottom);
        const path = card.getAttribute('data-entry-path');
        if (intersects && path) hits.push(path);
      });
      setSelectedPaths(hits);
    };
    const onUp = () => setMarquee(null);

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [marquee]);

  // Context Menu Handlers (File Card & Empty Canvas)
  const handleCardContextMenu = useCallback(
    (e: React.MouseEvent, entry: FileEntry) => {
      e.preventDefault();
      e.stopPropagation();
      if (!selectedPaths.includes(entry.path)) {
        setSelectedPaths([entry.path]);
        setSelectionAnchor(entry.path);
      }
      setContextMenu({ open: true, x: e.clientX, y: e.clientY, targetEntry: entry });
    },
    [selectedPaths]
  );

  const handleCanvasContextMenu = useCallback((e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('[data-file-card="true"]')) return;
    e.preventDefault();
    setContextMenu({ open: true, x: e.clientX, y: e.clientY, targetEntry: null });
  }, []);

  const contextMenuItems: ContextMenuItem[] = useMemo(() => {
    if (!contextMenu.open) return [];
    const target = contextMenu.targetEntry;

    if (target) {
      const effectivePaths = selectedPaths.includes(target.path) ? selectedPaths : [target.path];
      const count = effectivePaths.length;
      return [
        {
          id: 'open',
          label: target.isDir ? 'เปิดโฟลเดอร์' : 'เปิดดูตัวอย่าง',
          shortcut: 'Enter',
          icon: <EyeIcon size={15} />,
          disabled: count > 1,
          onClick: () => handleOpenEntry(target, null),
        },
        {
          id: 'download',
          label: count > 1 || target.isDir ? `ดาวน์โหลดเป็น ZIP (${count})` : 'ดาวน์โหลดไฟล์',
          icon: <DownloadIcon size={15} />,
          onClick: () => void handleDownloadSelected(effectivePaths),
        },
        {
          id: 'cut',
          label: count > 1 ? `ตัด (${count} รายการ)` : 'ตัด',
          shortcut: 'Ctrl+X',
          icon: <CutIcon size={15} />,
          disabled: readOnlyMode,
          dividerBefore: true,
          onClick: () => handleStageFileClipboard('cut', effectivePaths),
        },
        {
          id: 'copy',
          label: count > 1 ? `คัดลอก (${count} รายการ)` : 'คัดลอก',
          shortcut: 'Ctrl+C',
          icon: <CopyIcon size={15} />,
          disabled: readOnlyMode,
          onClick: () => handleStageFileClipboard('copy', effectivePaths),
        },
        {
          id: 'move',
          label: 'ย้ายไปยังโฟลเดอร์อื่น...',
          icon: <MoveIcon size={15} />,
          disabled: readOnlyMode,
          onClick: () => {
            setSelectedPaths(effectivePaths);
            setDestModalAction('move');
          },
        },
        {
          id: 'rename',
          label: 'เปลี่ยนชื่อ',
          shortcut: 'F2',
          icon: <RenameIcon size={15} />,
          disabled: readOnlyMode || count !== 1,
          onClick: () => {
            setSelectedPaths([target.path]);
            setNameModalMode('rename');
          },
        },
        {
          id: 'delete',
          label: count > 1 ? `ย้ายลงถังขยะ (${count})` : 'ย้ายลงถังขยะ',
          shortcut: 'Del',
          icon: <AnimatedTrashIcon size={15} />,
          danger: true,
          disabled: readOnlyMode,
          dividerBefore: true,
          onClick: () => void handleSoftDelete(effectivePaths),
        },
      ];
    }

    // Empty Workspace Canvas Context Menu
    return [
      ...(fileClipboard && !readOnlyMode
        ? [
            {
              id: 'paste',
              label:
                fileClipboard.mode === 'cut'
                  ? `ย้ายมาวางที่นี่ (${fileClipboard.paths.length})`
                  : `วางสำเนาที่นี่ (${fileClipboard.paths.length})`,
              shortcut: 'Ctrl+V',
              icon: <PasteIcon size={15} />,
              onClick: () => void handlePasteClipboard(),
            },
          ]
        : []),
      {
        id: 'upload-files',
        label: 'เลือกไฟล์เพื่ออัปโหลด...',
        icon: <FileUploadIcon size={15} />,
        disabled: readOnlyMode,
        dividerBefore: Boolean(fileClipboard && !readOnlyMode),
        onClick: () => uploadFilesInputRef.current?.click(),
      },
      {
        id: 'upload-folder',
        label: 'เลือกโฟลเดอร์เพื่ออัปโหลด...',
        icon: <FolderUploadIcon size={15} />,
        disabled: readOnlyMode,
        onClick: () => uploadFolderInputRef.current?.click(),
      },
      {
        id: 'mkdir',
        label: 'สร้างโฟลเดอร์ใหม่',
        icon: <FolderPlusIcon size={15} />,
        disabled: readOnlyMode,
        onClick: () => setNameModalMode('mkdir'),
      },
      {
        id: 'select-all',
        label: 'เลือกทั้งหมดในหน้านี้',
        shortcut: 'Ctrl+A',
        icon: <SelectAllIcon size={15} />,
        dividerBefore: true,
        disabled: orderedVisiblePaths.length === 0,
        onClick: () => {
          setSelectedPaths(orderedVisiblePaths);
          if (orderedVisiblePaths.length > 0) setSelectionAnchor(orderedVisiblePaths[0]);
        },
      },
      {
        id: 'refresh',
        label: 'รีเฟรชรายการไฟล์',
        icon: <RefreshIcon size={15} />,
        onClick: () => void fetchDirectory(currentPath),
      },
    ];
  }, [
    contextMenu.open,
    contextMenu.targetEntry,
    currentPath,
    fetchDirectory,
    fileClipboard,
    handleDownloadSelected,
    handleOpenEntry,
    handlePasteClipboard,
    handleSoftDelete,
    handleStageFileClipboard,
    orderedVisiblePaths,
    readOnlyMode,
    selectedPaths,
  ]);

  // Stacked Card Drag & Drop onto Folders
  const handleDragStartItem = (e: React.DragEvent, entry: FileEntry) => {
    const movingPaths = selectedPaths.includes(entry.path) ? selectedPaths : [entry.path];
    draggedPathsRef.current = movingPaths;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-aerolan-paths', JSON.stringify(movingPaths));

    const ghost = document.createElement('div');
    ghost.style.cssText =
      'position:fixed;top:-9999px;left:-9999px;padding:10px 16px;background:#ffffff;border:1px solid rgba(15,23,42,0.12);border-radius:14px;box-shadow:0 12px 24px rgba(15,23,42,0.16);font-family:Plus Jakarta Sans,Noto Sans Thai,sans-serif;font-size:13px;font-weight:600;color:#0f172a;display:flex;align-items:center;gap:8px;';
    const badge = document.createElement('span');
    badge.style.cssText =
      'display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 6px;border-radius:999px;background:#3b82f6;color:#fff;font-size:11px;font-weight:700;';
    badge.textContent = String(movingPaths.length);
    const label = document.createElement('span');
    label.textContent = movingPaths.length > 1 ? `ย้าย ${movingPaths.length} รายการ` : entry.name;
    ghost.appendChild(badge);
    ghost.appendChild(label);
    document.body.appendChild(ghost);
    e.dataTransfer.setDragImage(ghost, 24, 24);
    setTimeout(() => ghost.remove(), 0);
  };

  const handleDragOverFolder = (e: React.DragEvent, folderPath: string) => {
    if (readOnlyMode) return;
    if (draggedPathsRef.current.includes(folderPath)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDropTargetFolder(folderPath);
  };

  const handleDropOnFolder = async (e: React.DragEvent, folderPath: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTargetFolder(null);
    if (readOnlyMode) return;

    const raw = e.dataTransfer.getData('application/x-aerolan-paths');
    if (raw) {
      try {
        const paths = JSON.parse(raw) as string[];
        if (paths.length > 0 && !paths.includes(folderPath)) {
          const res = await apiFetch('/api/fs/ops', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'move', paths, destination: folderPath }),
          });
          if (res.ok) {
            setSelectedPaths([]);
            showToast(`ย้าย ${paths.length} รายการเข้าโฟลเดอร์ปลายทางแล้ว`);
            await fetchDirectory(currentPath);
          }
        }
      } catch {
        // ignore
      }
      draggedPathsRef.current = [];
      return;
    }

    const dropped = await collectDroppedFiles(e.dataTransfer);
    if (dropped.length > 0) {
      setAmbientState('transferring');
      for (const item of dropped) {
        await uploadFileParallel({
          file: item.file,
          targetDir: folderPath,
          relativePath: item.relativePath,
          authToken,
          onTaskUpdate: () => {},
          onTelemetry: (snap) => setTelemetry(snap),
        });
      }
      setTelemetry(null);
      flashSuccessAmbient();
      showToast(`อัปโหลด ${dropped.length} ไฟล์เข้าโฟลเดอร์เรียบร้อยแล้ว`);
      await fetchDirectory(currentPath);
    }
  };

  // Security & Settings Handlers
  const handleToggleReadOnly = async (next: boolean) => {
    const res = await apiFetch('/api/settings/readonly', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    });
    if (res.ok) {
      setReadOnlyMode(next);
      showToast(next ? 'เปิดโหมดอ่านอย่างเดียว (Read-Only) แล้ว' : 'ปิดโหมดอ่านอย่างเดียวแล้ว');
    }
  };

  const handleRegeneratePin = async () => {
    const res = await apiFetch('/api/auth/pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ regenerate: true }),
    });
    if (res.ok) {
      const data = (await res.json()) as HostConnectInfo;
      setHostConnect(data);
      showToast('สุ่มรหัส PIN และ QR Token ใหม่แล้ว');
    }
  };

  const handleSetCustomPin = async (pin: string) => {
    const res = await apiFetch('/api/auth/pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error((d as { error?: string }).error || 'ไม่สามารถบันทึกรหัส PIN ได้');
    }
    const data = (await res.json()) as HostConnectInfo;
    setHostConnect(data);
    showToast('บันทึกรหัส PIN ใหม่เรียบร้อยแล้ว');
  };

  const handleLockScreen = async () => {
    await apiFetch('/api/auth/lock', { method: 'POST' });
    setAuthToken('');
    setConnectOpen(false);
    setIsLocked(true);
  };

  const handleUnlockPin = async (pin: string) => {
    const res = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'AeroLAN',
      },
      credentials: 'include',
      body: JSON.stringify({
        pin,
        role: perspective,
        deviceLabel: perspective === 'ios' ? 'iPhone Safari' : 'PC Host',
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error((d as { error?: string }).error || 'รหัส PIN ไม่ถูกต้อง');
    }
    const data = (await res.json()) as { token: string; readOnlyMode: boolean };
    setAuthToken(data.token);
    setReadOnlyMode(data.readOnlyMode);
    setIsLocked(false);
    await Promise.all([fetchDirectory(currentPath, data.token), fetchAuxiliaryData(data.token)]);
  };

  const handleUnlockAsHost = async () => {
    const res = await fetch('/api/auth/host-session', {
      method: 'POST',
      headers: { 'X-Requested-With': 'AeroLAN' },
      credentials: 'include',
    });
    if (res.ok) {
      const data = (await res.json()) as { token: string; readOnlyMode: boolean };
      setAuthToken(data.token);
      setReadOnlyMode(data.readOnlyMode);
      setIsLocked(false);
      await Promise.all([fetchDirectory(currentPath, data.token), fetchAuxiliaryData(data.token)]);
    }
  };

  const handleSendClipboard = async (text: string) => {
    const res = await apiFetch('/api/clipboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        role: perspective,
        label: perspective === 'ios' ? 'iPhone Safari' : 'PC Host',
      }),
    });
    if (res.ok) {
      showToast('ซิงก์ข้อความไปยังทุกอุปกรณ์ในวง LAN แล้ว');
    }
  };

  const breadcrumbs = useMemo(() => {
    if (!currentPath) return [];
    const parts = currentPath.split('/');
    return parts.map((label, idx) => ({
      label,
      path: parts.slice(0, idx + 1).join('/'),
    }));
  }, [currentPath]);

  const selectedEntryForRename =
    selectedPaths.length === 1 ? entries.find((e) => e.path === selectedPaths[0]) : null;

  const cutSet = useMemo(
    () => new Set(fileClipboard?.mode === 'cut' ? fileClipboard.paths : []),
    [fileClipboard]
  );

  return (
    <div
      className="relative flex h-[100dvh] w-full flex-col overflow-hidden"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files') && !readOnlyMode) {
          e.preventDefault();
          setExternalFileDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setExternalFileDragOver(false);
      }}
      onDrop={(e) => {
        if (e.dataTransfer.types.includes('Files') && !readOnlyMode) {
          e.preventDefault();
          setExternalFileDragOver(false);
          void collectDroppedFiles(e.dataTransfer).then((items) => {
            if (items.length > 0) void handleUploadItems(items, 'ไฟล์/โฟลเดอร์');
          });
        } else {
          setExternalFileDragOver(false);
        }
      }}
    >
      {/* LAYER 0: Ambient Spatial Paper Backdrop & Dynamic Pastel Aurora */}
      <div className={`spatial-backdrop aurora-${ambientState}`} aria-hidden="true">
        <div className="aurora-orb aurora-orb-1" />
        <div className="aurora-orb aurora-orb-2" />
      </div>

      {/* Separated Native File & Folder Pickers */}
      <input
        ref={uploadFilesInputRef}
        data-testid="upload-files-input"
        type="file"
        multiple
        className="hidden"
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.files?.length) {
            const items = Array.from(e.target.files).map((file) => ({
              file,
              relativePath: file.name,
            }));
            void handleUploadItems(items, 'ไฟล์');
            e.target.value = '';
          }
        }}
      />
      <input
        ref={uploadFolderInputRef}
        data-testid="upload-folder-input"
        type="file"
        multiple
        className="hidden"
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.files?.length) {
            const items = Array.from(e.target.files).map((file) => ({
              file,
              relativePath:
                (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
            }));
            void handleUploadItems(items, 'โฟลเดอร์');
            e.target.value = '';
          }
        }}
      />
      <input
        ref={stageInputRef}
        data-testid="stage-files-input"
        type="file"
        multiple
        className="hidden"
        aria-hidden="true"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleStageFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* LAYER 1–3 WRAPPER */}
      <div
        className="workspace-shell relative z-10 flex h-full flex-col"
        data-layer-recessed={isAnySheetOpen ? 'true' : 'false'}
      >
        {/* LAYER 2: Floating Frosted Glass Navigation (3-Zone Contract) */}
        <header className="sticky top-0 z-20 px-3 pt-2.5 sm:px-6 sm:pt-4">
          <div className="glass-surface mx-auto flex max-w-[1440px] items-center justify-between gap-4 sm:gap-8 rounded-2xl px-4 py-2.5 shadow-xs">
            {/* Zone 1: Brand Wordmark */}
            <button
              type="button"
              onClick={() => navigateTo('')}
              className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-blue-500 rounded-lg"
            >
              <AeroLanLogoIcon size={28} />
              <span className="text-[15px] font-bold tracking-tight text-slate-900">
                AeroLAN Share
              </span>
            </button>

            {/* Zone 2: Real-time Search */}
            <div className="relative flex-1 max-w-md hidden md:block">
              <SearchIcon
                size={16}
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-slate-400"
              />
              <label htmlFor="desktop-file-search" className="sr-only">
                ค้นหาไฟล์หรือโฟลเดอร์
              </label>
              <input
                id="desktop-file-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อไฟล์หรือโฟลเดอร์ในหน้านี้..."
                className="h-10 w-full rounded-xl border border-slate-900/8 bg-white/80 pl-10 pr-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="ล้างคำค้นหา"
                  className="absolute top-1/2 right-2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <CloseIcon size={14} />
                </button>
              )}
            </div>

            {/* Zone 3: Primary Action (Connect QR & Security) */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConnectOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-3.5 sm:px-4 text-xs font-semibold text-white transition-transform hover:bg-slate-800 active:scale-[0.97] whitespace-nowrap shrink-0"
              >
                <QrIcon size={16} />
                <span>เชื่อมต่อ iOS / QR</span>
              </button>
            </div>
          </div>
        </header>

        {/* LAYER 1: Workspace Canvas */}
        <main className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col overflow-hidden px-3 sm:px-6 pt-3 sm:pt-4">
          {/* Workspace Sub-toolbar: Breadcrumb + Mode/View Morphing Segmented Controls */}
          <div className="flex flex-col gap-2.5 pb-2.5 sm:pb-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <nav aria-label="ตำแหน่งโฟลเดอร์ปัจจุบัน" className="flex items-center gap-1 overflow-x-auto text-sm">
                <button
                  type="button"
                  onClick={() => navigateTo('')}
                  className={`font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    breadcrumbs.length === 0
                      ? 'text-slate-900'
                      : 'text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {networkInfo?.sharedFolderName || 'Shared Vault'}
                </button>
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={crumb.path}>
                    <ChevronRightIcon size={14} className="text-slate-400 shrink-0" />
                    <button
                      type="button"
                      onClick={() => navigateTo(crumb.path)}
                      className={`truncate max-w-[180px] whitespace-nowrap transition-colors ${
                        idx === breadcrumbs.length - 1
                          ? 'font-semibold text-slate-900'
                          : 'font-medium text-slate-500 hover:text-slate-900'
                      }`}
                    >
                      {crumb.label}
                    </button>
                  </React.Fragment>
                ))}
              </nav>

              {/* Quiet Unboxed Metadata */}
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                <span className="font-mono-tabular">{filteredEntries.length} รายการ</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">{formatBytes(totalFolderSize)}</span>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span className="hidden sm:inline font-mono-tabular">{networkInfo?.lanUrl || 'LAN Ready'}</span>
                {perspective === 'host' && (
                  <>
                    <span className="hidden lg:inline" aria-hidden="true">·</span>
                    <span className="hidden lg:inline text-slate-400">
                      คลิกขวาเปิดเมนู · ดับเบิลคลิกเปิดไฟล์ · Ctrl+A เลือกทั้งหมด
                    </span>
                  </>
                )}
                {readOnlyMode && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                      <ShieldIcon size={13} />
                      <span>โหมดอ่านอย่างเดียว</span>
                    </span>
                  </>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
              <MorphingSegmented<DevicePerspective>
                ariaLabel="สลับมุมมองอุปกรณ์ PC หรือ iOS"
                value={perspective}
                onChange={setPerspective}
                compact
                options={[
                  { value: 'host', label: 'PC Host', icon: <DeviceDesktopIcon size={14} /> },
                  { value: 'ios', label: 'iOS Client', icon: <DevicePhoneIcon size={14} /> },
                ]}
              />

              <MorphingSegmented<ViewMode>
                ariaLabel="สลับรูปแบบการแสดงผล"
                value={viewMode}
                onChange={setViewMode}
                compact
                options={[
                  { value: 'grid', label: 'กริด', icon: <GridIcon size={14} /> },
                  { value: 'list', label: 'รายการ', icon: <ListIcon size={14} /> },
                ]}
              />
            </div>
          </div>

          {/* Filter, Sort & Select All Bar (Clean Left-Right Alignment) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-slate-900/6">
            <div className="relative md:hidden">
              <SearchIcon
                size={16}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400"
              />
              <label htmlFor="mobile-file-search" className="sr-only">
                ค้นหาไฟล์หรือโฟลเดอร์
              </label>
              <input
                id="mobile-file-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาไฟล์หรือโฟลเดอร์..."
                className="h-9 w-full rounded-xl border border-slate-900/8 bg-white pl-9 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {/* Left: Category Filter Buttons */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5" role="group" aria-label="กรองตามประเภทไฟล์">
              {(
                [
                  { id: 'all', label: 'ทั้งหมด' },
                  { id: 'folder', label: 'โฟลเดอร์' },
                  { id: 'image', label: 'รูปภาพ' },
                  { id: 'video', label: 'วิดีโอ' },
                  { id: 'audio', label: 'เสียง' },
                  { id: 'document', label: 'เอกสาร' },
                ] as const
              ).map((cat) => {
                const active = categoryFilter === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`h-8 rounded-lg px-2.5 sm:px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-900/6 hover:text-slate-900'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Right: Sort Control + Select All */}
            <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0">
              <div className="inline-flex items-center gap-1 rounded-lg bg-white/80 border border-slate-900/8 px-2 h-8">
                <SortIcon size={14} className="text-slate-400 shrink-0" />
                <label htmlFor="sort-field-select" className="sr-only">
                  เรียงลำดับไฟล์ตาม
                </label>
                <select
                  id="sort-field-select"
                  value={sortField}
                  onChange={(e) => setSortField(e.target.value as SortField)}
                  className="bg-transparent text-xs font-medium text-slate-700 focus:outline-none pr-1 !text-[12px]"
                >
                  <option value="name">เรียงตามชื่อ</option>
                  <option value="mtime">เรียงตามวันที่</option>
                  <option value="size">เรียงตามขนาด</option>
                  <option value="category">เรียงตามประเภท</option>
                </select>
                <button
                  type="button"
                  onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                  aria-label={sortDir === 'asc' ? 'เปลี่ยนเป็นเรียงจากมากไปน้อย' : 'เปลี่ยนเป็นเรียงจากน้อยไปมาก'}
                  className="px-1 text-[11px] font-mono-tabular font-semibold text-slate-500 hover:text-slate-900"
                >
                  {sortDir === 'asc' ? 'A→Z' : 'Z→A'}
                </button>
              </div>

              {filteredEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    if (selectedPaths.length === filteredEntries.length) {
                      setSelectedPaths([]);
                      setSelectionAnchor(null);
                    } else {
                      setSelectedPaths(orderedVisiblePaths);
                      setSelectionAnchor(orderedVisiblePaths[0] ?? null);
                    }
                  }}
                  className="h-8 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-900/6 hover:text-slate-900 whitespace-nowrap shrink-0"
                >
                  {selectedPaths.length === filteredEntries.length && filteredEntries.length > 0
                    ? 'ยกเลิกเลือก'
                    : 'เลือกทั้งหมด'}
                </button>
              )}
            </div>
          </div>

          {/* Virtualized File Canvas (Right-click + Marquee Rubber-band Selection) */}
          <div
            ref={scrollContainerRef}
            onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
            onMouseDown={handleCanvasMouseDown}
            onContextMenu={handleCanvasContextMenu}
            data-testid="file-workspace"
            className="relative flex-1 overflow-y-auto pt-4 pb-28 pr-0.5 select-none"
          >
            {loadingFiles ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
                {Array.from({ length: 8 }).map((_, i) => (
                  <div
                    key={i}
                    className="h-44 rounded-2xl bg-white border border-slate-900/5 p-3 animate-pulse"
                  >
                    <div className="h-28 rounded-xl bg-slate-100" />
                    <div className="mt-3 h-3.5 w-3/4 rounded bg-slate-200" />
                    <div className="mt-1.5 h-2.5 w-1/2 rounded bg-slate-100" />
                  </div>
                ))}
              </div>
            ) : fsError ? (
              <div className="mx-auto my-12 max-w-md rounded-3xl bg-white p-8 text-center border border-slate-900/6 shadow-sm">
                <p className="text-sm font-semibold text-slate-900">ไม่สามารถเข้าถึงโฟลเดอร์นี้ได้</p>
                <p className="mt-1.5 text-xs text-slate-500">{fsError}</p>
                <button
                  type="button"
                  onClick={() => navigateTo('')}
                  className="mt-5 h-10 rounded-xl bg-slate-900 px-5 text-xs font-semibold text-white hover:bg-slate-800"
                >
                  กลับไปหน้าหลัก
                </button>
              </div>
            ) : filteredEntries.length === 0 ? (
              <div className="mx-auto my-14 max-w-md rounded-3xl bg-white/85 p-9 text-center border border-slate-900/6 shadow-xs">
                <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600">
                  <UploadIcon size={26} />
                </div>
                <h2 className="mt-4 text-base font-semibold text-slate-900">
                  {searchQuery || categoryFilter !== 'all'
                    ? 'ไม่พบไฟล์ที่ตรงกับเงื่อนไข'
                    : 'โฟลเดอร์นี้ยังว่างอยู่'}
                </h2>
                <p className="mt-1.5 text-xs text-slate-500 leading-relaxed">
                  {searchQuery || categoryFilter !== 'all'
                    ? 'ลองเปลี่ยนคำค้นหาหรือล้างตัวกรองประเภทไฟล์'
                    : 'ลากไฟล์หรือทั้งโฟลเดอร์มาวางที่นี่ หรือเลือกปุ่มด้านล่างเพื่อส่งไฟล์ผ่าน LAN ความเร็วสูง'}
                </p>
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  {searchQuery || categoryFilter !== 'all' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setCategoryFilter('all');
                      }}
                      className="h-10 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      ล้างตัวกรอง
                    </button>
                  ) : (
                    !readOnlyMode && (
                      <>
                        <button
                          type="button"
                          onClick={() => uploadFilesInputRef.current?.click()}
                          className="inline-flex h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-medium text-white hover:bg-slate-800"
                        >
                          <FileUploadIcon size={15} />
                          <span>เลือกไฟล์</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => uploadFolderInputRef.current?.click()}
                          className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-900/12 bg-white px-4 text-xs font-medium text-slate-800 hover:bg-slate-50"
                        >
                          <FolderUploadIcon size={15} className="text-blue-600" />
                          <span>เลือกโฟลเดอร์</span>
                        </button>
                      </>
                    )
                  )}
                </div>
              </div>
            ) : (
              /* Virtualized Scroll Canvas */
              <div style={{ height: `${virtualWindow.totalHeight}px`, position: 'relative' }}>
                <div
                  style={{
                    transform: `translate3d(0, ${virtualWindow.offsetY}px, 0)`,
                  }}
                  data-view-mode={viewMode}
                >
                  <div
                    style={
                      viewMode === 'grid'
                        ? {
                            display: 'grid',
                            gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))`,
                            gap: '14px',
                          }
                        : { display: 'flex', flexDirection: 'column', gap: '8px' }
                    }
                  >
                    {visibleEntries.map((entry, idx) => (
                      <FileCard
                        key={entry.path}
                        entry={entry}
                        index={idx}
                        viewMode={viewMode}
                        perspective={perspective}
                        selected={selectedPaths.includes(entry.path)}
                        isCut={cutSet.has(entry.path)}
                        authToken={authToken}
                        isDropTarget={dropTargetFolder === entry.path}
                        readOnlyMode={readOnlyMode}
                        onCardClick={handleCardClick}
                        onToggleSelect={handleToggleSelect}
                        onOpen={handleOpenEntry}
                        onContextMenu={handleCardContextMenu}
                        onDragStartItem={handleDragStartItem}
                        onDragOverFolder={handleDragOverFolder}
                        onDragLeaveFolder={(p) => {
                          if (dropTargetFolder === p) setDropTargetFolder(null);
                        }}
                        onDropOnFolder={handleDropOnFolder}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* iOS Staging Shelf Floating Card */}
        <StagingShelfCard
          items={stagedItems}
          perspective={perspective}
          readOnlyMode={readOnlyMode}
          currentPath={currentPath}
          onPullToPc={handlePullStagedToPc}
          onDismiss={handleDismissStaged}
          onStageMore={() => stageInputRef.current?.click()}
        />

        {/* LAYER 3: Dynamic Floating Action Dock */}
        <FloatingDock
          selectedCount={selectedPaths.length}
          perspective={perspective}
          readOnlyMode={readOnlyMode}
          trashCount={trashItems.length}
          stagedCount={stagedItems.length}
          fileClipboardCount={fileClipboard?.paths.length ?? 0}
          fileClipboardMode={fileClipboard?.mode ?? null}
          telemetry={telemetry}
          onUploadFilesClick={() => uploadFilesInputRef.current?.click()}
          onUploadFolderClick={() => uploadFolderInputRef.current?.click()}
          onStageClick={() => stageInputRef.current?.click()}
          onNewFolderClick={() => setNameModalMode('mkdir')}
          onClipboardClick={() => setClipboardOpen(true)}
          onTrashClick={() => setTrashOpen(true)}
          onCutSelected={() => handleStageFileClipboard('cut')}
          onCopySelected={() => handleStageFileClipboard('copy')}
          onPasteHere={() => void handlePasteClipboard()}
          onMoveSelected={() => setDestModalAction('move')}
          onRenameSelected={() => setNameModalMode('rename')}
          onDownloadSelected={() => void handleDownloadSelected()}
          onDeleteSelected={() => void handleSoftDelete()}
          onClearSelection={() => {
            setSelectedPaths([]);
            setSelectionAnchor(null);
          }}
        />
      </div>

      {/* Marquee Rubber-band Selection Overlay */}
      {marquee &&
        (Math.abs(marquee.currentX - marquee.startX) > 6 ||
          Math.abs(marquee.currentY - marquee.startY) > 6) && (
          <div
            aria-hidden="true"
            style={{
              left: `${Math.min(marquee.startX, marquee.currentX)}px`,
              top: `${Math.min(marquee.startY, marquee.currentY)}px`,
              width: `${Math.abs(marquee.currentX - marquee.startX)}px`,
              height: `${Math.abs(marquee.currentY - marquee.startY)}px`,
            }}
            className="pointer-events-none fixed z-40 rounded-lg border border-blue-500/60 bg-blue-500/12"
          />
        )}

      {/* Custom Right-Click Context Menu */}
      <ContextMenu
        open={contextMenu.open}
        x={contextMenu.x}
        y={contextMenu.y}
        items={contextMenuItems}
        onClose={() => setContextMenu((m) => ({ ...m, open: false }))}
      />

      {/* External OS File/Folder Drag Overlay */}
      {externalFileDragOver && (
        <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-blue-600/10 backdrop-blur-sm p-6">
          <div className="rounded-3xl bg-white/95 px-10 py-8 text-center border-2 border-dashed border-blue-500 shadow-2xl">
            <UploadIcon size={36} className="mx-auto text-blue-600" />
            <p className="mt-3 text-base font-semibold text-slate-900">
              ปล่อยไฟล์หรือโฟลเดอร์เพื่ออัปโหลดเข้าสู่ /{currentPath || 'หน้าหลัก'}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              รองรับการลากวางทั้งไฟล์เดี่ยวและโฟลเดอร์พร้อมโครงสร้างย่อย
            </p>
          </div>
        </div>
      )}

      {/* Offline Connectivity Indicator (PWA Compliance) */}
      {!isOnline && (
        <div
          role="alert"
          className="fixed bottom-24 left-4 z-50 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-medium text-white shadow-lg"
        >
          ออฟไลน์ชั่วคราว — กรุณาตรวจสอบการเชื่อมต่อ Wi-Fi วง LAN
        </div>
      )}

      {/* Soft-Trash Undo / Action Toast */}
      {toast && (
        <UndoToast
          key={toast.id}
          message={toast.message}
          trashIds={toast.trashIds}
          onUndo={handleRestoreTrash}
          onDismiss={() => setToast(null)}
        />
      )}

      {/* LAYER 4: Stacked Sheets & Spatial Lightbox */}
      <SpatialLightbox
        entry={lightboxEntry}
        originRect={lightboxOrigin}
        authToken={authToken}
        onClose={() => setLightboxEntry(null)}
      />

      <ConnectSecuritySheet
        open={connectOpen}
        networkInfo={networkInfo}
        hostConnect={hostConnect}
        devices={devices}
        readOnlyMode={readOnlyMode}
        onClose={() => setConnectOpen(false)}
        onToggleReadOnly={handleToggleReadOnly}
        onRegeneratePin={handleRegeneratePin}
        onSetCustomPin={handleSetCustomPin}
        onLockScreen={handleLockScreen}
      />

      <ClipboardSheet
        open={clipboardOpen}
        items={clipboardItems}
        onClose={() => setClipboardOpen(false)}
        onSendText={handleSendClipboard}
      />

      <TrashSheet
        open={trashOpen}
        items={trashItems}
        readOnlyMode={readOnlyMode}
        onClose={() => setTrashOpen(false)}
        onRestore={(id) => handleRestoreTrash([id])}
        onEmptyTrash={handleEmptyTrash}
      />

      <NamePromptModal
        mode={nameModalMode}
        initialValue={nameModalMode === 'rename' ? selectedEntryForRename?.name || '' : ''}
        onClose={() => setNameModalMode(null)}
        onConfirm={handleCreateOrRename}
      />

      <DestinationPickerModal
        action={destModalAction}
        selectedCount={selectedPaths.length}
        currentPath={currentPath}
        folders={currentFolders}
        onClose={() => setDestModalAction(null)}
        onConfirm={handleCopyOrMove}
      />

      <PinLockGate
        open={isLocked}
        pinLength={networkInfo?.pinStatus.pinLength || 4}
        onUnlock={handleUnlockPin}
        onCancelAsHost={handleUnlockAsHost}
      />
    </div>
  );
}
