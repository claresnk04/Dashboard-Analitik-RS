-- 022_add_shift_handover_notes.sql
-- Tabel catatan operan antar-shift (non-PII) untuk staf sistem shift (Pelayanan, Farmasi, Admin IT).

CREATE TABLE IF NOT EXISTS public.shift_handover_notes (
  id_note BIGSERIAL PRIMARY KEY,
  role VARCHAR(30) NOT NULL CHECK (role IN ('pelayanan_igd', 'farmasi', 'admin_it')),
  shift VARCHAR(10) NOT NULL CHECK (shift IN ('Pagi', 'Sore', 'Malam')),
  author_name VARCHAR(100) NOT NULL,
  priority VARCHAR(10) NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('NORMAL', 'URGENT')),
  note TEXT NOT NULL CHECK (char_length(btrim(note)) BETWEEN 1 AND 500),
  created_by BIGINT REFERENCES public.users(id_user),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ NULL,
  resolved_by BIGINT REFERENCES public.users(id_user)
);

CREATE INDEX IF NOT EXISTS idx_shift_handover_notes_active_created
  ON public.shift_handover_notes(resolved_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_shift_handover_notes_priority
  ON public.shift_handover_notes(priority)
  WHERE resolved_at IS NULL;

GRANT SELECT, INSERT, UPDATE ON public.shift_handover_notes TO dashboard_app;
GRANT USAGE, SELECT ON SEQUENCE public.shift_handover_notes_id_note_seq TO dashboard_app;
