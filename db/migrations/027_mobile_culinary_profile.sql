-- Independent mobile profile sections. Legacy profile data remains intact.
ALTER TABLE public.user_culinary_profiles
  ADD COLUMN mobile_sections jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD CONSTRAINT user_culinary_profiles_mobile_sections_check CHECK (
    jsonb_typeof(mobile_sections) = 'object'
    AND octet_length(mobile_sections::text) <= 32768
    AND mobile_sections - ARRAY['household','safety','tastes','kitchen','time','goals']::text[] = '{}'::jsonb
  );

GRANT UPDATE (mobile_sections) ON public.user_culinary_profiles TO cocinacore_runtime_rls;
