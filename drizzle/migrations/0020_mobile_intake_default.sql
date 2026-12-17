ALTER TABLE public.app_settings
  ADD COLUMN IF NOT EXISTS mobile_intake_default text NOT NULL DEFAULT 'pre'
  CHECK (mobile_intake_default IN ('pre', 'onsite'));