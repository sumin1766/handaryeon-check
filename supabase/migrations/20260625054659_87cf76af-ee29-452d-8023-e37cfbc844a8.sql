CREATE TABLE IF NOT EXISTS public.auth_config (
  id integer PRIMARY KEY DEFAULT 1,
  admin_password text NOT NULL,
  user_password text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT auth_config_singleton CHECK (id = 1)
);

REVOKE ALL ON public.auth_config FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.auth_config TO service_role;
ALTER TABLE public.auth_config ENABLE ROW LEVEL SECURITY;

-- No shared password seed. Provision only after the hash migrations have run.
