-- Disposable PostgreSQL fixture. All fixture data and privilege probes roll back.
BEGIN;
DO $test$
DECLARE before_count bigint; home uuid; platform_only uuid; empty_home uuid; pro uuid; owner_id uuid;
BEGIN
  IF (SELECT available FROM public.owner_metrics_rls_guard) IS DISTINCT FROM true THEN
    RAISE EXCEPTION '037 initial guard unavailable';
  END IF;
  SELECT tenants INTO before_count FROM public.owner_global_metrics;
  INSERT INTO public.tenants(name,tenant_type,trial_started_at,trial_ends_at)
    VALUES ('037 mixed client home','home',now()-interval '1 day',now()+interval '1 day') RETURNING id INTO home;
  INSERT INTO public.tenants(name,tenant_type) VALUES ('037 platform only','home') RETURNING id INTO platform_only;
  INSERT INTO public.tenants(name,tenant_type) VALUES ('037 empty home','home') RETURNING id INTO empty_home;
  INSERT INTO public.tenants(name,tenant_type) VALUES ('037 professional','professional') RETURNING id INTO pro;
  INSERT INTO public.users(email,password_hash,tenant_id) VALUES ('037-admin@example.test','fixture',platform_only) RETURNING id INTO owner_id;
  INSERT INTO public.platform_owners(user_id,requires_manual_review) VALUES(owner_id,false);
  INSERT INTO public.users(email,password_hash,tenant_id) VALUES ('037-admin-mixed@example.test','fixture',home) RETURNING id INTO owner_id;
  INSERT INTO public.platform_owners(user_id,requires_manual_review) VALUES(owner_id,true);
  INSERT INTO public.users(email,password_hash,tenant_id) VALUES
    ('037-client-a@example.test','fixture',home),('037-client-b@example.test','fixture',home),
    ('037-pro@example.test','fixture',pro);
  IF (SELECT count(*) FROM public.owner_household_directory WHERE household_id IN (home,platform_only,empty_home,pro)) <> 1
     OR (SELECT customer_count FROM public.owner_household_directory WHERE household_id=home) IS DISTINCT FROM 2::bigint
     OR (SELECT household_name FROM public.owner_household_directory WHERE household_id=home) IS DISTINCT FROM '037 mixed client home'
     OR (SELECT tenants FROM public.owner_global_metrics) IS DISTINCT FROM before_count+1
     OR (SELECT count(*) FROM public.owner_household_directory) IS DISTINCT FROM before_count+1
  THEN RAISE EXCEPTION '037 incompatible household/customer semantics'; END IF;
  IF has_any_column_privilege('cocinacore_owner_metrics','public.tenants','SELECT')
     OR has_any_column_privilege('cocinacore_owner_metrics','public.users','SELECT')
     OR has_any_column_privilege('cocinacore_runtime_rls','public.owner_household_directory','SELECT')
     OR has_any_column_privilege('cocinacore_auth','public.owner_household_directory','SELECT')
     OR has_any_column_privilege('cocinacore_global_writer','public.owner_household_directory','SELECT')
     OR has_column_privilege('cocinacore_metrics_view_owner','public.users','email','SELECT')
     OR has_table_privilege('cocinacore_owner_metrics','public.owner_household_directory','INSERT,UPDATE,DELETE')
  THEN RAISE EXCEPTION '037 forbidden directory access'; END IF;
END
$test$;
SET LOCAL ROLE cocinacore_owner_metrics;
DO $test$
BEGIN
  IF (SELECT count(*) FROM public.owner_household_directory WHERE household_name='037 mixed client home') <> 1
     OR (SELECT customer_count FROM public.owner_household_directory WHERE household_name='037 mixed client home') <> 2
  THEN RAISE EXCEPTION '037 metrics lane failed'; END IF;
  BEGIN
    EXECUTE 'select email from public.users';
    RAISE EXCEPTION '037 direct users access succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;
END
$test$;
RESET ROLE;
-- Intentional ACL drift must hide every directory row and all old counts.
GRANT SELECT (email) ON public.users TO cocinacore_metrics_view_owner;
DO $test$
BEGIN
  IF (SELECT available FROM public.owner_metrics_rls_guard) IS DISTINCT FROM false
     OR EXISTS (SELECT 1 FROM public.owner_household_directory)
     OR EXISTS (SELECT 1 FROM public.owner_global_metrics WHERE tenants IS NOT NULL OR users IS NOT NULL OR owners IS NOT NULL)
  THEN RAISE EXCEPTION '037 ACL drift did not fail closed'; END IF;
END
$test$;
ROLLBACK;
SELECT 'PASS 037 directory, client counts, role isolation, drift and original aggregate';
