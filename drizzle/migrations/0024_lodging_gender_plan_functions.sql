-- Additive, server-only guarded update. No data writes on migration.
-- All floor rules and the exact recommendation are recomputed in the authenticated
-- server before calling this procedure. Here recheck the entire room/occupancy
-- snapshot under locks, so any intervening occupant arrival or room change aborts.
CREATE FUNCTION public.lodging_gender_plan_ready() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$ SELECT true $$;
CREATE FUNCTION public.apply_lodging_gender_plan(p_season uuid,p_rooms jsonb,p_changes jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' SET lock_timeout = '3s' AS $$
DECLARE snapshot jsonb; submitted jsonb; affected integer;
BEGIN
  LOCK TABLE public.seasons, public.lodgings, public.people IN SHARE ROW EXCLUSIVE MODE;
  IF p_season IS DISTINCT FROM (SELECT id FROM public.seasons WHERE is_active = true
      AND (end_date IS NULL OR end_date >= (now() AT TIME ZONE 'Asia/Seoul')::date)
      ORDER BY created_at DESC LIMIT 1) THEN
    RAISE EXCEPTION 'Season changed or ended' USING ERRCODE='40001';
  END IF;
  IF jsonb_typeof(p_rooms) IS DISTINCT FROM 'array' OR jsonb_typeof(p_changes) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_changes)=0 THEN RAISE EXCEPTION 'Invalid plan'; END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id',l.id,'name',l.name,'building',l.building,'floor',l.floor,
    'capacity',l.capacity,'active',l.active,'gender',l.gender,
    'occupiedMale', coalesce(p.m,0),'occupiedFemale',coalesce(p.f,0),'occupiedUnknown',coalesce(p.u,0)
  ) ORDER BY l.id),'[]'::jsonb) INTO snapshot
  FROM public.lodgings l LEFT JOIN LATERAL (
    SELECT count(*) FILTER (WHERE gender='M') m,count(*) FILTER (WHERE gender='F') f,
       count(*) FILTER (WHERE gender IS NULL OR gender NOT IN ('M','F')) u
    FROM public.people WHERE lodging_id=l.id
  ) p ON true WHERE l.season_id=p_season;
  SELECT coalesce(jsonb_agg(v ORDER BY (v->>'id')::uuid),'[]'::jsonb) INTO submitted FROM jsonb_array_elements(p_rooms) v;
  IF snapshot IS DISTINCT FROM submitted THEN RAISE EXCEPTION 'Stale snapshot' USING ERRCODE='40001'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_changes) c LEFT JOIN public.lodgings l
    ON l.id=(c->>'roomId')::uuid AND l.season_id=p_season
    WHERE l.id IS NULL OR l.active IS DISTINCT FROM true OR c->>'gender' IS NULL
      OR c->>'gender' NOT IN ('M','F') OR l.gender IS NOT DISTINCT FROM c->>'gender'
      OR EXISTS (SELECT 1 FROM public.people p WHERE p.lodging_id=l.id AND p.gender IS DISTINCT FROM c->>'gender'))
    OR (SELECT count(DISTINCT c->>'roomId') FROM jsonb_array_elements(p_changes) c)<>jsonb_array_length(p_changes)
  THEN RAISE EXCEPTION 'Unsafe room or occupant change' USING ERRCODE='40001'; END IF;
  UPDATE public.lodgings l SET gender=c->>'gender'
    FROM jsonb_array_elements(p_changes) c WHERE l.id=(c->>'roomId')::uuid AND l.season_id=p_season AND l.active;
  GET DIAGNOSTICS affected=ROW_COUNT;
  IF affected<>jsonb_array_length(p_changes) THEN RAISE EXCEPTION 'Incomplete update'; END IF;
  RETURN affected;
END;
$$;
REVOKE ALL ON FUNCTION public.lodging_gender_plan_ready() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.apply_lodging_gender_plan(uuid,jsonb,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.lodging_gender_plan_ready() TO service_role;
GRANT EXECUTE ON FUNCTION public.apply_lodging_gender_plan(uuid,jsonb,jsonb) TO service_role;