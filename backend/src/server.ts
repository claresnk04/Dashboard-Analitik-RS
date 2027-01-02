require('dotenv').config();

const { loadSecurityConfig } = require('./config/env');
const securityConfig = loadSecurityConfig();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const db = require('./config/db');
const { startSessionCleanupJob } = require('./jobs/sessionCleanup');
const authRoutes = require('./routes/auth');
const berandaRoutes = require('./routes/beranda');
const dashboardSummaryRoutes = require('./routes/dashboardSummary');
const farmasiRoutes = require('./routes/farmasi');
const moduleRoutes = require('./routes/modules');
const dischargeRoutes = require('./routes/dischargeRoutes');
const handoverRoutes = require('./routes/handover');
const { requireCsrfToken } = require('./middleware/auth');

const app = express();
const PORT = Number(process.env.PORT) || 5000;
const { allowedOrigins, isProduction, trustProxy } = securityConfig;
const sessionCleanupJob = startSessionCleanupJob(db);

if (trustProxy !== false) {
  app.set('trust proxy', trustProxy);
}

app.use(
  cors({
    origin(origin, callback) {
      // Izinkan request tanpa Origin (misal curl / Postman / server-to-server)
      if (!origin || allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      const corsError = Object.assign(
        new Error(`Origin ${origin} tidak diizinkan oleh kebijakan CORS.`),
        { status: 403 }
      );
      return callback(corsError);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token'],
  })
);

app.use(express.json({ limit: '1mb' }));

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      connectSrc: ["'self'", ...allowedOrigins],
    },
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  hsts: isProduction
    ? {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    }
    : false,
}));

app.use((_req, res, next) => {
  res.setHeader(
    'Permissions-Policy',
    'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
  );
  next();
});

app.get('/api/health', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.status(200).json({
      status: 'ok',
      service: 'dashboard-analitik-rs-backend',
      database: 'ok',
    });
  } catch (_err) {
    res.status(503).json({
      status: 'error',
      service: 'dashboard-analitik-rs-backend',
      database: 'unavailable',
    });
  }
});

// Login berada sebelum middleware CSRF agar dapat membuat cookie CSRF pertama.
// Logout memiliki requireCsrfToken langsung di routes/auth.ts.
app.use('/api/auth', authRoutes);
// Semua endpoint mutasi selain route auth di bawah ini wajib menyertakan
// X-CSRF-Token yang cocok dengan cookie rs_csrf_token.
app.use('/api', requireCsrfToken);
app.use('/api/discharge', dischargeRoutes);
app.use('/api/handover-notes', handoverRoutes);
app.use('/api/beranda', berandaRoutes);
app.use('/api/dashboard', dashboardSummaryRoutes);
app.use('/api/farmasi', farmasiRoutes);
app.use('/api', moduleRoutes);

app.use((_req, res) => {
  res.status(404).json({ message: 'Endpoint tidak ditemukan.' });
});

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  console.error('Server error:', err.message);
  res.status(status).json({
    message: status === 403
      ? err.message
      : 'Terjadi kesalahan pada server.',
  });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Backend berjalan di http://localhost:${PORT}`);
    console.log(`CORS diizinkan untuk: ${allowedOrigins.join(', ')}`);
  });
}

module.exports = app;

export {};
