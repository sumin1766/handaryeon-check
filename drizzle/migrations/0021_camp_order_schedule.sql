CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE SCHEMA IF NOT EXISTS camp_internal;
REVOKE ALL ON SCHEMA camp_internal FROM PUBLIC,anon,authenticated;
CREATE TABLE camp_internal.order_tick (
 id boolean PRIMARY KEY DEFAULT true CHECK(id),
 season uuid NOT NULL,
 ticket uuid, expires timestamptz, request_id bigint,
 last_status timestamptz, last_full timestamptz, failures int NOT NULL DEFAULT 0,
 retry_after timestamptz
);
REVOKE ALL ON camp_internal.order_tick FROM PUBLIC,anon,authenticated;
INSERT INTO camp_internal.order_tick(season)
SELECT s.id FROM public.seasons s JOIN public.imweb_sync_state st ON st.season_id=s.id
WHERE s.is_active ORDER BY s.created_at DESC LIMIT 1;
GRANT USAGE ON SCHEMA camp_internal TO service_role;
GRANT SELECT, UPDATE ON camp_internal.order_tick TO service_role;
CREATE FUNCTION public.consume_camp_tick(p_ticket uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 UPDATE camp_internal.order_tick SET ticket=NULL WHERE ticket=p_ticket AND expires>now()
 RETURNING jsonb_build_object('season',season,'kind',CASE WHEN last_full IS NULL OR last_full<=now()-interval '285 seconds' THEN 'full' WHEN last_status IS NULL OR last_status<=now()-interval '55 seconds' THEN 'status' ELSE 'recent' END)
$$;
REVOKE ALL ON FUNCTION public.consume_camp_tick(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.consume_camp_tick(uuid) TO service_role;
CREATE FUNCTION camp_internal.run_order_tick() RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE j camp_internal.order_tick; t uuid:=gen_random_uuid(); rid bigint; code int; result text; sent timestamptz;
BEGIN
 SELECT * INTO j FROM camp_internal.order_tick WHERE id FOR UPDATE;
 IF NOT FOUND OR j.retry_after>now() OR NOT EXISTS(SELECT 1 FROM public.seasons WHERE id=j.season AND is_active) THEN RETURN; END IF;
 IF j.request_id IS NOT NULL THEN
   SELECT status_code,content INTO code,result FROM net._http_response WHERE id=j.request_id;
   sent:=j.expires-interval '25 seconds';
   IF NOT FOUND AND sent>now()-interval '155 seconds' THEN RETURN; END IF;
   IF code IS DISTINCT FROM 200 OR result IS NULL OR result NOT IN ('busy','updated','unchanged') THEN
     UPDATE camp_internal.order_tick SET failures=least(5,failures+1), request_id=NULL,ticket=NULL,
       retry_after=now()+make_interval(secs=>least(600,30*(1<<failures))) WHERE id;
     RETURN;
   END IF;
   IF result<>'busy' THEN
     UPDATE camp_internal.order_tick SET failures=0,
       last_status=CASE WHEN last_status IS NULL OR last_status<=sent-interval '55 seconds' OR last_full IS NULL OR last_full<=sent-interval '285 seconds' THEN sent ELSE last_status END,
       last_full=CASE WHEN last_full IS NULL OR last_full<=sent-interval '285 seconds' THEN sent ELSE last_full END WHERE id;
   END IF;
 END IF;
 SELECT net.http_post(url:='https://www.handaryeoncamp.space/api/imweb-tick',body:='{}'::jsonb,headers:=jsonb_build_object('Content-Type','application/json','x-camp-tick',t),timeout_milliseconds:=145000) INTO rid;
 UPDATE camp_internal.order_tick SET ticket=t,expires=now()+interval '25 seconds',request_id=rid WHERE id;
END $$;
REVOKE ALL ON FUNCTION camp_internal.run_order_tick() FROM PUBLIC,anon,authenticated;
SELECT cron.schedule('camp-imweb-orders-v1','30 seconds','SELECT camp_internal.run_order_tick()');
