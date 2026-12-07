ALTER TABLE public.imweb_orders ADD COLUMN region text, ADD COLUMN region_fetched_at timestamptz;
CREATE FUNCTION public.commit_imweb_sync_with_region(p_season uuid,p_orders jsonb,p_links jsonb,p_time timestamptz) RETURNS void LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
 PERFORM public.commit_imweb_sync(p_season,p_orders,p_links,p_time);
 UPDATE public.imweb_orders o SET region=x.region,region_fetched_at=x.region_fetched_at
 FROM jsonb_to_recordset(p_orders) AS x(order_no text,region text,region_fetched_at timestamptz)
 WHERE o.order_no=x.order_no AND o.season_id=p_season;
END $$;
REVOKE ALL ON FUNCTION public.commit_imweb_sync_with_region(uuid,jsonb,jsonb,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.commit_imweb_sync_with_region(uuid,jsonb,jsonb,timestamptz) TO service_role;