CREATE TABLE public.pre_registration_cancellations (
  pre_registration_id uuid PRIMARY KEY,
  season_id uuid NOT NULL,
  original_status text NOT NULL,
  original_church_id uuid,
  snapshot jsonb NOT NULL,
  excluded_at timestamptz NOT NULL DEFAULT now(),
  restored_at timestamptz,
  restored_order_state text
);
GRANT ALL ON public.pre_registration_cancellations TO service_role;
ALTER TABLE public.pre_registration_cancellations ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.archive_homepage_cancellation(p_season uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r pre_registrations%ROWTYPE;
  c churches%ROWTYPE;
  a pre_registration_cancellations%ROWTYPE;
  v_orders int;
  v_cancelled int;
  v_state text;
  v_people int;
  v_remove_church boolean := false;
  v_snap jsonb;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM seasons WHERE id = p_season AND is_active) THEN
    RAISE EXCEPTION 'active season required';
  END IF;
  SELECT * INTO r FROM pre_registrations WHERE id = p_id AND season_id = p_season FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'registration not found'; END IF;

  SELECT count(*), count(*) FILTER (WHERE o.status = 'CANCEL'),
    COALESCE(string_agg(o.order_no || ':' || o.status, ',' ORDER BY o.order_no), '')
    INTO v_orders, v_cancelled, v_state
  FROM imweb_order_links l
  JOIN imweb_orders o ON o.order_no = l.order_no AND o.season_id = p_season
  WHERE l.pre_registration_id = r.id;
  IF v_orders = 0 OR v_cancelled <> v_orders THEN
    RETURN jsonb_build_object('archived', false, 'reason', 'not_all_cancelled');
  END IF;

  SELECT * INTO a FROM pre_registration_cancellations WHERE pre_registration_id = r.id FOR UPDATE;
  IF FOUND AND a.restored_at IS NULL THEN
    RETURN jsonb_build_object('archived', false, 'reason', 'already_archived');
  END IF;
  IF FOUND AND a.restored_order_state = v_state THEN
    RETURN jsonb_build_object('archived', false, 'reason', 'restored_order_unchanged');
  END IF;

  IF r.church_id IS NOT NULL THEN
    SELECT * INTO c FROM churches WHERE id = r.church_id AND season_id = p_season FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'church not found'; END IF;
    IF c.is_checked_in THEN
      RETURN jsonb_build_object('archived', false, 'reason', 'checked_in');
    END IF;
    v_remove_church := NOT EXISTS (SELECT 1 FROM pre_registrations WHERE church_id = c.id AND id <> r.id)
      AND NOT EXISTS (SELECT 1 FROM people WHERE church_id = c.id AND (pre_registration_id IS NULL OR pre_registration_id <> r.id));
  ELSIF r.status IN ('applied', 'needs_review') THEN
    RAISE EXCEPTION 'confirmed registration church missing';
  END IF;

  SELECT count(*) INTO v_people FROM people WHERE pre_registration_id = r.id;
  v_snap := jsonb_build_object(
    'people', COALESCE((SELECT jsonb_agg(to_jsonb(p)) FROM people p WHERE p.pre_registration_id = r.id), '[]'::jsonb),
    'member_people', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', m.id, 'person_id', m.person_id))
      FROM pre_registration_members m WHERE m.pre_registration_id = r.id AND m.person_id IS NOT NULL), '[]'::jsonb),
    'church', CASE WHEN v_remove_church THEN to_jsonb(c) ELSE NULL END,
    'payments', CASE WHEN v_remove_church THEN COALESCE((SELECT jsonb_agg(to_jsonb(p)) FROM church_payments p
      WHERE p.church_id = c.id AND p.season_id = p_season), '[]'::jsonb) ELSE '[]'::jsonb END
  );
  IF v_snap IS NULL OR v_snap->'people' IS NULL OR v_snap->'member_people' IS NULL
     OR (v_remove_church AND (v_snap->'church' IS NULL OR v_snap->'payments' IS NULL)) THEN
    RAISE EXCEPTION 'snapshot failed';
  END IF;

  INSERT INTO pre_registration_cancellations(
    pre_registration_id, season_id, original_status, original_church_id, snapshot, excluded_at, restored_at, restored_order_state
  ) VALUES (r.id, p_season, r.status, r.church_id, v_snap, now(), NULL, NULL)
  ON CONFLICT (pre_registration_id) DO UPDATE SET
    season_id = EXCLUDED.season_id, original_status = EXCLUDED.original_status,
    original_church_id = EXCLUDED.original_church_id, snapshot = EXCLUDED.snapshot,
    excluded_at = EXCLUDED.excluded_at, restored_at = NULL, restored_order_state = NULL;

  UPDATE pre_registrations SET status = 'homepage_cancelled' WHERE id = r.id;
  DELETE FROM people WHERE pre_registration_id = r.id;
  IF v_remove_church THEN DELETE FROM churches WHERE id = c.id; END IF;

  RETURN jsonb_build_object('archived', true, 'people', v_people,
    'church_id', r.church_id, 'removed_church', v_remove_church);
END $$;

CREATE OR REPLACE FUNCTION public.restore_homepage_cancellation(p_season uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r pre_registrations%ROWTYPE;
  a pre_registration_cancellations%ROWTYPE;
  c churches%ROWTYPE;
  v_state text;
  v_people int;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM seasons WHERE id = p_season AND is_active) THEN
    RAISE EXCEPTION 'active season required';
  END IF;
  SELECT * INTO a FROM pre_registration_cancellations
    WHERE pre_registration_id = p_id AND season_id = p_season FOR UPDATE;
  IF NOT FOUND OR a.restored_at IS NOT NULL THEN RAISE EXCEPTION 'active cancellation archive not found'; END IF;
  SELECT * INTO r FROM pre_registrations WHERE id = p_id AND season_id = p_season FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'registration not found'; END IF;

  SELECT COALESCE(string_agg(o.order_no || ':' || o.status, ',' ORDER BY o.order_no), '') INTO v_state
  FROM imweb_order_links l JOIN imweb_orders o ON o.order_no = l.order_no AND o.season_id = p_season
  WHERE l.pre_registration_id = r.id;

  IF a.original_church_id IS NOT NULL THEN
    SELECT * INTO c FROM churches WHERE id = a.original_church_id AND season_id = p_season FOR UPDATE;
    IF NOT FOUND THEN
      IF jsonb_typeof(a.snapshot->'church') IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'church snapshot missing'; END IF;
      INSERT INTO churches SELECT * FROM jsonb_populate_record(NULL::churches, a.snapshot->'church');
      INSERT INTO church_payments SELECT * FROM jsonb_populate_recordset(NULL::church_payments, a.snapshot->'payments');
    END IF;
  END IF;

  UPDATE pre_registrations SET status = a.original_status, church_id = a.original_church_id WHERE id = r.id;
  INSERT INTO people SELECT * FROM jsonb_populate_recordset(NULL::people, a.snapshot->'people');
  UPDATE pre_registration_members m SET person_id = x.person_id
  FROM jsonb_to_recordset(a.snapshot->'member_people') AS x(id uuid, person_id uuid)
  WHERE m.id = x.id AND m.pre_registration_id = r.id;

  SELECT count(*) INTO v_people FROM people WHERE pre_registration_id = r.id;
  UPDATE pre_registration_cancellations SET restored_at = now(), restored_order_state = v_state
  WHERE pre_registration_id = r.id;
  RETURN jsonb_build_object('restored', true, 'people', v_people, 'church_id', a.original_church_id);
END $$;

REVOKE ALL ON FUNCTION public.archive_homepage_cancellation(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.archive_homepage_cancellation(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.restore_homepage_cancellation(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_homepage_cancellation(uuid, uuid) TO service_role;