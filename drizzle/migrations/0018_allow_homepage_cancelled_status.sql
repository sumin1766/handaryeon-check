ALTER TABLE public.pre_registrations DROP CONSTRAINT pre_registrations_status_check;
ALTER TABLE public.pre_registrations ADD CONSTRAINT pre_registrations_status_check
  CHECK (status = ANY (ARRAY['submitted'::text, 'applied'::text, 'needs_review'::text, 'homepage_cancelled'::text]));