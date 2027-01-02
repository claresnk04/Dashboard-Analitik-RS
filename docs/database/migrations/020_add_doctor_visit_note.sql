ALTER TABLE public.discharge_targets
  ADD COLUMN IF NOT EXISTS doctor_visit_note TEXT NULL;

COMMENT ON COLUMN public.discharge_targets.doctor_visit_note IS
  'Catatan ringkas hasil visite/instruksi pulang tanpa PII, maksimal 2000 karakter.';
