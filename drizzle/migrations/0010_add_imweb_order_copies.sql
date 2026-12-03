CREATE TABLE public.imweb_orders (
 order_no text PRIMARY KEY, season_id uuid NOT NULL REFERENCES public.seasons(id), order_time timestamptz NOT NULL,
 status text NOT NULL, pay_type text NOT NULL, payment_time timestamptz, total_price integer NOT NULL DEFAULT 0,
 prod_no integer[] NOT NULL, quantity integer NOT NULL DEFAULT 0, church_name text NOT NULL DEFAULT '', denomination text NOT NULL DEFAULT '',
 manager_name text NOT NULL DEFAULT '', manager_phone text NOT NULL DEFAULT '', synced_at timestamptz NOT NULL
);
GRANT ALL ON public.imweb_orders TO service_role;
ALTER TABLE public.imweb_orders ENABLE ROW LEVEL SECURITY;
CREATE INDEX imweb_orders_season_time_idx ON public.imweb_orders(season_id, order_time DESC);
CREATE TABLE public.imweb_order_links (
 order_no text PRIMARY KEY REFERENCES public.imweb_orders(order_no), pre_registration_id uuid, manual boolean NOT NULL DEFAULT false, updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.imweb_order_links TO service_role;
ALTER TABLE public.imweb_order_links ENABLE ROW LEVEL SECURITY;
CREATE INDEX imweb_order_links_registration_idx ON public.imweb_order_links(pre_registration_id);
CREATE TABLE public.imweb_sync_state (season_id uuid PRIMARY KEY REFERENCES public.seasons(id), synced_at timestamptz);
GRANT ALL ON public.imweb_sync_state TO service_role;
ALTER TABLE public.imweb_sync_state ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.imweb_roster_config (id integer PRIMARY KEY DEFAULT 1, template_approved boolean NOT NULL DEFAULT false);
GRANT ALL ON public.imweb_roster_config TO service_role;
ALTER TABLE public.imweb_roster_config ENABLE ROW LEVEL SECURITY;
INSERT INTO public.imweb_roster_config(id,template_approved) VALUES(1,false);
CREATE TABLE public.imweb_operation_locks(resource_key text PRIMARY KEY, owner uuid NOT NULL, started_at timestamptz NOT NULL DEFAULT now());
GRANT ALL ON public.imweb_operation_locks TO service_role;
ALTER TABLE public.imweb_operation_locks ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.imweb_roster_attempts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_no text NOT NULL REFERENCES public.imweb_orders(order_no), season_id uuid NOT NULL,
 recipient_hash text NOT NULL, attempted_at timestamptz NOT NULL DEFAULT now(), status text NOT NULL, reason text, message_id text
);
GRANT ALL ON public.imweb_roster_attempts TO service_role;
ALTER TABLE public.imweb_roster_attempts ENABLE ROW LEVEL SECURITY;
CREATE INDEX imweb_roster_attempts_season_time_idx ON public.imweb_roster_attempts(season_id, attempted_at DESC);
CREATE INDEX imweb_roster_attempts_order_idx ON public.imweb_roster_attempts(order_no);
CREATE TABLE public.imweb_auto_payment_log (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), pre_registration_id uuid NOT NULL, season_id uuid NOT NULL, paid_at timestamptz NOT NULL DEFAULT now(), amount integer NOT NULL);
GRANT ALL ON public.imweb_auto_payment_log TO service_role;
ALTER TABLE public.imweb_auto_payment_log ENABLE ROW LEVEL SECURITY;
CREATE INDEX imweb_auto_payment_registration_idx ON public.imweb_auto_payment_log(pre_registration_id);
CREATE INDEX imweb_auto_payment_season_idx ON public.imweb_auto_payment_log(season_id);
CREATE FUNCTION public.claim_imweb_operation(p_key text,p_owner uuid) RETURNS boolean LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 INSERT INTO public.imweb_operation_locks(resource_key,owner) VALUES(p_key,p_owner) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $$;
REVOKE ALL ON FUNCTION public.claim_imweb_operation(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_imweb_operation(text,uuid) TO service_role;
CREATE FUNCTION public.release_imweb_operation(p_key text,p_owner uuid) RETURNS void LANGUAGE sql SET search_path=public AS $$
 DELETE FROM public.imweb_operation_locks WHERE resource_key=p_key AND owner=p_owner;
$$;
REVOKE ALL ON FUNCTION public.release_imweb_operation(text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.release_imweb_operation(text,uuid) TO service_role;
CREATE FUNCTION public.commit_imweb_sync(p_season uuid,p_orders jsonb,p_links jsonb,p_time timestamptz) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.seasons WHERE id=p_season AND is_active) THEN RAISE EXCEPTION 'ACTIVE_SEASON_CHANGED'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_populate_recordset(NULL::public.imweb_orders,p_orders) j JOIN public.imweb_orders o USING(order_no) WHERE o.season_id<>p_season) THEN RAISE EXCEPTION 'ORDER_SEASON_CONFLICT'; END IF;
 INSERT INTO public.imweb_orders SELECT * FROM jsonb_populate_recordset(NULL::public.imweb_orders,p_orders)
 ON CONFLICT(order_no) DO UPDATE SET status=EXCLUDED.status,pay_type=EXCLUDED.pay_type,payment_time=EXCLUDED.payment_time,total_price=EXCLUDED.total_price,prod_no=EXCLUDED.prod_no,quantity=EXCLUDED.quantity,church_name=EXCLUDED.church_name,denomination=EXCLUDED.denomination,manager_name=EXCLUDED.manager_name,manager_phone=EXCLUDED.manager_phone,synced_at=EXCLUDED.synced_at;
 INSERT INTO public.imweb_order_links(order_no,pre_registration_id,manual)
 SELECT order_no,pre_registration_id,false FROM jsonb_to_recordset(p_links) AS x(order_no text,pre_registration_id uuid)
 ON CONFLICT(order_no) DO UPDATE SET pre_registration_id=EXCLUDED.pre_registration_id,updated_at=now() WHERE NOT imweb_order_links.manual;
 INSERT INTO public.imweb_sync_state(season_id,synced_at) VALUES(p_season,p_time) ON CONFLICT(season_id) DO UPDATE SET synced_at=EXCLUDED.synced_at;
END $$;
REVOKE ALL ON FUNCTION public.commit_imweb_sync(uuid,jsonb,jsonb,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_imweb_sync(uuid,jsonb,jsonb,timestamptz) TO service_role;