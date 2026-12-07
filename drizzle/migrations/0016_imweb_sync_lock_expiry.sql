CREATE OR REPLACE FUNCTION public.claim_imweb_operation(p_key text, p_owner uuid)
 RETURNS boolean LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
 IF p_key = 'imweb-sync' THEN
  DELETE FROM public.imweb_operation_locks WHERE resource_key = p_key AND started_at < now() - interval '3 minutes';
 END IF;
 INSERT INTO public.imweb_operation_locks(resource_key,owner) VALUES(p_key,p_owner) ON CONFLICT DO NOTHING;
 RETURN FOUND;
END $function$;