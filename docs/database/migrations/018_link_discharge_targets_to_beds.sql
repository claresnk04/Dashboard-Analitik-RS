-- Link discharge targets to an occupied bed row so confirmed departures
-- can release occupancy atomically.
ALTER TABLE public.discharge_targets
  ADD COLUMN IF NOT EXISTS id_tt INTEGER NULL
  REFERENCES public.tempat_tidur(id_tt);

CREATE INDEX IF NOT EXISTS idx_discharge_targets_id_tt
  ON public.discharge_targets(id_tt);

GRANT SELECT, UPDATE ON TABLE public.tempat_tidur TO dashboard_app;
