-- 013_add_lab_pending_barrier.sql
-- Tambah kategori barrier LAB_PENDING pada constraint discharge_barriers_category_check (PostgreSQL)

ALTER TABLE public.discharge_barriers DROP CONSTRAINT IF EXISTS discharge_barriers_category_check;
ALTER TABLE public.discharge_barriers ADD CONSTRAINT discharge_barriers_category_check
  CHECK (category IN (
    'CLINICAL_PENDING',
    'LAB_PENDING',
    'PHARMACY_MEDS',
    'INSURANCE_AUTH',
    'TRANSPORT_PRIVATE',
    'TRANSPORT_AMBULANCE',
    'FACILITY_BED_PENDING',
    'PATIENT_NONCOMPLIANCE',
    'STAFF_COORDINATION',
    'OTHER'
  ));
