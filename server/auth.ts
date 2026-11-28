import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

export interface SessionInfo {
  token: string;
  role: 'host' | 'ios';
  createdAt: number;
  deviceLabel: string;
}

const SESSION_COOKIE_NAME = 'aerolan_session';

export class AuthManager {
  private pinSalt: Buffer;
  private pinHash: Buffer;
  private ephemeralPinDisplay: string;
  private isEnvPin: boolean;
  private qrToken: string;
  private sessions = new Map<string, SessionInfo>();
  public readOnlyMode = false;

  constructor() {
    const envPin = process.env.LAN_SHARE_PIN?.trim();
    if (envPin && /^\d{4,6}$/.test(envPin)) {
      this.isEnvPin = true;
      this.ephemeralPinDisplay = envPin;
    } else {
      this.isEnvPin = false;
      // Generate a cryptographically random 4-digit ephemeral LAN PIN
      const num = crypto.randomInt(1000, 10000);
      this.ephemeralPinDisplay = String(num);
    }
    this.pinSalt = crypto.randomBytes(16);
    this.pinHash = crypto.scryptSync(this.ephemeralPinDisplay, this.pinSalt, 32);
    this.qrToken = crypto.randomBytes(24).toString('base64url');
  }

  public getPinStatus(): { isEnvManaged: boolean; pinLength: number } {
    return {
      isEnvManaged: this.isEnvPin,
      pinLength: this.ephemeralPinDisplay.length,
    };
  }

  /**
   * Only exposed to authenticated PC Host sessions so the operator can read
   * the ephemeral PIN to enter on their iPhone or regenerate it.
   */
  public getHostConnectInfo(): {
    pin: string;
    qrToken: string;
    isEnvManaged: boolean;
    readOnlyMode: boolean;
  } {
    return {
      pin: this.ephemeralPinDisplay,
      qrToken: this.qrToken,
      isEnvManaged: this.isEnvPin,
      readOnlyMode: this.readOnlyMode,
    };
  }

  public updatePin(newPin: string): boolean {
    if (this.isEnvPin) return false;
    if (!/^\d{4,6}$/.test(newPin)) return false;
    this.ephemeralPinDisplay = newPin;
    this.pinSalt = crypto.randomBytes(16);
    this.pinHash = crypto.scryptSync(newPin, this.pinSalt, 32);
    this.qrToken = crypto.randomBytes(24).toString('base64url');
    return true;
  }

  public regeneratePin(): string {
    if (this.isEnvPin) return this.ephemeralPinDisplay;
    const nextPin = String(crypto.randomInt(1000, 10000));
    this.updatePin(nextPin);
    return nextPin;
  }

  public verifyPin(candidate: string): boolean {
    if (!candidate || typeof candidate !== 'string') return false;
    const candidateHash = crypto.scryptSync(candidate.trim(), this.pinSalt, 32);
    if (candidateHash.length !== this.pinHash.length) return false;
    return crypto.timingSafeEqual(candidateHash, this.pinHash);
  }

  public verifyQrToken(candidate: string): boolean {
    if (!candidate || typeof candidate !== 'string') return false;
    const a = Buffer.from(candidate);
    const b = Buffer.from(this.qrToken);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  public createSession(role: 'host' | 'ios', deviceLabel: string): SessionInfo {
    const token = crypto.randomBytes(32).toString('base64url');
    const session: SessionInfo = {
      token,
      role,
      createdAt: Date.now(),
      deviceLabel,
    };
    this.sessions.set(token, session);
    return session;
  }

  public revokeSession(token: string | undefined): void {
    if (token) this.sessions.delete(token);
  }

  public getSessionFromRequest(req: Request): SessionInfo | null {
    // 1. Authorization: Bearer <token>
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const token = authHeader.slice(7).trim();
      const s = this.sessions.get(token);
      if (s) return s;
    }

    // 2. HttpOnly Cookie
    const cookieHeader = req.headers.cookie;
    if (cookieHeader) {
      const cookies = cookieHeader.split(';').map((c) => c.trim());
      for (const pair of cookies) {
        const eqIdx = pair.indexOf('=');
        if (eqIdx === -1) continue;
        const key = pair.slice(0, eqIdx).trim();
        const val = decodeURIComponent(pair.slice(eqIdx + 1).trim());
        if (key === SESSION_COOKIE_NAME) {
          const s = this.sessions.get(val);
          if (s) return s;
        }
      }
    }

    // 3. Query token strictly for media <img src> / <video src> / direct download links
    if (req.method === 'GET' && typeof req.query.token === 'string') {
      const s = this.sessions.get(req.query.token);
      if (s) return s;
    }

    return null;
  }

  public setSessionCookie(res: Response, token: string): void {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=86400`
    );
  }

  public clearSessionCookie(res: Response): void {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=None; Partitioned; Max-Age=0`
    );
  }

  /**
   * Verifies Origin matches Host/X-Forwarded-Host or custom header X-Requested-With on mutations.
   */
  public csrfGuard = (req: Request, res: Response, next: NextFunction): void => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      next();
      return;
    }
    const xrw = req.headers['x-requested-with'];
    if (xrw === 'AeroLAN') {
      next();
      return;
    }
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] as string) || req.headers.host;
    if (origin && host) {
      try {
        const originHost = new URL(origin).host;
        if (originHost === host) {
          next();
          return;
        }
      } catch {
        // invalid origin
      }
    }
    // Allow non-cookie Bearer requests directly
    if (req.headers.authorization?.startsWith('Bearer ')) {
      next();
      return;
    }
    res.status(403).json({ error: 'ไม่อนุญาตให้ส่งคำขอข้ามแหล่งที่มา (CSRF Check Failed)' });
  };

  public requireAuth = (req: Request, res: Response, next: NextFunction): void => {
    const session = this.getSessionFromRequest(req);
    if (!session) {
      res.status(401).json({ error: 'กรุณายืนยันรหัส PIN ก่อนเข้าถึงไฟล์', code: 'AUTH_REQUIRED' });
      return;
    }
    (req as Request & { session?: SessionInfo }).session = session;
    next();
  };

  public requireWritable = (req: Request, res: Response, next: NextFunction): void => {
    if (this.readOnlyMode) {
      res.status(403).json({
        error: 'โหมดอ่านอย่างเดียว (Read-Only Mode) เปิดใช้งานอยู่บน PC — ไม่สามารถแก้ไขหรือลบไฟล์ได้',
        code: 'READ_ONLY',
      });
      return;
    }
    next();
  };
}
