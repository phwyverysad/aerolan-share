import crypto from 'crypto';
import type { Server as HttpServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';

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

export interface TelemetryPayload {
  active: boolean;
  direction: 'upload' | 'download' | 'idle';
  speedMBps: number;
  progress: number; // 0..100
  etaSeconds: number;
  streams: number;
  fileName: string;
}

export interface ClientPresence {
  id: string;
  role: 'host' | 'ios';
  label: string;
  connectedAt: number;
}

export class WsHub {
  private wss: WebSocketServer;
  private clients = new Map<WebSocket, ClientPresence>();
  private clipboard: ClipboardItem[] = [
    {
      id: 'welcome-clip',
      text: 'พร้อมซิงก์ข้อความและลิงก์ข้ามเครื่อง PC ↔ iOS แบบเรียลไทม์ผ่าน WebSocket',
      senderRole: 'host',
      senderLabel: 'PC Host',
      createdAt: Date.now() - 60000,
    },
  ];
  private stagedItems: StagedItem[] = [];
  private readOnlyGetter: () => boolean;

  constructor(httpServer: HttpServer, readOnlyGetter: () => boolean) {
    this.readOnlyGetter = readOnlyGetter;
    this.wss = new WebSocketServer({ server: httpServer, path: '/ws' });

    this.wss.on('connection', (ws) => {
      const id = crypto.randomBytes(6).toString('hex');
      const presence: ClientPresence = {
        id,
        role: 'host',
        label: 'PC Host',
        connectedAt: Date.now(),
      };
      this.clients.set(ws, presence);

      // Initial state sync
      this.sendTo(ws, {
        type: 'init',
        payload: {
          clientId: id,
          clipboard: this.clipboard,
          stagedItems: this.stagedItems,
          readOnlyMode: this.readOnlyGetter(),
          devices: this.getPresenceList(),
        },
      });

      this.broadcastPresence();

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw));
          this.handleClientMessage(ws, msg);
        } catch {
          // Ignore malformed JSON frames
        }
      });

      ws.on('close', () => {
        this.clients.delete(ws);
        this.broadcastPresence();
      });

      ws.on('error', () => {
        this.clients.delete(ws);
      });
    });
  }

  private handleClientMessage(ws: WebSocket, msg: { type?: string; payload?: Record<string, unknown> }) {
    const client = this.clients.get(ws);
    if (!client || !msg?.type) return;

    if (msg.type === 'presence:identify' && msg.payload) {
      const role = msg.payload.role === 'ios' ? 'ios' : 'host';
      const label =
        typeof msg.payload.label === 'string' && msg.payload.label.trim()
          ? msg.payload.label.trim().slice(0, 40)
          : role === 'ios'
            ? 'iPhone Safari'
            : 'PC Host';
      client.role = role;
      client.label = label;
      this.broadcastPresence();
    } else if (msg.type === 'clipboard:add' && msg.payload && typeof msg.payload.text === 'string') {
      const text = msg.payload.text.trim();
      if (!text) return;
      this.addClipboardItem(text, client.role, client.label);
    } else if (msg.type === 'telemetry:report' && msg.payload) {
      this.broadcast({ type: 'telemetry:update', payload: msg.payload });
    }
  }

  public getPresenceList(): ClientPresence[] {
    return Array.from(this.clients.values());
  }

  public getClipboard(): ClipboardItem[] {
    return this.clipboard;
  }

  public addClipboardItem(text: string, senderRole: 'host' | 'ios', senderLabel: string): ClipboardItem {
    const item: ClipboardItem = {
      id: crypto.randomBytes(6).toString('hex'),
      text: text.slice(0, 4000),
      senderRole,
      senderLabel,
      createdAt: Date.now(),
    };
    this.clipboard = [item, ...this.clipboard.filter((c) => c.id !== item.id)].slice(0, 25);
    this.broadcast({ type: 'clipboard:sync', payload: { items: this.clipboard, latest: item } });
    return item;
  }

  public getStagedItems(): StagedItem[] {
    return this.stagedItems;
  }

  public addStagedItem(item: StagedItem): void {
    if (this.stagedItems.some((s) => s.id === item.id)) return;
    this.stagedItems = [item, ...this.stagedItems];
    this.broadcast({ type: 'staging:update', payload: { items: this.stagedItems } });
  }

  public removeStagedItem(id: string): StagedItem | undefined {
    const found = this.stagedItems.find((s) => s.id === id);
    if (!found) return undefined;
    this.stagedItems = this.stagedItems.filter((s) => s.id !== id);
    this.broadcast({ type: 'staging:update', payload: { items: this.stagedItems } });
    return found;
  }

  public broadcastFsChange(affectedPath: string): void {
    this.broadcast({
      type: 'fs:changed',
      payload: { path: affectedPath, timestamp: Date.now() },
    });
  }

  public broadcastSettings(readOnlyMode: boolean): void {
    this.broadcast({
      type: 'settings:update',
      payload: { readOnlyMode },
    });
  }

  public broadcastTelemetry(telemetry: TelemetryPayload): void {
    this.broadcast({
      type: 'telemetry:update',
      payload: telemetry,
    });
  }

  private broadcastPresence(): void {
    this.broadcast({
      type: 'presence:update',
      payload: { devices: this.getPresenceList() },
    });
  }

  private sendTo(ws: WebSocket, data: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(data));
    }
  }

  public broadcast(data: unknown): void {
    const encoded = JSON.stringify(data);
    for (const ws of this.clients.keys()) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encoded);
      }
    }
  }
}
