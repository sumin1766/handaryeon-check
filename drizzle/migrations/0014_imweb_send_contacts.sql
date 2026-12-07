CREATE TABLE public.imweb_send_contacts (
  order_no text PRIMARY KEY REFERENCES public.imweb_orders(order_no) ON DELETE CASCADE,
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  phone text NOT NULL CHECK (phone ~ '^010[0-9]{8}$'),
  manager_name text CHECK (manager_name IS NULL OR char_length(manager_name) BETWEEN 1 AND 40),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.imweb_send_contacts TO service_role;
ALTER TABLE public.imweb_send_contacts ENABLE ROW LEVEL SECURITY;