export type FileCategory = 'folder' | 'image' | 'video' | 'audio' | 'document' | 'archive' | 'other';

export interface FileEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  mtime: number;
  ext: string;
  category: FileCategory;
  mime: string;
  itemCount?: number;
}

export interface TrashRecord {
  id: string;
  originalName: string;
  originalPath: string;
  isDir: boolean;
  size: number;
  deletedAt: number;
  trashEntryName: string;
}

export interface ClipboardItem {
  id: string;
  text: string;
  senderRole: 'host' | 'ios';
  senderLabel: string;
  createdAt: number;
}

export interface StagedItem {
  id: string;
  name: string;
  size: number;
  mime: string;
  category: string;
  stagedFileName: string;
  senderLabel: string;
  stagedAt: number;
}

export interface ClientPresence {
  id: string;
  role: 'host' | 'ios';
  label: string;
  connectedAt: number;
}

export interface NetworkInfo {
  hostname: string;
  port: number;
  lanIps: Array<{ name: string; address: string }>;
  lanUrl: string;
  mdnsUrl: string;
  originUrl: string;
  sharedFolderName: string;
  readOnlyMode: boolean;
  pinStatus: { isEnvManaged: boolean; pinLength: number };
}

export interface HostConnectInfo {
  pin: string;
  qrToken: string;
  isEnvManaged: boolean;
  readOnlyMode: boolean;
}

export interface TransferTask {
  id: string;
  fileName: string;
  direction: 'upload' | 'download' | 'stage';
  totalBytes: number;
  loadedBytes: number;
  speedMBps: number;
  etaSeconds: number;
  streams: number;
  status: 'queued' | 'active' | 'done' | 'error';
  error?: string;
}

export type AmbientSystemState = 'idle' | 'transferring' | 'success';
export type ViewMode = 'grid' | 'list';
export type DevicePerspective = 'host' | 'ios';
