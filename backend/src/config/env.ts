const net = require('node:net');
const proxyaddr = require('proxy-addr');

const DEFAULT_CORS_ORIGINS = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];
const JWT_SECRET_MIN_LENGTH = 32;
const JWT_SECRET_PLACEHOLDERS = new Set([
  'secret',
  'changeme',
  'change-me',
  'change_me',
  'your_jwt_secret',
  'your-jwt-secret',
  'dev-secret',
  'dev_secret',
  'ganti_dengan_secret_panjang_dan_acak',
]);

function isPlaceholderJwtSecret(secret) {
  const normalized = String(secret || '').trim().toLowerCase();
  return JWT_SECRET_PLACEHOLDERS.has(normalized)
    || normalized.includes('your_jwt_secret')
    || normalized.includes('your-jwt-secret')
    || normalized.includes('dev-secret')
    || normalized.includes('dev_secret')
    || normalized.includes('ganti_dengan');
}

function validateJwtSecret(secret, isProduction) {
  const value = String(secret || '').trim();
  if (!value) {
    return { valid: false, message: 'JWT_SECRET wajib dikonfigurasi.' };
  }
  if (value.length < JWT_SECRET_MIN_LENGTH) {
    return {
      valid: false,
      message: `JWT_SECRET minimal ${JWT_SECRET_MIN_LENGTH} karakter.`,
    };
  }
  if (isProduction && isPlaceholderJwtSecret(value)) {
    return { valid: false, message: 'JWT_SECRET production tidak boleh menggunakan placeholder/default.' };
  }
  return { valid: true, value };
}

function getValidatedJwtSecret(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';
  const validation = validateJwtSecret(env.JWT_SECRET, isProduction);
  if (!validation.valid) {
    throw new Error(validation.message);
  }
  return validation.value;
}

function getCookieConfig(env = process.env) {
  const rawSameSite = String(env.AUTH_COOKIE_SAMESITE || 'lax').trim().toLowerCase();
  if (!['lax', 'strict', 'none'].includes(rawSameSite)) {
    throw new Error('AUTH_COOKIE_SAMESITE harus berupa lax, strict, atau none.');
  }

  const rawSecure = env.AUTH_COOKIE_SECURE;
  if (rawSecure !== undefined && !['true', 'false'].includes(String(rawSecure))) {
    throw new Error('AUTH_COOKIE_SECURE harus berupa true atau false.');
  }
  const secure = rawSecure === 'true';

  if (env.NODE_ENV === 'production' && rawSecure !== 'true') {
    throw new Error('AUTH_COOKIE_SECURE wajib true saat production.');
  }
  if (rawSameSite === 'none' && !secure) {
    throw new Error('AUTH_COOKIE_SAMESITE=none wajib menggunakan AUTH_COOKIE_SECURE=true.');
  }

  return {
    sameSite: rawSameSite,
    secure,
  };
}

function normalizeOrigin(value) {
  const rawOrigin = String(value || '').trim();
  let parsed;
  try {
    parsed = new URL(rawOrigin);
  } catch {
    throw new Error(`CORS_ORIGIN tidak valid: ${rawOrigin || '(kosong)'}.`);
  }

  if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== rawOrigin.replace(/\/$/, '')) {
    throw new Error(`CORS_ORIGIN harus berupa origin HTTP/HTTPS tanpa path: ${rawOrigin}.`);
  }
  return parsed.origin;
}

function parseCorsOrigins(env = process.env) {
  const rawCorsOrigin = String(env.CORS_ORIGIN || '').trim();
  const isProduction = env.NODE_ENV === 'production';
  if (isProduction && !rawCorsOrigin) {
    throw new Error('CORS_ORIGIN wajib diisi eksplisit saat production.');
  }

  const values = (rawCorsOrigin ? rawCorsOrigin.split(',') : DEFAULT_CORS_ORIGINS)
    .map((origin) => origin.trim())
    .filter(Boolean);
  if (values.length === 0) {
    throw new Error('CORS_ORIGIN tidak boleh kosong.');
  }
  if (values.some((origin) => origin === '*')) {
    throw new Error('CORS_ORIGIN tidak boleh menggunakan wildcard (*).');
  }

  const origins = values.map(normalizeOrigin);
  if (
    isProduction
    && origins.some((origin) => {
      const hostname = new URL(origin).hostname.toLowerCase();
      return hostname.includes('localhost')
        || hostname.includes('127.0.0.1')
        || hostname === '::1';
    })
  ) {
    throw new Error('CORS_ORIGIN production tidak boleh mengandung localhost atau 127.0.0.1.');
  }

  return origins;
}

function isIpOrSubnet(value) {
  const [address, prefix] = value.split('/');
  const version = net.isIP(address);
  if (!version) return false;
  if (prefix === undefined) return true;
  if (!/^\d+$/.test(prefix)) return false;
  const maxPrefix = version === 4 ? 32 : 128;
  return Number(prefix) >= 0 && Number(prefix) <= maxPrefix;
}

function parseTrustProxy(env = process.env) {
  const rawTrustProxy = String(env.TRUST_PROXY ?? 'false').trim().toLowerCase();
  if (!rawTrustProxy || rawTrustProxy === 'false') return false;
  if (rawTrustProxy === 'true') {
    throw new Error('TRUST_PROXY=true tidak diizinkan. Gunakan jumlah hop atau IP/subnet spesifik.');
  }
  if (/^\d+$/.test(rawTrustProxy)) {
    return Number(rawTrustProxy);
  }

  const entries = rawTrustProxy.split(',').map((entry) => entry.trim()).filter(Boolean);
  if (entries.length === 0 || entries.some((entry) => !isIpOrSubnet(entry))) {
    throw new Error('TRUST_PROXY harus berupa angka hop, false, atau IP/subnet spesifik.');
  }
  return proxyaddr.compile(entries);
}

function loadSecurityConfig(env = process.env) {
  const isProduction = env.NODE_ENV === 'production';
  const jwtValidation = validateJwtSecret(env.JWT_SECRET, isProduction);
  if (isProduction && !jwtValidation.valid) {
    throw new Error(jwtValidation.message);
  }

  return {
    isProduction,
    allowedOrigins: parseCorsOrigins(env),
    cookie: getCookieConfig(env),
    trustProxy: parseTrustProxy(env),
  };
}

module.exports = {
  DEFAULT_CORS_ORIGINS,
  JWT_SECRET_MIN_LENGTH,
  getCookieConfig,
  getValidatedJwtSecret,
  isPlaceholderJwtSecret,
  loadSecurityConfig,
  parseCorsOrigins,
  parseTrustProxy,
  validateJwtSecret,
};

export {};
