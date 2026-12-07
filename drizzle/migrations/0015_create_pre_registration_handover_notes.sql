CREATE TABLE public.pre_registration_handover_notes (
  pre_registration_id uuid PRIMARY KEY,
  original_manager_name text,
  original_manager_phone text,
  memo text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.pre_registration_handover_notes TO service_role;
ALTER TABLE public.pre_registration_handover_notes ENABLE ROW LEVEL SECURITY;