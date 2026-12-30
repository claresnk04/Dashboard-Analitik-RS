import type { NextFunction, Request, Response } from 'express';

const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../config/db');
const { getCookieConfig, getValidatedJwtSecret } = require('../config/env');

const VALID_ROLES = ['manajemen', 'farmasi', 'pelayanan_igd', 'kasir', 'admin_it', 'dokter'];
const AUTH_COOKIE_NAME = 'rs_auth_token';
const CSRF_COOKIE_NAME = 'rs_csrf_token';
const DEFAULT_IDLE_TIMEOUT_SECONDS = 15 * 60;

type AuthenticatedUser = {
  id_user: number;
  nama: string;
  role: string;
  session_id: string;
};

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

function getIdleTimeoutSeconds(): number {
  const configuredMinutes = Number(process.env.IDLE_TIMEOUT_MINUTES || 15);
  const configuredSeconds = configuredMinutes * 60;
  return Number.isFinite(configuredSeconds) && configuredSeconds > 0
    ? configuredSeconds
    : DEFAULT_IDLE_TIMEOUT_SECONDS;
}

function getJwtSecret(): string {
  return getValidatedJwtSecret(process.env);
}

function parseCookies(cookieHeader = ''): Record<string, string> {
  return cookieHeader.split(';').reduce((cookies, part) => {
    const separatorIndex = part.indexOf('=');
    if (separatorIndex < 0) return cookies;
    const name = part.slice(0, separatorIndex).trim();
    const value = part.slice(separatorIndex + 1).trim();
    if (name) {
      try {
        cookies[name] = decodeURIComponent(value);
      } catch {
        cookies[name] = value;
      }
    }
    return cookies;
  }, {});
}

function getCookieOptions() {
  return getCookieConfig(process.env);
}

function serializeCookie(
  name: string,
  value: string,
  { httpOnly = false, maxAge }: { httpOnly?: boolean; maxAge?: number } = {}
) {
  const options = getCookieOptions();
  const attributes = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    `SameSite=${options.sameSite}`,
  ];
  if (httpOnly) attributes.push('HttpOnly');
  if (options.secure) attributes.push('Secure');
  if (maxAge !== undefined) {
    attributes.push(`Max-Age=${Math.max(0, Math.floor(maxAge))}`);
  }
  return attributes.join('; ');
}

function setAuthCookies(res: Response, token: string): string {
  const csrfToken = crypto.randomBytes(32).toString('hex');
  res.setHeader('Set-Cookie', [
    serializeCookie(AUTH_COOKIE_NAME, token, { httpOnly: true }),
    serializeCookie(CSRF_COOKIE_NAME, csrfToken),
  ]);
  return csrfToken;
}

function clearAuthCookies(res: Response): void {
  res.setHeader('Set-Cookie', [
    serializeCookie(AUTH_COOKIE_NAME, '', { httpOnly: true, maxAge: 0 }),
    serializeCookie(CSRF_COOKIE_NAME, '', { maxAge: 0 }),
  ]);
}

function getTokenFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie || '');
  return cookies[AUTH_COOKIE_NAME] || null;
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function getSessionIdFromToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, getJwtSecret());
    return typeof payload?.session_id === 'string' ? payload.session_id : null;
  } catch {
    return null;
  }
}

function getCsrfTokenFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie || '');
  return cookies[CSRF_COOKIE_NAME] || null;
}

async function authenticateToken(req: Request, res: Response, next: NextFunction) {
  const token = getTokenFromRequest(req);

  if (!token) {
    return res.status(401).json({
      code: 'TOKEN_MISSING',
      message: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.',
    });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    const sessionId = typeof payload.session_id === 'string' ? payload.session_id : '';
    if (!sessionId) {
      return res.status(401).json({
        code: 'SESSION_INVALID',
        message: 'Sesi tidak valid. Silakan masuk kembali.',
      });
    }

    const [sessionRows] = await db.query(
      `SELECT session_id, user_id AS id_user, token_hash, revoked_at, expires_at,
              EXTRACT(EPOCH FROM (CURRENT_TIMESTAMP - last_activity)) AS idle_seconds
       FROM user_sessions
       WHERE session_id = ?`,
      [sessionId]
    );
    const session = sessionRows[0];
    if (!session) {
      return res.status(401).json({
        code: 'SESSION_NOT_FOUND',
        message: 'Sesi tidak ditemukan. Silakan masuk kembali.',
      });
    }
    if (session.revoked_at) {
      return res.status(401).json({
        code: 'SESSION_REVOKED',
        message: 'Sesi ini sudah dicabut. Silakan masuk kembali.',
      });
    }
    if (new Date(session.expires_at).getTime() <= Date.now()) {
      return res.status(401).json({
        code: 'SESSION_EXPIRED',
        message: 'Sesi Anda telah berakhir, silakan masuk kembali.',
      });
    }

    const expectedHash = Buffer.from(String(session.token_hash || '').trim(), 'hex');
    const actualHash = Buffer.from(hashToken(token), 'hex');
    if (
      expectedHash.length !== actualHash.length
      || expectedHash.length === 0
      || !crypto.timingSafeEqual(expectedHash, actualHash)
    ) {
      return res.status(401).json({
        code: 'SESSION_INVALID',
        message: 'Sesi tidak valid. Silakan masuk kembali.',
      });
    }

    const effectiveTimeout = getIdleTimeoutSeconds();
    if (Number(session.idle_seconds) > effectiveTimeout) {
      await db.execute(
        'UPDATE user_sessions SET revoked_at = CURRENT_TIMESTAMP WHERE session_id = ? AND revoked_at IS NULL',
        [sessionId]
      );
      return res.status(401).json({
        code: 'IDLE_TIMEOUT',
        message: `Sesi Anda berakhir karena tidak ada aktivitas selama ${
          Math.ceil(effectiveTimeout / 60)
        } menit.`,
      });
    }

    await db.execute(
      `UPDATE user_sessions
       SET last_activity = CURRENT_TIMESTAMP
       WHERE session_id = ? AND revoked_at IS NULL`,
      [sessionId]
    );
    req.user = {
      id_user: session.id_user,
      nama: payload.nama,
      role: payload.role,
      session_id: sessionId,
    };
    return next();
  } catch (err) {
    const isJwtError = ['TokenExpiredError', 'JsonWebTokenError', 'NotBeforeError'].includes(err.name);
    if (!isJwtError) {
      return res.status(500).json({
        code: 'SESSION_UNAVAILABLE',
        message: 'Sesi tidak dapat diverifikasi saat ini.',
      });
    }
    const isExpired = err.name === 'TokenExpiredError';
    return res.status(401).json({
      code: isExpired ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID',
      message: isExpired
        ? 'Sesi Anda telah berakhir, silakan masuk kembali.'
        : 'Token tidak valid, silakan masuk kembali.',
    });
  }
}

async function revokeSession(req: Request): Promise<boolean> {
  const token = getTokenFromRequest(req);
  if (!token) return false;

  const sessionId = getSessionIdFromToken(token);
  if (!sessionId) return false;

  const result = await db.execute(
    `UPDATE user_sessions
     SET revoked_at = CURRENT_TIMESTAMP
     WHERE session_id = ? AND revoked_at IS NULL`,
    [sessionId]
  );
  return result[1]?.affectedRows > 0;
}

function authorizeRoles(...allowedRoles: string[]) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        code: 'FORBIDDEN',
        message: 'Anda tidak memiliki hak akses untuk fitur ini.',
      });
    }
    return next();
  };
}

function requireCsrfToken(req: Request, res: Response, next: NextFunction) {
  const method = (req.method || 'GET').toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return next();

  const cookies = parseCookies(req.headers.cookie || '');
  const requestToken = req.headers['x-csrf-token'];
  const expectedToken = cookies[CSRF_COOKIE_NAME] || '';
  const requestBuffer = Buffer.from(typeof requestToken === 'string' ? requestToken : '');
  const expectedBuffer = Buffer.from(expectedToken);
  const csrfMatches = requestBuffer.length === expectedBuffer.length
    && requestBuffer.length > 0
    && crypto.timingSafeEqual(requestBuffer, expectedBuffer);
  if (!csrfMatches) {
    return res.status(403).json({
      code: 'CSRF_INVALID',
      message: 'Permintaan tidak dapat diverifikasi. Silakan muat ulang halaman.',
    });
  }
  return next();
}

module.exports = {
  VALID_ROLES,
  AUTH_COOKIE_NAME,
  CSRF_COOKIE_NAME,
  clearAuthCookies,
  getCsrfTokenFromRequest,
  getSessionIdFromToken,
  getJwtSecret,
  getIdleTimeoutSeconds,
  hashToken,
  getTokenFromRequest,
  authenticateToken,
  authorizeRoles,
  requireCsrfToken,
  revokeSession,
  setAuthCookies,
};

export {};
