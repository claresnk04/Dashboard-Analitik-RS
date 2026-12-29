-- 010_add_discharge_tracker.sql
-- Modul inti: Discharge Readiness & Barrier Tracker (non-PII)

-- 1. Tabel target pemulangan & checklist kesiapan
CREATE TABLE IF NOT EXISTS public.discharge_targets (
  id_target BIGSERIAL PRIMARY KEY,
  episode_code VARCHAR(64) NOT NULL, -- Non-PII (tanpa nama / No. RM)
  target_date DATE NOT NULL,
  id_poli BIGINT REFERENCES public.unit_poli(id_poli),

  -- Status Checklist
  status_admin_bpjs VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status_admin_bpjs IN ('PENDING', 'READY', 'BLOCKED', 'NA')),
  status_farmasi VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status_farmasi IN ('PENDING', 'READY', 'BLOCKED', 'NA')),
  status_lab_penunjang VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status_lab_penunjang IN ('PENDING', 'READY', 'BLOCKED', 'NA')),
  status_transportasi VARCHAR(20) NOT NULL DEFAULT 'PENDING'
    CHECK (status_transportasi IN ('PENDING', 'READY', 'BLOCKED', 'NA')),

  -- Catatan Waktu (untuk pemetaan visite -> jendela pulang & turnaround time)
  doctor_visit_at TIMESTAMPTZ,
  discharge_order_at TIMESTAMPTZ,
  actual_discharge_at TIMESTAMPTZ,

  -- Metadata
  created_by BIGINT REFERENCES public.users(id_user),
  updated_by BIGINT REFERENCES public.users(id_user),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT uq_discharge_episode_date UNIQUE (episode_code, target_date)
);

CREATE INDEX IF NOT EXISTS idx_discharge_targets_date
  ON public.discharge_targets(target_date);

-- 2. Tabel hambatan pemulangan (untuk Pareto Chart)
CREATE TABLE IF NOT EXISTS public.discharge_barriers (
  id_barrier BIGSERIAL PRIMARY KEY,
  id_target BIGINT NOT NULL REFERENCES public.discharge_targets(id_target) ON DELETE CASCADE,
  category VARCHAR(50) NOT NULL CHECK (category IN (
    'CLINICAL_PENDING',
    'PHARMACY_MEDS',
    'INSURANCE_AUTH',
    'TRANSPORT_PRIVATE',
    'TRANSPORT_AMBULANCE',
    'FACILITY_BED_PENDING',
    'PATIENT_NONCOMPLIANCE',
    'STAFF_COORDINATION',
    'OTHER'
  )),
  catatan TEXT,
  reported_by BIGINT REFERENCES public.users(id_user),
  reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discharge_barriers_target
  ON public.discharge_barriers(id_target);
CREATE INDEX IF NOT EXISTS idx_discharge_barriers_category
  ON public.discharge_barriers(category);

-- 3. Tabel Audit (Append-Only)
CREATE TABLE IF NOT EXISTS public.discharge_targets_audit (
  id_audit BIGSERIAL PRIMARY KEY,
  id_target BIGINT NOT NULL,
  action VARCHAR(10) NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
  changed_by BIGINT,
  old_data JSONB,
  new_data JSONB,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Function & Trigger Audit
CREATE OR REPLACE FUNCTION public.audit_discharge_targets_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    INSERT INTO public.discharge_targets_audit (id_target, action, changed_by, new_data)
    VALUES (NEW.id_target, 'INSERT', NEW.updated_by, to_jsonb(NEW));
    RETURN NEW;
  ELSIF (TG_OP = 'UPDATE') THEN
    INSERT INTO public.discharge_targets_audit (id_target, action, changed_by, old_data, new_data)
    VALUES (NEW.id_target, 'UPDATE', NEW.updated_by, to_jsonb(OLD), to_jsonb(NEW));
    RETURN NEW;
  ELSIF (TG_OP = 'DELETE') THEN
    INSERT INTO public.discharge_targets_audit (id_target, action, changed_by, old_data)
    VALUES (OLD.id_target, 'DELETE', OLD.updated_by, to_jsonb(OLD));
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_discharge_targets_audit ON public.discharge_targets;
CREATE TRIGGER trg_discharge_targets_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.discharge_targets
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_discharge_targets_changes();