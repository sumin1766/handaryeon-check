CREATE TABLE public.imweb_fee_paid_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no text NOT NULL REFERENCES public.imweb_orders(order_no) ON DELETE CASCADE,
  season_id uuid NOT NULL REFERENCES public.seasons(id) ON DELETE CASCADE,
  recipient_hash text NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL,
  reason text,
  message_id text
);
GRANT ALL ON public.imweb_fee_paid_attempts TO service_role;
ALTER TABLE public.imweb_fee_paid_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX imweb_fee_paid_attempts_season_time_idx ON public.imweb_fee_paid_attempts(season_id, attempted_at DESC);
CREATE INDEX imweb_fee_paid_attempts_order_idx ON public.imweb_fee_paid_attempts(order_no);