-- Disposable migrated test databases only. All fixture data is rolled back.
BEGIN;
DO $guard$
BEGIN
  IF current_database() NOT IN ('cocinacore_local_db','signup_real_disposable','first_admin_disposable') OR NOT EXISTS (
    SELECT 1 FROM public.schema_migrations WHERE filename='032_household_fortnight_budget.sql'
  ) THEN RAISE EXCEPTION 'Expected disposable 032 migration fixture'; END IF;
END
$guard$;
INSERT INTO public.tenants(id,name) VALUES
 ('03200000-0000-4000-8000-000000000001','Fortnight A'),
 ('03200000-0000-4000-8000-000000000002','Fortnight B');
INSERT INTO public.users(id,tenant_id,email,password_hash) VALUES
 ('03200000-0000-4000-8000-000000000011','03200000-0000-4000-8000-000000000001','fortnight-owner@example.test','fixture'),
 ('03200000-0000-4000-8000-000000000012','03200000-0000-4000-8000-000000000001','fortnight-member@example.test','fixture'),
 ('03200000-0000-4000-8000-000000000013','03200000-0000-4000-8000-000000000002','fortnight-other@example.test','fixture');
INSERT INTO public.tenant_memberships(tenant_id,user_id,role) VALUES
 ('03200000-0000-4000-8000-000000000001','03200000-0000-4000-8000-000000000011','owner'),
 ('03200000-0000-4000-8000-000000000001','03200000-0000-4000-8000-000000000012','member'),
 ('03200000-0000-4000-8000-000000000002','03200000-0000-4000-8000-000000000013','owner');
SET LOCAL ROLE cocinacore_runtime_rls;
SELECT set_config('app.tenant_id','03200000-0000-4000-8000-000000000001',true),
       set_config('app.user_id','03200000-0000-4000-8000-000000000011',true);
DO $owner$
DECLARE n integer;
BEGIN
  UPDATE public.tenants SET budget_fortnight=14000,budget_fortnight_start='2026-12-01',budget_currency='ARS',budget_timezone='America/Argentina/Buenos_Aires' WHERE id='03200000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Owner update denied'; END IF;
  UPDATE public.tenants SET budget_fortnight=1 WHERE id='03200000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Cross-family write accepted'; END IF;
  BEGIN
    UPDATE public.tenants SET budget_fortnight=-1 WHERE id='03200000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Negative budget accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.tenants SET budget_fortnight_start=NULL WHERE id='03200000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Missing anchor accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.tenants SET budget_fortnight=1.25,budget_currency='CLP' WHERE id='03200000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Fractional CLP accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END
$owner$;
SELECT set_config('app.user_id','03200000-0000-4000-8000-000000000012',true);
DO $member$
DECLARE n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id='03200000-0000-4000-8000-000000000001' AND budget_fortnight=14000 AND budget_fortnight_start='2026-12-01') THEN RAISE EXCEPTION 'Member read denied'; END IF;
  UPDATE public.tenants SET budget_fortnight=1 WHERE id='03200000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Member write accepted'; END IF;
END
$member$;
SELECT set_config('app.tenant_id','03200000-0000-4000-8000-000000000002',true),
       set_config('app.user_id','03200000-0000-4000-8000-000000000013',true);
DO $other$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tenants WHERE id='03200000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Cross-family read accepted'; END IF;
END
$other$;
ROLLBACK;
SELECT 'PASS 032 budget validation and family isolation';
