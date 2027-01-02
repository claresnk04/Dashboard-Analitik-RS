const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { sendCriticalPushNotification } = require('../services/push-notifications');
const { buildDischargeTimeline } = require('../services/discharge-timeline');
const { resolveDischargeBarrier } = require('../services/discharge-barrier');
const { getDischargeEditableFields } = require('../services/discharge-permissions');
const {
  getDischargeInputSourceUpdates,
  validateDischargeInputSource,
} = require('../services/discharge-input-source');
const { validateDischargeMilestones } = require('../services/discharge-milestone-validation');
const {
  DOCTOR_VISIT_UPLOAD_MIME_TYPES,
  MAX_DOCTOR_VISIT_UPLOAD_BYTES,
  getDoctorVisitUploadSource,
  hasValidDoctorVisitUploadSignature,
} = require('../services/doctor-visit-upload');
const { updateDischargeConfirmation } = require('../services/discharge-bed');
const multer = require('multer');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const DISCHARGE_PUSH_ROLES = ['farmasi', 'kasir'];
const doctorVisitUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_DOCTOR_VISIT_UPLOAD_BYTES,
    files: 1,
    fieldSize: 16,
    fields: 1,
    parts: 2,
  },
  fileFilter(_req, file, callback) {
    if (!DOCTOR_VISIT_UPLOAD_MIME_TYPES.includes(file.mimetype)) {
      return callback(Object.assign(new Error('Format file harus JPG, PNG, atau PDF.'), { status: 415 }));
    }
    return callback(null, true);
  },
});
const doctorVisitUploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => (
    req.user?.id_user
      ? `user:${req.user.id_user}`
      : `ip:${ipKeyGenerator(req.ip || '')}`
  ),
  handler: (_req, res, _next, options) => {
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil(options.windowMs / 1000))));
    return res.status(429).json({ error: 'Batas upload sementara tercapai. Coba lagi nanti.' });
  },
});

function parseDoctorVisitUpload(req, res, next) {
  doctorVisitUpload.single('file')(req, res, (err) => {
    if (!err) return next();
    if (err instanceof multer.MulterError) {
      const tooLarge = err.code === 'LIMIT_FILE_SIZE';
      return res.status(tooLarge ? 413 : 400).json({
        error: tooLarge
          ? 'Ukuran file maksimal 10 MB.'
          : 'Upload hanya menerima satu file tanpa field tambahan.',
      });
    }
    if (err.status === 415) {
      return res.status(415).json({ error: err.message });
    }
    return next(err);
  });
}

async function ensureDoctorVisitTarget(req, res, next) {
  const targetId = Number(req.params.id);
  if (!Number.isInteger(targetId) || targetId <= 0) {
    return res.status(400).json({ error: 'ID target tidak valid.' });
  }
  try {
    const [rows] = await db.query(
      `SELECT id_target FROM public.discharge_targets WHERE id_target = $1`,
      [targetId]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Target discharge tidak ditemukan.' });
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

function notifyDischargePlan(episodeCode: string) {
  // Payload non-PII: hanya episode_code (tanpa nama/No. RM/nominal).
  // Sengaja tidak di-await agar kegagalan/latensi push tidak menghambat respons API.
  sendCriticalPushNotification(
    {
      title: 'Rencana Pulang Baru',
      body: `Episode ${episodeCode} ditandai rencana pulang. Mohon tindak lanjut Farmasi & Kasir.`,
      url: '/discharge-tracker',
      tag: 'rs-discharge-plan',
    },
    DISCHARGE_PUSH_ROLES
  ).catch((err) => {
    console.error('Gagal mengirim Web Push discharge:', err?.message || err);
  });
}

// Helper: tanggal besok di Asia/Jakarta (YYYY-MM-DD)
function getTomorrowJakarta() {
  const now = new Date();
  const jakartaDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  const [y, m, d] = jakartaDateStr.split('-').map(Number);
  const tomorrow = new Date(Date.UTC(y, m - 1, d + 1));
  return tomorrow.toISOString().slice(0, 10);
}

function getTodayJakarta() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

// Helper: validasi format YYYY-MM-DD
function isValidDate(str) {
  if (typeof str !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return false;
  const [year, month, day] = str.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
}

function isValidTimestamp(value) {
  return value === null
    || value === undefined
    || value === ''
    || (typeof value === 'string' && !Number.isNaN(Date.parse(value)));
}

function isValidDateRange(fromDate, toDate) {
  return fromDate <= toDate;
}

function parseOptionalIdPoli(value) {
  if (value === undefined || value === null || value === '') return null;
  const idPoli = Number(value);
  return Number.isInteger(idPoli) && idPoli > 0 ? idPoli : undefined;
}

function dischargeWindowExpression(column) {
  return `CASE
    WHEN ${column} IS NULL THEN NULL
    WHEN (${column} AT TIME ZONE 'Asia/Jakarta')::time < TIME '12:00' THEN 'PAGI'
    WHEN (${column} AT TIME ZONE 'Asia/Jakarta')::time < TIME '18:00' THEN 'SIANG_SORE'
    ELSE 'MALAM'
  END`;
}

const CHECKLIST_STATUSES = ['PENDING', 'READY', 'BLOCKED', 'NA'];
const DISCHARGE_WINDOWS = ['PAGI', 'SIANG_SORE', 'MALAM'];
const BARRIER_CATEGORIES = [
  'CLINICAL_PENDING',
  'LAB_PENDING',
  'PHARMACY_MEDS',
  'INSURANCE_AUTH',
  'TRANSPORT_PRIVATE',
  'TRANSPORT_AMBULANCE',
  'FACILITY_BED_PENDING',
  'PATIENT_NONCOMPLIANCE',
  'STAFF_COORDINATION',
  'OTHER',
];

// Semua endpoint wajib login
router.use(authenticateToken);

router.post(
  '/targets/:id/doctor-visit-attachment',
  (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    return next();
  },
  authorizeRoles('dokter'),
  doctorVisitUploadRateLimiter,
  ensureDoctorVisitTarget,
  parseDoctorVisitUpload,
  (req, res) => {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ error: 'Pilih satu file untuk diunggah.' });
    }

    try {
      if (!hasValidDoctorVisitUploadSignature(file.mimetype, file.buffer)) {
        return res.status(415).json({ error: 'Isi file tidak sesuai dengan format yang diizinkan.' });
      }
      const inputSource = getDoctorVisitUploadSource(file.mimetype);
      if (!inputSource || req.body?.input_source !== inputSource) {
        return res.status(400).json({ error: 'input_source tidak sesuai dengan format file.' });
      }
      return res.json({
        data: { input_source: inputSource, received: true, extracted: false, saved: false },
        message: 'File lolos validasi. OCR belum tersedia; file langsung dibuang setelah request dan tidak disimpan.',
      });
    } finally {
      file.buffer.fill(0);
    }
  }
);

// 1. GET /api/discharge/targets?date=YYYY-MM-DD
router.get(
  '/targets',
  authorizeRoles('manajemen', 'pelayanan_igd', 'farmasi', 'kasir', 'admin_it', 'dokter'),
  async (req, res, next) => {
    try {
      const targetDate = req.query.date ? String(req.query.date) : getTomorrowJakarta();
       if (!isValidDate(targetDate)) {
         return res.status(400).json({ error: 'Format parameter date harus YYYY-MM-DD.' });
       }
       const idPoli = parseOptionalIdPoli(req.query.id_poli);
       if (idPoli === undefined) {
         return res.status(400).json({ error: 'Parameter id_poli tidak valid.' });
       }
       const dischargeWindow = req.query.discharge_window
         ? String(req.query.discharge_window).toUpperCase()
         : '';
       if (dischargeWindow && !DISCHARGE_WINDOWS.includes(dischargeWindow)) {
         return res.status(400).json({
           error: `discharge_window harus salah satu dari: ${DISCHARGE_WINDOWS.join(', ')}.`,
         });
       }
       const whereClauses = ['t.target_date = $1'];
       const params: (string | number)[] = [targetDate];
       if (idPoli !== null) {
         params.push(idPoli);
         whereClauses.push(`t.id_poli = $${params.length}`);
       }
       if (dischargeWindow) {
         params.push(dischargeWindow);
         whereClauses.push(`${dischargeWindowExpression('t.actual_discharge_at')} = $${params.length}`);
       }

       const { rows } = await db.query(
        `SELECT
           t.*,
           p.nama_poli,
           (
             SELECT json_agg(
               json_build_object(
                 'id_barrier', b.id_barrier,
                  'category', b.category,
                  'catatan', b.catatan,
                  'reported_at', b.reported_at,
                  'status', b.status,
                  'resolved_at', b.resolved_at,
                  'resolved_by', b.resolved_by,
                  'resolution_note', b.resolution_note
               ) ORDER BY b.reported_at DESC
             )
             FROM public.discharge_barriers b
             WHERE b.id_target = t.id_target
           ) AS barriers
          FROM public.discharge_targets t
          LEFT JOIN public.unit_poli p ON p.id_poli = t.id_poli
          WHERE ${whereClauses.join(' AND ')}
          ORDER BY t.created_at DESC`,
         params
       );

      res.json({
        target_date: targetDate,
        timezone: 'Asia/Jakarta',
        last_updated: new Date().toISOString(),
        data: rows,
      });
    } catch (err) {
      next(err);
    }
  }
);

// 2. GET /api/discharge/targets/:id (detail + audit timeline)
router.get(
  '/targets/:id',
  authorizeRoles('manajemen', 'pelayanan_igd', 'farmasi', 'kasir', 'admin_it', 'dokter'),
  async (req, res, next) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: 'ID target tidak valid.' });
      }

      const [targetRows] = await db.query(
        `SELECT t.*, p.nama_poli
         FROM public.discharge_targets t
         LEFT JOIN public.unit_poli p ON p.id_poli = t.id_poli
         WHERE t.id_target = $1`,
        [targetId]
      );
      if (targetRows.length === 0) {
        return res.status(404).json({ error: 'Target discharge tidak ditemukan.' });
      }

      const [barriers] = await db.query(
        `SELECT id_barrier, category, catatan, reported_by, reported_at,
                status, resolved_at, resolved_by, resolution_note
         FROM public.discharge_barriers
         WHERE id_target = $1
         ORDER BY reported_at DESC, id_barrier DESC`,
        [targetId]
      );
      const [audit] = await db.query(
        `SELECT a.id_audit, a.action, a.changed_by, a.old_data, a.new_data, a.changed_at,
                u.role AS changed_by_role
         FROM public.discharge_targets_audit a
         LEFT JOIN public.users u ON u.id_user = a.changed_by
         WHERE a.id_target = $1
         ORDER BY a.changed_at ASC, a.id_audit ASC`,
        [targetId]
      );
      const [barrierAudit] = await db.query(
        `SELECT a.id_audit, a.id_barrier, a.action, a.changed_by, a.old_data, a.new_data, a.changed_at,
                u.role AS changed_by_role
         FROM public.discharge_barriers_audit a
         LEFT JOIN public.users u ON u.id_user = a.changed_by
         WHERE a.id_target = $1
         ORDER BY a.changed_at ASC, a.id_audit ASC`,
        [targetId]
      );

      return res.json({
        data: {
          target: targetRows[0],
          barriers,
          audit,
          barrier_audit: barrierAudit,
          timezone: 'Asia/Jakarta',
          last_updated: new Date().toISOString(),
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

// 2a. GET /api/discharge/targets/:id/timeline
router.get(
  '/targets/:id/timeline',
  authorizeRoles('manajemen', 'pelayanan_igd', 'farmasi', 'kasir', 'admin_it', 'dokter'),
  async (req, res, next) => {
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: 'ID target tidak valid.' });
      }

      const [targetRows] = await db.query(
        `SELECT episode_code, id_tt, status_admin_bpjs, status_farmasi, actual_discharge_at,
                doctor_visit_at, doctor_visit_source, discharge_order_at, discharge_order_source, admin_ready_at
         FROM public.discharge_targets
         WHERE id_target = $1`,
        [targetId]
      );
      if (targetRows.length === 0) {
        return res.status(404).json({ error: 'Target discharge tidak ditemukan.' });
      }

      const [statusChanges] = await db.query(
        `SELECT id_audit, changed_at,
                old_data->>'status_farmasi' AS old_status_farmasi,
                new_data->>'status_farmasi' AS new_status_farmasi,
                old_data->>'status_lab_penunjang' AS old_status_lab_penunjang,
                new_data->>'status_lab_penunjang' AS new_status_lab_penunjang
         FROM public.discharge_targets_audit
         WHERE id_target = $1
           AND (
             new_data->>'status_farmasi' = 'READY'
             OR new_data->>'status_lab_penunjang' = 'READY'
           )
         ORDER BY changed_at ASC, id_audit ASC`,
        [targetId]
      );

      const [resolvedBarriers] = await db.query(
        `SELECT id_barrier, category, resolution_note, resolved_at
         FROM public.discharge_barriers
         WHERE id_target = $1
           AND status = 'RESOLVED'
           AND resolved_at IS NOT NULL
         ORDER BY resolved_at ASC, id_barrier ASC`,
        [targetId]
      );

      return res.json({
        data: buildDischargeTimeline(targetRows[0], statusChanges, resolvedBarriers),
      });
    } catch (err) {
      return next(err);
    }
  }
);

// 3. POST /api/discharge/targets
router.post(
  '/targets',
  authorizeRoles('pelayanan_igd', 'admin_it'),
  async (req, res, next) => {
    try {
      const { episode_code, target_date, id_poli, id_tt, doctor_visit_at } = req.body;
      const finalDate = target_date || getTomorrowJakarta();

       if (
         !episode_code
         || typeof episode_code !== 'string'
         || episode_code.trim() === ''
         || episode_code.trim().length > 64
       ) {
         return res.status(400).json({
           error: 'episode_code wajib diisi dan maksimal 64 karakter.',
         });
       }
       if (!isValidDate(finalDate)) {
         return res.status(400).json({ error: 'Format target_date harus YYYY-MM-DD.' });
       }
       if (
         id_poli !== undefined
         && id_poli !== null
         && (!Number.isInteger(Number(id_poli)) || Number(id_poli) <= 0)
       ) {
         return res.status(400).json({ error: 'id_poli tidak valid.' });
       }
       const bedId = id_tt === undefined || id_tt === null || id_tt === ''
         ? null
         : Number(id_tt);
       if (bedId !== null && (!Number.isInteger(bedId) || bedId <= 0)) {
         return res.status(400).json({ error: 'id_tt tidak valid.' });
       }
       if (!isValidTimestamp(doctor_visit_at)) {
         return res.status(400).json({ error: 'doctor_visit_at tidak valid.' });
       }
       const milestoneError = validateDischargeMilestones({ doctor_visit_at });
       if (milestoneError) {
         return res.status(400).json({ error: milestoneError });
       }

      let targetPoliId = id_poli ? Number(id_poli) : null;
      if (bedId !== null) {
        const [bedRows] = await db.query(
          `SELECT id_tt, id_poli
           FROM public.tempat_tidur
           WHERE id_tt = $1 AND terisi > 0`,
          [bedId]
        );
        if (bedRows.length === 0) {
          return res.status(409).json({
            error: 'Tempat tidur yang dipilih tidak memiliki pasien terisi atau sudah tidak tersedia.',
          });
        }
        const bedPoliId = Number(bedRows[0].id_poli);
        if (targetPoliId !== null && targetPoliId !== bedPoliId) {
          return res.status(400).json({
            error: 'Unit tempat tidur harus sama dengan unit/poli target.',
          });
        }
        targetPoliId = bedPoliId;
      }

      const userId = req.user.id_user || req.user.id;
      const [rows] = await db.query(
        `INSERT INTO public.discharge_targets
           (episode_code, target_date, id_poli, id_tt, doctor_visit_at, created_by, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $6)
         RETURNING *`,
         [episode_code.trim(), finalDate, targetPoliId, bedId, doctor_visit_at || null, userId]
      );

      const created = rows[0];
      if (created?.doctor_visit_at || created?.discharge_order_at) {
        notifyDischargePlan(created.episode_code);
      }

      res.status(201).json({ data: created });
    } catch (err) {
      if (err.code === '23505') {
        return res.status(409).json({
          error: 'Target dengan episode_code dan target_date tersebut sudah ada.',
        });
      }
      next(err);
    }
  }
);

// 3. PATCH /api/discharge/targets/:id/checklist (Whitelist ketat per role)
router.patch(
  '/targets/:id/checklist',
  authorizeRoles('pelayanan_igd', 'dokter', 'farmasi', 'kasir', 'admin_it'),
  async (req, res, next) => {
    let milestoneConnection;
    let transactionStarted = false;
    try {
      const targetId = Number(req.params.id);
      if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: 'ID target tidak valid.' });
      }

      const userRole = req.user.role;
      const allowedFields = getDischargeEditableFields(userRole);
      const requestBody = req.body || {};
      const sourceValidation = validateDischargeInputSource(userRole, requestBody);
      if (sourceValidation) {
        return res.status(sourceValidation.status).json({ error: sourceValidation.error });
      }
      const payloadKeys = Object.keys(requestBody).filter((field) => field !== 'input_source');

      if (payloadKeys.length === 0) {
        return res.status(400).json({ error: 'Tidak ada field yang dikirim untuk diperbarui.' });
      }

      // Tolak field di luar whitelist (tidak diabaikan diam-diam)
      const forbiddenFields = payloadKeys.filter((k) => !allowedFields.includes(k));
      if (forbiddenFields.length > 0) {
        return res.status(403).json({
          error: `Role '${userRole}' tidak diizinkan mengubah field: ${forbiddenFields.join(', ')}`,
          forbidden_fields: forbiddenFields,
        });
      }

      // Validasi nilai status checklist
       for (const field of payloadKeys) {
         if (field.startsWith('status_') && !CHECKLIST_STATUSES.includes(req.body[field])) {
          return res.status(400).json({
            error: `Nilai tidak valid untuk ${field}. Pilihan: ${CHECKLIST_STATUSES.join(', ')}`,
             });
         }
          if (
            ['doctor_visit_at', 'discharge_order_at', 'actual_discharge_at'].includes(field)
            && !isValidTimestamp(req.body[field])
          ) {
            return res.status(400).json({ error: `${field} tidak valid.` });
          }
          if (
            field === 'doctor_visit_note'
            && (
              typeof req.body[field] !== 'string'
              || req.body[field].length > 2000
            )
          ) {
            return res.status(400).json({
              error: 'Catatan hasil visite wajib berupa teks maksimal 2000 karakter.',
            });
          }
        }

      if (payloadKeys.includes('actual_discharge_at')) {
        if (payloadKeys.length !== 1) {
          return res.status(400).json({
            error: 'Konfirmasi pasien keluar harus dikirim terpisah dari perubahan checklist lainnya.',
          });
        }

        let connection;
        try {
          connection = await db.getConnection();
          const userId = req.user.id_user || req.user.id;
          const result = await updateDischargeConfirmation(
            connection,
            targetId,
            userId,
            String(req.user.nama || 'Sistem Discharge').slice(0, 100),
            Boolean(req.body.actual_discharge_at)
          );
          if (result.kind === 'not_found') {
            return res.status(404).json({ error: 'Target discharge tidak ditemukan.' });
          }
          if (result.kind === 'conflict') {
            return res.status(409).json({
              error: 'Konfirmasi keluar sudah membebaskan tempat tidur dan tidak dapat dibatalkan.',
            });
          }
          if (result.kind === 'not_ready') {
            return res.status(409).json({
              error: 'Konfirmasi pasien keluar ditolak karena pasien belum berstatus READY.',
            });
          }
          return res.json({
            data: result.target,
            bed_released: result.bedReleased,
            already_confirmed: result.alreadyConfirmed,
          });
        } finally {
          if (connection) connection.release();
        }
      }

      const updatesMilestone = payloadKeys.includes('doctor_visit_at')
        || payloadKeys.includes('discharge_order_at');
      let previousMilestone = null;
      if (updatesMilestone) {
        milestoneConnection = await db.getConnection();
        await milestoneConnection.beginTransaction();
        transactionStarted = true;
        const [existingRows] = await milestoneConnection.query(
          `SELECT doctor_visit_at, discharge_order_at
           FROM public.discharge_targets
           WHERE id_target = $1
           FOR UPDATE`,
          [targetId]
        );
        if (existingRows.length === 0) {
          await milestoneConnection.rollback();
          transactionStarted = false;
          return res.status(404).json({ error: 'Target discharge tidak ditemukan.' });
        }
        previousMilestone = existingRows[0];
        const milestoneError = validateDischargeMilestones(req.body || {}, previousMilestone);
        if (milestoneError) {
          await milestoneConnection.rollback();
          transactionStarted = false;
          return res.status(400).json({ error: milestoneError });
        }
      }

      const setClauses = [];
      const values = [];
      payloadKeys.forEach((field, idx) => {
        setClauses.push(`${field} = $${idx + 1}`);
        values.push(
          field === 'doctor_visit_note'
            ? req.body[field].trim() || null
            : req.body[field]
        );
      });

      const sourceUpdates = getDischargeInputSourceUpdates(userRole, req.body || {});
      Object.entries(sourceUpdates).forEach(([field, source]) => {
        setClauses.push(`${field} = $${values.length + 1}`);
        values.push(source);
      });

      // admin_ready_at selalu diisi oleh backend, bukan dikirim dari frontend.
      if (payloadKeys.includes('status_admin_bpjs')) {
        if (req.body.status_admin_bpjs === 'READY') {
          setClauses.push(`admin_ready_at = COALESCE(admin_ready_at, NOW())`);
        } else {
          setClauses.push(`admin_ready_at = NULL`);
        }
      }

      const userId = req.user.id_user || req.user.id;
      values.push(userId);
      setClauses.push(`updated_by = $${values.length}`);
      setClauses.push(`updated_at = NOW()`);

      values.push(targetId);
      const queryExecutor = milestoneConnection || db;
      const [rows] = await queryExecutor.query(
        `UPDATE public.discharge_targets
         SET ${setClauses.join(', ')}
         WHERE id_target = $${values.length}
         RETURNING *`,
        values
      );

      if (rows.length === 0) {
        if (milestoneConnection) {
          await milestoneConnection.rollback();
          transactionStarted = false;
        }
        return res.status(404).json({ error: 'Target discharge tidak ditemukan.' });
      }
      if (milestoneConnection) {
        await milestoneConnection.commit();
        transactionStarted = false;
      }

      const updated = rows[0];
      const hasNewDoctorVisit = payloadKeys.includes('doctor_visit_at')
        && !previousMilestone?.doctor_visit_at
        && Boolean(updated.doctor_visit_at);
      const hasNewDischargeOrder = payloadKeys.includes('discharge_order_at')
        && !previousMilestone?.discharge_order_at
        && Boolean(updated.discharge_order_at);
      if (hasNewDoctorVisit || hasNewDischargeOrder) {
        notifyDischargePlan(updated.episode_code);
      }

      res.json({ data: updated });
    } catch (err) {
      if (milestoneConnection && transactionStarted) {
        try {
          await milestoneConnection.rollback();
          transactionStarted = false;
        } catch (rollbackError) {
          return next(rollbackError);
        }
      }
      return next(err);
    } finally {
      if (milestoneConnection) milestoneConnection.release();
    }
  }
);

// 4. POST /api/discharge/targets/:id/barriers
router.post(
  '/targets/:id/barriers',
  authorizeRoles('pelayanan_igd', 'dokter', 'farmasi', 'kasir', 'admin_it'),
  async (req, res, next) => {
    try {
      const targetId = Number(req.params.id);
      const { category, catatan } = req.body;

      if (!Number.isInteger(targetId) || targetId <= 0) {
        return res.status(400).json({ error: 'ID target tidak valid.' });
      }
      if (!BARRIER_CATEGORIES.includes(category)) {
        return res.status(400).json({
          error: `Kategori barrier tidak valid. Pilihan: ${BARRIER_CATEGORIES.join(', ')}`,
        });
      }
       if (req.user.role === 'farmasi' && category !== 'PHARMACY_MEDS') {
        return res.status(403).json({
          error: "Role 'farmasi' hanya diizinkan melaporkan kategori PHARMACY_MEDS.",
        });
      }
      if (req.user.role === 'kasir' && category !== 'INSURANCE_AUTH') {
        return res.status(403).json({
          error: "Role 'kasir' hanya diizinkan melaporkan kategori INSURANCE_AUTH.",
        });
      }
      if (req.user.role === 'pelayanan_igd' && ['PHARMACY_MEDS', 'INSURANCE_AUTH'].includes(category)) {
        return res.status(403).json({
          error: "Role 'pelayanan_igd' tidak diizinkan melaporkan kategori PHARMACY_MEDS atau INSURANCE_AUTH.",
        });
      }
      if (req.user.role === 'dokter' && category !== 'CLINICAL_PENDING') {
        return res.status(403).json({
          error: "Role 'dokter' hanya diizinkan melaporkan hambatan klinis.",
        });
      }
       if (
         catatan !== undefined
         && catatan !== null
         && (typeof catatan !== 'string' || catatan.length > 500)
       ) {
         return res.status(400).json({ error: 'catatan maksimal 500 karakter.' });
       }

      const userId = req.user.id_user || req.user.id;
      const { rows } = await db.query(
        `INSERT INTO public.discharge_barriers (id_target, category, catatan, reported_by)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [targetId, category, catatan || null, userId]
      );

      res.status(201).json({ data: rows[0] });
    } catch (err) {
      if (err.code === '23503') {
        return res.status(404).json({ error: 'Target discharge tidak ditemukan.' });
      }
      next(err);
    }
  }
);

// 4a. PATCH /api/discharge/barriers/:barrierId/resolve
router.patch(
  '/barriers/:barrierId/resolve',
  authorizeRoles('farmasi', 'kasir', 'pelayanan_igd', 'admin_it', 'dokter'),
  async (req, res, next) => {
    try {
      const barrierId = Number(req.params.barrierId);
      if (!Number.isInteger(barrierId) || barrierId <= 0) {
        return res.status(400).json({ error: 'ID hambatan tidak valid.' });
      }

      const userId = req.user.id_user || req.user.id || null;
      const result = await resolveDischargeBarrier(
        db,
        barrierId,
        req.user.role,
        userId,
        req.body?.resolution_note
      );
      if (result.kind === 'not_found') {
        return res.status(404).json({ error: 'Hambatan discharge tidak ditemukan.' });
      }
      if (result.kind === 'forbidden') {
        return res.status(403).json({ error: result.error });
      }
      if (result.kind === 'invalid_note') {
        return res.status(400).json({ error: result.error });
      }
      if (result.kind === 'conflict') {
        return res.status(409).json({ error: result.error });
      }
      return res.json({ data: result.barrier });
    } catch (err) {
      return next(err);
    }
  }
);

// 5. GET /api/discharge/kpi?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get(
  '/kpi',
  authorizeRoles('manajemen', 'pelayanan_igd', 'farmasi', 'kasir', 'admin_it', 'dokter'),
  async (req, res, next) => {
    try {
       const fromDate = req.query.from ? String(req.query.from) : getTodayJakarta();
       const toDate = req.query.to ? String(req.query.to) : fromDate;

       if (!isValidDate(fromDate) || !isValidDate(toDate)) {
         return res.status(400).json({ error: 'Parameter from dan to harus berformat YYYY-MM-DD.' });
       }
       if (!isValidDateRange(fromDate, toDate)) {
         return res.status(400).json({ error: 'Parameter from tidak boleh lebih besar dari to.' });
       }
       const idPoli = parseOptionalIdPoli(req.query.id_poli);
       if (idPoli === undefined) {
         return res.status(400).json({ error: 'Parameter id_poli tidak valid.' });
       }
       const dischargeWindow = req.query.discharge_window
         ? String(req.query.discharge_window).toUpperCase()
         : '';
       if (dischargeWindow && !DISCHARGE_WINDOWS.includes(dischargeWindow)) {
         return res.status(400).json({
           error: `discharge_window harus salah satu dari: ${DISCHARGE_WINDOWS.join(', ')}.`,
         });
       }
       const filterClauses = ['target_date BETWEEN $1 AND $2'];
       const filterParams: (string | number)[] = [fromDate, toDate];
       if (idPoli !== null) {
         filterParams.push(idPoli);
         filterClauses.push(`id_poli = $${filterParams.length}`);
       }
       if (dischargeWindow) {
         filterParams.push(dischargeWindow);
         filterClauses.push(`${dischargeWindowExpression('actual_discharge_at')} = $${filterParams.length}`);
       }
       const filterSql = filterClauses.join(' AND ');

       // Ringkasan + median turnaround time (order -> aktual keluar)
       const summaryQuery = db.query(
         `SELECT
            COUNT(*)::int AS total_targets,
            COUNT(*) FILTER (WHERE actual_discharge_at IS NOT NULL)::int AS total_discharged,
            ROUND(
              PERCENTILE_CONT(0.5) WITHIN GROUP (
                ORDER BY EXTRACT(EPOCH FROM (actual_discharge_at - discharge_order_at)) / 60
              ) FILTER (
                WHERE discharge_order_at IS NOT NULL
                  AND actual_discharge_at IS NOT NULL
                  AND actual_discharge_at >= discharge_order_at
              )::numeric, 1
           ) AS median_turnaround_minutes
           FROM public.discharge_targets
           WHERE ${filterSql}`,
         filterParams
       );

      // Distribusi jendela waktu pulang alami (Asia/Jakarta)
      const windowsQuery = db.query(
        `SELECT
           CASE
             WHEN (actual_discharge_at AT TIME ZONE 'Asia/Jakarta')::time < TIME '12:00'
               THEN 'PAGI (< 12:00)'
             WHEN (actual_discharge_at AT TIME ZONE 'Asia/Jakarta')::time < TIME '18:00'
               THEN 'SIANG_SORE (12:00-17:59)'
             ELSE 'MALAM (>= 18:00)'
           END AS discharge_window,
           COUNT(*)::int AS total_pasien,
           ROUND(AVG(EXTRACT(EPOCH FROM (actual_discharge_at - discharge_order_at)) / 60)::numeric, 1)
             AS avg_turnaround_minutes
          FROM public.discharge_targets
          WHERE actual_discharge_at IS NOT NULL
             AND discharge_order_at IS NOT NULL
             AND actual_discharge_at >= discharge_order_at
             AND ${filterSql}
          GROUP BY discharge_window
          ORDER BY discharge_window`,
         filterParams
       );

      const [summaryRes, windowsRes] = await Promise.all([summaryQuery, windowsQuery]);

       const summary = summaryRes.rows[0] || {};
       res.json({
         period: {
           from: fromDate,
           to: toDate,
           id_poli: idPoli,
           discharge_window: dischargeWindow || null,
           timezone: 'Asia/Jakarta',
         },
         last_updated: new Date().toISOString(),
         summary: {
           total_targets: Number(summary.total_targets || 0),
           total_discharged: Number(summary.total_discharged || 0),
           median_turnaround_minutes: summary.median_turnaround_minutes === null
             ? null
             : Number(summary.median_turnaround_minutes),
         },
         windows: windowsRes.rows.map((row) => ({
           ...row,
           total_pasien: Number(row.total_pasien || 0),
           avg_turnaround_minutes: row.avg_turnaround_minutes === null
             ? null
             : Number(row.avg_turnaround_minutes),
         })),
      });
    } catch (err) {
      next(err);
    }
  }
);

// 6. GET /api/discharge/barriers/pareto?from=YYYY-MM-DD&to=YYYY-MM-DD
router.get(
  '/barriers/pareto',
  authorizeRoles('manajemen', 'pelayanan_igd', 'farmasi', 'kasir', 'admin_it', 'dokter'),
  async (req, res, next) => {
     try {
       const { from, to } = req.query;
       const idPoli = parseOptionalIdPoli(req.query.id_poli);
       if (idPoli === undefined) {
         return res.status(400).json({ error: 'Parameter id_poli tidak valid.' });
       }
       const dischargeWindow = req.query.discharge_window
         ? String(req.query.discharge_window).toUpperCase()
         : '';
       if (dischargeWindow && !DISCHARGE_WINDOWS.includes(dischargeWindow)) {
         return res.status(400).json({
           error: `discharge_window harus salah satu dari: ${DISCHARGE_WINDOWS.join(', ')}.`,
         });
       }
       const whereClauses = [];
       const params = [];

       if ((from && !to) || (!from && to)) {
         return res.status(400).json({ error: 'Parameter from dan to harus dikirim bersama.' });
       }
       if (from && to) {
         if (!isValidDate(String(from)) || !isValidDate(String(to))) {
           return res.status(400).json({ error: 'Parameter from dan to harus berformat YYYY-MM-DD.' });
         }
         if (!isValidDateRange(String(from), String(to))) {
           return res.status(400).json({ error: 'Parameter from tidak boleh lebih besar dari to.' });
         }
         params.push(String(from), String(to));
         whereClauses.push(`t.target_date BETWEEN $1 AND $2`);
       }
       if (idPoli !== null) {
         params.push(idPoli);
         whereClauses.push(`t.id_poli = $${params.length}`);
       }
       if (dischargeWindow) {
         params.push(dischargeWindow);
         whereClauses.push(`${dischargeWindowExpression('t.actual_discharge_at')} = $${params.length}`);
       }
       const whereClause = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

      const { rows } = await db.query(
          `WITH counts AS (
            SELECT b.category, COUNT(*)::int AS count
            FROM public.discharge_barriers b
            JOIN public.discharge_targets t ON t.id_target = b.id_target
            ${whereClause ? `${whereClause} AND b.status = 'ACTIVE'` : "WHERE b.status = 'ACTIVE'"}
            GROUP BY b.category
          ),
         totals AS (
           SELECT COALESCE(SUM(count), 0) AS total_count FROM counts
         )
         SELECT
           c.category,
           c.count,
           CASE WHEN tot.total_count > 0
             THEN ROUND((c.count::numeric / tot.total_count) * 100, 1)
             ELSE 0
           END AS percentage,
           CASE WHEN tot.total_count > 0
             THEN ROUND(
               (SUM(c.count) OVER (ORDER BY c.count DESC, c.category ASC)::numeric / tot.total_count) * 100,
               1
             )
             ELSE 0
           END AS cumulative_percentage
         FROM counts c
         CROSS JOIN totals tot
         ORDER BY c.count DESC, c.category ASC`,
        params
      );

      res.json({
         period: {
           from: from ? String(from) : null,
           to: to ? String(to) : null,
           id_poli: idPoli,
           discharge_window: dischargeWindow || null,
         },
        last_updated: new Date().toISOString(),
         data: rows.map((row) => ({
           ...row,
           count: Number(row.count || 0),
           percentage: Number(row.percentage || 0),
           cumulative_percentage: Number(row.cumulative_percentage || 0),
         })),
      });
    } catch (err) {
      next(err);
    }
  }
);

module.exports = router;

export {};
