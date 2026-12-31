ALTER TABLE public.discharge_targets
  ADD COLUMN IF NOT EXISTS doctor_visit_source VARCHAR(10) NULL,
  ADD COLUMN IF NOT EXISTS discharge_order_source VARCHAR(10) NULL;

ALTER TABLE public.discharge_targets
  ADD CONSTRAINT discharge_targets_doctor_visit_source_check
    CHECK (doctor_visit_source IN ('MANUAL', 'FOTO', 'DOKUMEN')),
  ADD CONSTRAINT discharge_targets_discharge_order_source_check
    CHECK (discharge_order_source IN ('MANUAL', 'FOTO', 'DOKUMEN'));

COMMENT ON COLUMN public.discharge_targets.doctor_visit_source IS
  'Sumber nilai waktu visite dokter; NULL berarti belum diketahui.';
COMMENT ON COLUMN public.discharge_targets.discharge_order_source IS
  'Sumber nilai instruksi pulang; NULL berarti belum diketahui.';
