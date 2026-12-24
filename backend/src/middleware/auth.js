const jwt = require('jsonwebtoken');

const VALID_ROLES = ['manajemen', 'farmasi', 'pelayanan_igd', 'admin_it'];

function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim().length < 16) {
    throw new Error('JWT_SECRET belum dikonfigurasi dengan benar (minimal 16 karakter).');
  }
  return secret;
}

function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : null;

  if (!token) {
    return res.status(401).json({
      code: 'TOKEN_MISSING',
      message: 'Sesi tidak ditemukan. Silakan masuk terlebih dahulu.',
    });
  }

  try {
    const payload = jwt.verify(token, getJwtSecret());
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

module.exports = {
  VALID_ROLES,
  getJwtSecret,
  authenticateToken,
  authorizeRoles,
};
