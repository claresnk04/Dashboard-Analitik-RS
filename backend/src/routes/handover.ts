const express = require('express');
const router = express.Router();
const db = require('../config/db');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const {
  HANDOVER_READ_ROLES,
  HANDOVER_WRITE_ROLES,
  validateHandoverNoteInput,
} = require('../services/handover');

router.use(authenticateToken);

// GET /api/handover-notes?include_resolved=true|false
router.get(
  '/',
  authorizeRoles(...HANDOVER_READ_ROLES),
  async (req, res, next) => {
    try {
      const includeResolved = String(req.query.include_resolved || '').toLowerCase() === 'true';
      const whereClause = includeResolved ? '' : 'WHERE n.resolved_at IS NULL';
      const { rows } = await db.query(
        `SELECT n.id_note, n.role, n.shift, n.author_name, n.priority, n.note,
                n.created_by, n.created_at, n.resolved_at, n.resolved_by
         FROM public.shift_handover_notes n
         ${whereClause}
         ORDER BY (n.resolved_at IS NOT NULL) ASC,
                  CASE WHEN n.priority = 'URGENT' THEN 0 ELSE 1 END ASC,
                  n.created_at DESC
         LIMIT 50`
      );
      const countResult = await db.query(
        `SELECT
           COUNT(*) FILTER (WHERE resolved_at IS NULL)::int AS active_count,
           COUNT(*) FILTER (WHERE resolved_at IS NULL AND priority = 'URGENT')::int AS active_urgent_count
         FROM public.shift_handover_notes`
      );
      const counts = countResult.rows[0] || {};
      return res.json({
        data: rows,
        active_count: Number(counts.active_count || 0),
        active_urgent_count: Number(counts.active_urgent_count || 0),
      });
    } catch (err) {
      return next(err);
    }
  }
);

// POST /api/handover-notes
router.post(
  '/',
  authorizeRoles(...HANDOVER_WRITE_ROLES),
  async (req, res, next) => {
    try {
      const fallbackAuthor = String(req.user?.nama || req.user?.role || 'Petugas Shift');
      const validated = validateHandoverNoteInput(req.body, fallbackAuthor);
      if ('error' in validated) {
        return res.status(400).json({ error: validated.error });
      }

      const userId = req.user.id_user || req.user.id || null;
      const { note, priority, shift, authorName } = validated.value;
      const { rows } = await db.query(
        `INSERT INTO public.shift_handover_notes
           (role, shift, author_name, priority, note, created_by)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id_note, role, shift, author_name, priority, note,
                   created_by, created_at, resolved_at, resolved_by`,
        [req.user.role, shift, authorName, priority, note, userId]
      );
      return res.status(201).json({ data: rows[0] });
    } catch (err) {
      return next(err);
    }
  }
);

// PATCH /api/handover-notes/:id/resolve
router.patch(
  '/:id/resolve',
  authorizeRoles(...HANDOVER_WRITE_ROLES),
  async (req, res, next) => {
    try {
      const noteId = Number(req.params.id);
      if (!Number.isInteger(noteId) || noteId <= 0) {
        return res.status(400).json({ error: 'ID catatan operan tidak valid.' });
      }

      const userId = req.user.id_user || req.user.id || null;
      const [updatedRows] = await db.query(
        `UPDATE public.shift_handover_notes
         SET resolved_at = NOW(), resolved_by = $2
         WHERE id_note = $1 AND resolved_at IS NULL
         RETURNING id_note, role, shift, author_name, priority, note,
                   created_by, created_at, resolved_at, resolved_by`,
        [noteId, userId]
      );
      if (updatedRows.length > 0) {
        return res.json({ data: updatedRows[0] });
      }

      const [existingRows] = await db.query(
        `SELECT id_note, role, shift, author_name, priority, note,
                created_by, created_at, resolved_at, resolved_by
         FROM public.shift_handover_notes
         WHERE id_note = $1`,
        [noteId]
      );
      if (existingRows.length === 0) {
        return res.status(404).json({ error: 'Catatan operan tidak ditemukan.' });
      }
      return res.json({ data: existingRows[0] });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
