-- 021_add_discharge_barrier_resolution_note.sql
-- Tambah catatan penyelesaian, aktor penyelesai, dan tabel audit untuk discharge_barriers.

ALTER TABLE public.discharge_barriers
  ADD COLUMN IF NOT EXISTS resolution_note TEXT NULL;

ALTER TABLE public.discharge_barriers
  ADD COLUMN IF NOT EXISTS resolved_by BIGINT NULL REFERENCES public.users(id_user);

ALTER TABLE public.discharge_barriers
  DROP CONSTRAINT IF EXISTS discharge_barriers_resolution_note_length_check;
ALTER TABLE public.discharge_barriers
  ADD CONSTRAINT discharge_barriers_resolution_note_length_check
  CHECK (resolution_note IS NULL OR char_length(resolution_note) <= 500);

COMMENT ON COLUMN public.discharge_barriers.resolution_note IS
  'Catatan ringkas penyelesaian hambatan tanpa PII, maksimal 500 karakter.';

-- Tabel audit append-only untuk perubahan status/catatan discharge_barriers
CREATE TABLE IF NOT EXISTS public.discharge_barriers_audit (
  id_audit BIGSERIAL PRIMARY KEY,
  id_barrier BIGINT NOT NULL,
  id_target BIGINT NOT NULL,
  action VARCHAR(10) NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
  changed_by BIGINT,
  old_data JSONB,
  new_data JSONB,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discharge_barriers_audit_target
  ON public.discharge_barriers_audit(id_target);
CREATE INDEX IF NOT EXISTS idx_discharge_barriers_audit_barrier
  ON public.discharge_barriers_audit(id_barrier);

CREATE OR REPLACE FUNCTION public.audit_discharge_barriers_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF (TG_OP = 'INSERT') THEN
    INSERT INTO public.discharge_barriers_audit (id_barrier, id_target, action, changed_by, new_data)
    VALUES (NEW.id_barrier, NEW.id_target, 'INSERT', NEW.reported_by, to_jsonb(NEW));
    RETURN NEW;
  ELSIF (TG_OP = 'UPDATE') THEN
    INSERT INTO public.discharge_barriers_audit (id_barrier, id_target, action, changed_by, old_data, new_data)
    VALUES (
      NEW.id_barrier,
      NEW.id_target,
      'UPDATE',
      COALESCE(NEW.resolved_by, NEW.reported_by),
      to_jsonb(OLD),
      to_jsonb(NEW)
    );
    RETURN NEW;
  ELSIF (TG_OP = 'DELETE') THEN
    INSERT INTO public.discharge_barriers_audit (id_barrier, id_target, action, changed_by, old_data)
    VALUES (
      OLD.id_barrier,
      OLD.id_target,
      'DELETE',
      COALESCE(OLD.resolved_by, OLD.reported_by),
      to_jsonb(OLD)
    );
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_discharge_barriers_audit ON public.discharge_barriers;
CREATE TRIGGER trg_discharge_barriers_audit
  AFTER INSERT OR UPDATE OR DELETE ON public.discharge_barriers
  FOR EACH ROW
  EXECUTE FUNCTION public.audit_discharge_barriers_changes();

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dashboard_audit_owner') THEN
    CREATE ROLE dashboard_audit_owner NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
END $$;

DO $$
DECLARE
  function_owner TEXT;
  is_security_definer BOOLEAN;
BEGIN
  SELECT
    pg_get_userbyid(p.proowner),
    p.prosecdef
  INTO function_owner, is_security_definer
  FROM pg_proc p
  INNER JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'audit_discharge_barriers_changes'
    AND pg_get_function_identity_arguments(p.oid) = '';

  IF function_owner IS NULL THEN
    RAISE EXCEPTION 'Function public.audit_discharge_barriers_changes() tidak ditemukan.';
  ELSIF function_owner = current_user THEN
    ALTER FUNCTION public.audit_discharge_barriers_changes()
      SECURITY DEFINER SET search_path = public, pg_temp;
    ALTER FUNCTION public.audit_discharge_barriers_changes()
      OWNER TO dashboard_audit_owner;
  ELSIF function_owner = 'dashboard_audit_owner' AND is_security_definer THEN
    NULL;
  ELSE
    RAISE EXCEPTION
      'Function public.audit_discharge_barriers_changes() dimiliki oleh % dan belum siap diproteksi.',
      function_owner;
  END IF;
END $$;

REVOKE ALL ON public.discharge_barriers_audit FROM dashboard_app, PUBLIC;
GRANT SELECT ON public.discharge_barriers_audit TO dashboard_app;
REVOKE ALL ON SEQUENCE public.discharge_barriers_audit_id_audit_seq
FROM dashboard_app, PUBLIC;

DO $$
DECLARE
  object_owner TEXT;
BEGIN
  SELECT pg_get_userbyid(c.relowner)
  INTO object_owner
  FROM pg_class c
  INNER JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'discharge_barriers_audit';

  IF object_owner = current_user THEN
    ALTER TABLE public.discharge_barriers_audit OWNER TO dashboard_audit_owner;
  ELSIF object_owner <> 'dashboard_audit_owner' THEN
    RAISE EXCEPTION
      'Tabel public.discharge_barriers_audit dimiliki oleh % dan tidak dapat dipindahkan oleh %.',
      object_owner, current_user;
  END IF;

  SELECT pg_get_userbyid(c.relowner)
  INTO object_owner
  FROM pg_class c
  INNER JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname = 'discharge_barriers_audit_id_audit_seq';

  IF object_owner = current_user THEN
    ALTER SEQUENCE public.discharge_barriers_audit_id_audit_seq OWNER TO dashboard_audit_owner;
  ELSIF object_owner <> 'dashboard_audit_owner' THEN
    RAISE EXCEPTION
      'Sequence public.discharge_barriers_audit_id_audit_seq dimiliki oleh % dan tidak dapat dipindahkan oleh %.',
      object_owner, current_user;
  END IF;
END $$;
