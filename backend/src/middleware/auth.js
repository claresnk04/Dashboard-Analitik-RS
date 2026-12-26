const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const VALID_ROLES = ['manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'];
const AUTH_COOKIE_NAME = 'rs_auth_token';
const CSRF_COOKIE_NAME = 'rs_csrf_token';
const DEFAULT_IDLE_TIMEOUT_SECONDS = 15 * 60;

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error('JWT_SECRET belum dikonfigurasi dengan benar (minimal 16 karakter).');
  }
  return secret;
}

function parseCookies(cookieHeader = '') {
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
  const sameSite = String(process.env.AUTH_COOKIE_SAMESITE || 'Lax').toLowerCase();
  const safeSameSite = ['strict', 'lax', 'none'].includes(sameSite) ? sameSite : 'lax';
  const secure = process.env.AUTH_COOKIE_SECURE === 'true'
    || process.env.NODE_ENV === 'production'
    || safeSameSite === 'none';
  return { sameSite: safeSameSite, secure };
}

function serializeCookie(name, value, { httpOnly = false, maxAge } = {}) {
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

function setAuthCookies(res, token) {
  const csrfToken = crypto.randomBytes(32).toString('hex');
  res.setHeader('Set-Cookie', [
    serializeCookie(AUTH_COOKIE_NAME, token, { httpOnly: true }),
    serializeCookie(CSRF_COOKIE_NAME, csrfToken),
  ]);
  return csrfToken;
}

function clearAuthCookies(res) {
  res.setHeader('Set-Cookie', [
    serializeCookie(AUTH_COOKIE_NAME, '', { httpOnly: true, maxAge: 0 }),
    serializeCookie(CSRF_COOKIE_NAME, '', { maxAge: 0 }),
  ]);
}

function setAuthTokenCookie(res, token) {
  res.setHeader('Set-Cookie', serializeCookie(AUTH_COOKIE_NAME, token, { httpOnly: true }));
}

function getTokenFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  return cookies[AUTH_COOKIE_NAME] || null;
}

function getCsrfTokenFromRequest(req) {
  const cookies = parseCookies(req.headers.cookie || '');
  return cookies[CSRF_COOKIE_NAME] || null;
}

function authenticateToken(req, res, next) {
  const token = getTokenFromRequest(req);

  if (!token) {
    return res.status(401).json({
      code: 'TOKEN_MISSING',
      message: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.',
    });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
    const idleTimeoutSeconds = Number(process.env.IDLE_TIMEOUT_MINUTES || 15) * 60;
    const lastActivity = Number(payload.idle_at || payload.iat || 0);
    const effectiveTimeout = Number.isFinite(idleTimeoutSeconds) && idleTimeoutSeconds > 0
      ? idleTimeoutSeconds
      : DEFAULT_IDLE_TIMEOUT_SECONDS;
    const now = Math.floor(Date.now() / 1000);
    if (!lastActivity || now - lastActivity > effectiveTimeout) {
      return res.status(401).json({
        code: 'IDLE_TIMEOUT',
        message: 'Sesi Anda berakhir karena tidak ada aktivitas selama 15 menit.',
      });
    }

    const refreshedPayload = { ...payload, idle_at: now };
    delete refreshedPayload.iat;
    setAuthTokenCookie(
      res,
      jwt.sign(refreshedPayload, getJwtSecret(), { noTimestamp: true })
    );
    req.user = {
      id_user: payload.id_user,
      nama: payload.nama,
      role: payload.role,
    };
    return next();
  } catch (err) {
    const isExpired = err.name === 'TokenExpiredError';
    return res.status(401).json({
      code: isExpired ? 'TOKEN_EXPIRED' : 'TOKEN_INVALID',
      message: isExpired
        ? 'Sesi Anda telah berakhir, silakan masuk kembali.'
        : 'Token tidak valid, silakan masuk kembali.',
    });
  }
}

function authorizeRoles(...allowedRoles) {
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

function requireCsrfToken(req, res, next) {
  const method = (req.method || 'GET').toUpperCase();
  if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return next();

  const cookies = parseCookies(req.headers.cookie || '');
  if (!cookies[AUTH_COOKIE_NAME]) return next();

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
  getJwtSecret,
  getTokenFromRequest,
  authenticateToken,
  authorizeRoles,
  requireCsrfToken,
  setAuthTokenCookie,
  setAuthCookies,
};
