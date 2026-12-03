CREATE OR REPLACE FUNCTION public.trash_single_registration(p_season uuid, p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  r pre_registrations%ROWTYPE;
  c churches%ROWTYPE;
  v_unknown text;
  v_people int;
  v_snap jsonb;
BEGIN
  SELECT * INTO r FROM pre_registrations WHERE id = p_id AND season_id = p_season FOR UPDATE;
  IF NOT FOUND OR r.church_id IS NULL THEN RAISE EXCEPTION 'registration not confirmed'; END IF;
  SELECT * INTO c FROM churches WHERE id = r.church_id AND season_id = p_season FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'church not found'; END IF;
  -- 지원하지 않는 참조가 있으면 중단
  SELECT string_agg(conrelid::regclass::text || '.' || conname, ', ') INTO v_unknown
  FROM pg_constraint WHERE contype = 'f'
    AND confrelid IN ('public.pre_registrations'::regclass, 'public.people'::regclass)
    AND conname NOT IN ('people_pre_registration_id_fkey','pre_registration_members_pre_registration_id_fkey',
      'pre_registration_members_person_id_fkey','pre_registration_changes_pre_registration_id_fkey',
      'churches_primary_pre_registration_id_fkey');
  IF v_unknown IS NOT NULL THEN RAISE EXCEPTION 'unsupported references: %', v_unknown; END IF;
  IF NOT EXISTS (SELECT 1 FROM pre_registrations WHERE church_id = c.id AND id <> r.id)
     AND NOT EXISTS (SELECT 1 FROM people WHERE church_id = c.id AND pre_registration_id IS NULL) THEN
    RETURN jsonb_build_object('mode', 'church');
  END IF;
  SELECT count(*) INTO v_people FROM people WHERE pre_registration_id = r.id;
  v_snap := jsonb_build_object(
    'kind', 'single', 'church_id', c.id, 'was_primary', c.primary_pre_registration_id = r.id,
    'registration', to_jsonb(r),
    'members', COALESCE((SELECT jsonb_agg(to_jsonb(m)) FROM pre_registration_members m WHERE m.pre_registration_id = r.id), '[]'),
    'people', COALESCE((SELECT jsonb_agg(to_jsonb(p)) FROM people p WHERE p.pre_registration_id = r.id), '[]'),
    'changes', COALESCE((SELECT jsonb_agg(to_jsonb(x)) FROM pre_registration_changes x WHERE x.pre_registration_id = r.id), '[]'),
    'notification', (SELECT to_jsonb(n) FROM pre_registration_notifications n WHERE n.pre_registration_id = r.id),
    'notification_attempts', COALESCE((SELECT jsonb_agg(to_jsonb(a)) FROM pre_registration_notification_attempts a WHERE a.pre_registration_id = r.id), '[]'),
    'imweb_links', COALESCE((SELECT jsonb_agg(to_jsonb(l)) FROM imweb_order_links l WHERE l.pre_registration_id = r.id), '[]'),
    'auto_payments', COALESCE((SELECT jsonb_agg(to_jsonb(a)) FROM imweb_auto_payment_log a WHERE a.pre_registration_id = r.id), '[]'));
  IF v_snap IS NULL OR v_snap->'registration' IS NULL THEN RAISE EXCEPTION 'snapshot failed'; END IF;
  INSERT INTO registration_trash(season_id, original_status, church_name, manager_name, head_count, snapshot)
  VALUES (p_season, 'single', r.church_name, r.manager_name, v_people, v_snap);
  IF c.primary_pre_registration_id = r.id THEN
    UPDATE churches SET primary_pre_registration_id = NULL WHERE id = c.id;
  END IF;
  DELETE FROM imweb_auto_payment_log WHERE pre_registration_id = r.id;
  DELETE FROM imweb_order_links WHERE pre_registration_id = r.id;
  DELETE FROM pre_registration_notification_attempts WHERE pre_registration_id = r.id;
  DELETE FROM pre_registration_notifications WHERE pre_registration_id = r.id;
  DELETE FROM pre_registration_changes WHERE pre_registration_id = r.id;
  DELETE FROM pre_registration_members WHERE pre_registration_id = r.id;
  DELETE FROM people WHERE pre_registration_id = r.id;
  DELETE FROM pre_registrations WHERE id = r.id;
  RETURN jsonb_build_object('mode', 'single', 'church_id', c.id, 'people', v_people);
END $$;

CREATE OR REPLACE FUNCTION public.restore_single_registration(p_season uuid, p_trash uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  t registration_trash%ROWTYPE;
  s jsonb;
  v_church uuid;
  v_id uuid;
BEGIN
  SELECT * INTO t FROM registration_trash WHERE id = p_trash AND season_id = p_season FOR UPDATE;
  IF NOT FOUND OR t.original_status <> 'single' THEN RAISE EXCEPTION 'trash item not found'; END IF;
  s := t.snapshot;
  v_church := (s->>'church_id')::uuid;
  v_id := (s->'registration'->>'id')::uuid;
  PERFORM 1 FROM churches WHERE id = v_church AND season_id = p_season FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'church missing'; END IF;
  IF EXISTS (SELECT 1 FROM pre_registrations WHERE id = v_id) THEN RAISE EXCEPTION 'already restored'; END IF;
  INSERT INTO pre_registrations SELECT * FROM jsonb_populate_record(NULL::pre_registrations, s->'registration');
  INSERT INTO people SELECT * FROM jsonb_populate_recordset(NULL::people, s->'people');
  INSERT INTO pre_registration_members SELECT * FROM jsonb_populate_recordset(NULL::pre_registration_members, s->'members');
  INSERT INTO pre_registration_changes SELECT * FROM jsonb_populate_recordset(NULL::pre_registration_changes, s->'changes');
  IF jsonb_typeof(s->'notification') = 'object' THEN
    INSERT INTO pre_registration_notifications SELECT * FROM jsonb_populate_record(NULL::pre_registration_notifications, s->'notification');
  END IF;
  INSERT INTO pre_registration_notification_attempts SELECT * FROM jsonb_populate_recordset(NULL::pre_registration_notification_attempts, s->'notification_attempts');
  INSERT INTO imweb_order_links SELECT * FROM jsonb_populate_recordset(NULL::imweb_order_links, s->'imweb_links')
    ON CONFLICT DO NOTHING;
  INSERT INTO imweb_auto_payment_log SELECT * FROM jsonb_populate_recordset(NULL::imweb_auto_payment_log, s->'auto_payments');
  IF (s->>'was_primary')::boolean THEN
    UPDATE churches SET primary_pre_registration_id = v_id WHERE id = v_church AND primary_pre_registration_id IS NULL;
  END IF;
  DELETE FROM registration_trash WHERE id = t.id;
  RETURN jsonb_build_object('id', v_id, 'church_id', v_church);
END $$;

REVOKE ALL ON FUNCTION public.trash_single_registration(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.trash_single_registration(uuid, uuid) TO service_role;
REVOKE ALL ON FUNCTION public.restore_single_registration(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_single_registration(uuid, uuid) TO service_role;