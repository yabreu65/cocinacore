-- Disposable CI PostgreSQL only. Every synthetic write is rolled back.
BEGIN;
DO $guard$
BEGIN
  IF current_database() <> 'cocinacore_local_db' OR NOT EXISTS (
    SELECT 1 FROM public.schema_migrations WHERE filename='030_household_budget.sql'
      AND checksum='3bc267cd083214a12fdd106b4ac263f7fe0dc20d9a2445603161c2456259fed1'
  ) THEN RAISE EXCEPTION 'Expected disposable 030 migration fixture'; END IF;
END
$guard$;
INSERT INTO public.tenants(id,name) VALUES
 ('03000000-0000-4000-8000-000000000001','Budget A'),
 ('03000000-0000-4000-8000-000000000002','Budget B');
INSERT INTO public.users(id,tenant_id,email,password_hash) VALUES
 ('03000000-0000-4000-8000-000000000011','03000000-0000-4000-8000-000000000001','budget-owner@example.test','fixture'),
 ('03000000-0000-4000-8000-000000000012','03000000-0000-4000-8000-000000000001','budget-member@example.test','fixture'),
 ('03000000-0000-4000-8000-000000000013','03000000-0000-4000-8000-000000000002','budget-other@example.test','fixture');
INSERT INTO public.tenant_memberships(tenant_id,user_id,role) VALUES
 ('03000000-0000-4000-8000-000000000001','03000000-0000-4000-8000-000000000011','owner'),
 ('03000000-0000-4000-8000-000000000001','03000000-0000-4000-8000-000000000012','member'),
 ('03000000-0000-4000-8000-000000000002','03000000-0000-4000-8000-000000000013','owner');
SET LOCAL ROLE cocinacore_runtime_rls;
SELECT set_config('app.tenant_id','03000000-0000-4000-8000-000000000001',true),
       set_config('app.user_id','03000000-0000-4000-8000-000000000011',true);
DO $owner$
DECLARE n integer;
BEGIN
  UPDATE public.tenants SET budget_weekly=75000,budget_monthly=300000,budget_currency='ARS',budget_timezone='America/Argentina/Buenos_Aires'
    WHERE id='03000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Owner update denied'; END IF;
  UPDATE public.tenants SET budget_weekly=1 WHERE id='03000000-0000-4000-8000-000000000002';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Cross household write accepted'; END IF;
  IF EXISTS (SELECT 1 FROM public.tenants WHERE id='03000000-0000-4000-8000-000000000002') THEN RAISE EXCEPTION 'Cross household read accepted'; END IF;
  BEGIN
    UPDATE public.tenants SET budget_weekly=-1 WHERE id='03000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Negative budget accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.tenants SET budget_currency=NULL WHERE id='03000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Incomplete tuple accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.tenants SET budget_weekly=1.25,budget_currency='CLP' WHERE id='03000000-0000-4000-8000-000000000001';
    RAISE EXCEPTION 'Fractional CLP accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
END
$owner$;
SELECT set_config('app.user_id','03000000-0000-4000-8000-000000000012',true);
DO $member$
DECLARE n integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id='03000000-0000-4000-8000-000000000001' AND budget_weekly=75000 AND budget_monthly=300000 AND budget_currency='ARS') THEN RAISE EXCEPTION 'Member read denied'; END IF;
  UPDATE public.tenants SET budget_weekly=1 WHERE id='03000000-0000-4000-8000-000000000001';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'Member write accepted'; END IF;
END
$member$;
SELECT set_config('app.tenant_id','03000000-0000-4000-8000-000000000002',true),
       set_config('app.user_id','03000000-0000-4000-8000-000000000013',true);
DO $other$
BEGIN
  IF EXISTS (SELECT 1 FROM public.tenants WHERE id='03000000-0000-4000-8000-000000000001') THEN RAISE EXCEPTION 'Other household read accepted'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.tenants WHERE id='03000000-0000-4000-8000-000000000002' AND budget_weekly IS NULL AND budget_currency IS NULL) THEN RAISE EXCEPTION 'Unset budget changed'; END IF;
END
$other$;
RESET ROLE;
DO $metrics$
BEGIN
  IF (SELECT available FROM public.owner_metrics_rls_guard) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Metrics guard no longer active'; END IF;
END
$metrics$;
ROLLBACK;
SELECT 'PASS budget persistence, owner/member isolation, validation, metrics guard';
