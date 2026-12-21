-- Editorial overrides preserve the imported book, PDF and embedding metadata.
CREATE TABLE public.global_book_editorial_classifications (
  book_id uuid PRIMARY KEY REFERENCES public.global_books(id) ON DELETE CASCADE,
  regions text[] NOT NULL,
  country text,
  specialties text[] NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT editorial_regions_check CHECK (
    cardinality(regions) BETWEEN 1 AND 10
    AND array_ndims(regions) = 1
    AND array_position(regions, NULL) IS NULL
    AND regions <@ ARRAY['latin-america-caribbean','mediterranean','europe','asia','middle-east-north-africa','north-america','sub-saharan-africa','oceania','international','unclassified']::text[]
    AND ('unclassified' <> ALL(regions) OR regions = ARRAY['unclassified']::text[])
  ),
  CONSTRAINT editorial_country_check CHECK (country IS NULL OR (char_length(country) BETWEEN 1 AND 120 AND country = btrim(country))),
  CONSTRAINT editorial_specialties_check CHECK (
    cardinality(specialties) BETWEEN 0 AND 9
    AND (cardinality(specialties) = 0 OR array_ndims(specialties) = 1)
    AND array_position(specialties, NULL) IS NULL
    AND specialties <@ ARRAY['bread','pastry','sauces','meat-fish','quick','techniques','fermentation','plating','cookbooks']::text[]
  ),
  CONSTRAINT editorial_revision_check CHECK (revision > 0)
);
ALTER TABLE public.global_book_editorial_classifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.global_book_editorial_classifications FORCE ROW LEVEL SECURITY;
CREATE POLICY editorial_classification_read ON public.global_book_editorial_classifications
  FOR SELECT TO cocinacore_runtime_rls USING (true);
CREATE POLICY editorial_classification_insert ON public.global_book_editorial_classifications
  FOR INSERT TO cocinacore_runtime_rls WITH CHECK (
    revision = 1 AND EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND NOT p.requires_manual_review)
    AND EXISTS (SELECT 1 FROM public.runtime_identity_probe p)
  );
CREATE POLICY editorial_classification_update ON public.global_book_editorial_classifications
  FOR UPDATE TO cocinacore_runtime_rls USING (
    EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND NOT p.requires_manual_review)
    AND EXISTS (SELECT 1 FROM public.runtime_identity_probe p)
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND NOT p.requires_manual_review)
    AND EXISTS (SELECT 1 FROM public.runtime_identity_probe p)
  );
GRANT SELECT, INSERT ON public.global_book_editorial_classifications TO cocinacore_runtime_rls;
GRANT UPDATE (regions,country,specialties,revision,updated_at) ON public.global_book_editorial_classifications TO cocinacore_runtime_rls;
