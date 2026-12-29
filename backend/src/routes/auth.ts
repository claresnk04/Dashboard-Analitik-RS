const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const db = require('../config/db');
const { loginRateLimiter } = require('../middleware/rate-limit');
const {
  authenticateToken,
  clearAuthCookies,
  getCsrfTokenFromRequest,
  getIdleTimeoutSeconds,
  getJwtSecret,
  hashToken,
  requireCsrfToken,
  revokeSession,
  setAuthCookies,
  VALID_ROLES,
} = require('../middleware/auth');

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INVALID_CREDENTIALS_MESSAGE = 'Email atau password salah.';

router.post('/login', loginRateLimiter, async (req, res) => {
  try {
    const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!rawEmail || !password) {
      return res.status(400).json({
        message: 'Email dan password wajib diisi.',
      });
    }

    if (!EMAIL_REGEX.test(rawEmail)) {
      return res.status(400).json({
        message: 'Format email tidak valid.',
      });
    }

    const [rows] = await db.execute(
      'SELECT id_user, nama, email, password_hash, role FROM users WHERE email = ? LIMIT 1',
      [rawEmail]
    );

    const user = rows[0];
    if (!user || !user.password_hash) {
      return res.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
    }

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({ message: INVALID_CREDENTIALS_MESSAGE });
    }

    if (!VALID_ROLES.includes(user.role)) {
      return res.status(403).json({
        message: 'Role akun tidak dikenali oleh sistem.',
      });
    }

    const minimalUser = {
      id_user: user.id_user,
      nama: user.nama,
      role: user.role,
    };

    const sessionId = crypto.randomUUID();
    const token = jwt.sign({
      ...minimalUser,
      session_id: sessionId,
    }, getJwtSecret(), {
      expiresIn: process.env.JWT_EXPIRES_IN || '8h',
    });
    const decodedToken = jwt.decode(token);
    await db.execute(
      `INSERT INTO user_sessions
         (session_id, user_id, token_hash, last_activity, expires_at)
       VALUES (?, ?, ?, CURRENT_TIMESTAMP, TO_TIMESTAMP(?))`,
      [
        sessionId,
        user.id_user,
        hashToken(token),
        decodedToken.exp,
      ]
    );
    const csrfToken = setAuthCookies(res, token);

    return res.status(200).json({
      user: minimalUser,
      csrf_token: csrfToken,
      idle_timeout_seconds: getIdleTimeoutSeconds(),
    });
  } catch (err) {
    console.error('Login error:', err.message);
    return res.status(500).json({
      message: 'Terjadi kesalahan pada server. Silakan coba lagi.',
    });
  }
});

router.post('/logout', requireCsrfToken, async (req, res) => {
  try {
    await revokeSession(req);
  } catch (err) {
    console.error('Logout session error:', err.message);
    clearAuthCookies(res);
    return res.status(500).json({
      code: 'SESSION_UNAVAILABLE',
      message: 'Sesi tidak dapat dicabut saat ini.',
    });
  }
  clearAuthCookies(res);
  return res.status(200).json({ message: 'Anda berhasil keluar.' });
});

router.get('/me', authenticateToken, (req, res) => {
  return res.status(200).json({
    user: req.user,
    csrf_token: getCsrfTokenFromRequest(req),
    idle_timeout_seconds: getIdleTimeoutSeconds(),
  });
});

module.exports = router;

export {};
