-- Add lifecycle status and resolution timestamp to discharge barriers.
ALTER TABLE public.discharge_barriers
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (status IN ('ACTIVE', 'RESOLVED'));

ALTER TABLE public.discharge_barriers
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ NULL;
