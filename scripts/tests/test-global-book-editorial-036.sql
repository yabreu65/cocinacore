-- Disposable, canonical migration fixture only. All test rows rolled back.
BEGIN;
DO $guard$
BEGIN
  IF current_database() NOT IN ('cocinacore_local_db','signup_real_disposable','first_admin_disposable') OR NOT EXISTS (
    SELECT 1 FROM public.schema_migrations WHERE filename='036_global_book_editorial_classifications.sql'
  ) THEN RAISE EXCEPTION 'Expected disposable 036 migration fixture'; END IF;
END
$guard$;
INSERT INTO public.tenants(id,name) VALUES ('03600000-0000-4000-8000-000000000001','Editorial fixture'),('03600000-0000-4000-8000-000000000002','Other fixture');
INSERT INTO public.users(id,tenant_id,email,password_hash) VALUES
 ('03600000-0000-4000-8000-000000000011','03600000-0000-4000-8000-000000000001','036-owner@example.test','fixture'),
 ('03600000-0000-4000-8000-000000000012','03600000-0000-4000-8000-000000000001','036-customer@example.test','fixture'),
 ('03600000-0000-4000-8000-000000000013','03600000-0000-4000-8000-000000000002','036-review@example.test','fixture');
INSERT INTO public.tenant_memberships(tenant_id,user_id,role) VALUES
 ('03600000-0000-4000-8000-000000000001','03600000-0000-4000-8000-000000000011','owner'),
 ('03600000-0000-4000-8000-000000000001','03600000-0000-4000-8000-000000000012','member'),
 ('03600000-0000-4000-8000-000000000002','03600000-0000-4000-8000-000000000013','owner');
INSERT INTO public.platform_owners(user_id,requires_manual_review) VALUES
 ('03600000-0000-4000-8000-000000000011',false),('03600000-0000-4000-8000-000000000013',true);
INSERT INTO public.global_books(id,title,cuisine_region) VALUES
 ('03600000-0000-4000-8000-000000000021','036 legacy book','Original'),
 ('03600000-0000-4000-8000-000000000022','036 second book','Original');
SET LOCAL ROLE cocinacore_runtime_rls;
SELECT set_config('app.tenant_id','',true),set_config('app.user_id','',true);
DO $test$
BEGIN
  BEGIN
    INSERT INTO public.global_book_editorial_classifications(book_id,regions,specialties)
    VALUES ('03600000-0000-4000-8000-000000000021',ARRAY['asia'],ARRAY[]::text[]);
    RAISE EXCEPTION 'unscoped insert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$test$;
SELECT set_config('app.tenant_id','03600000-0000-4000-8000-000000000001',true),set_config('app.user_id','03600000-0000-4000-8000-000000000011',true);
DO $test$
DECLARE n integer;
BEGIN
  INSERT INTO public.global_book_editorial_classifications(book_id,regions,country,specialties)
    VALUES ('03600000-0000-4000-8000-000000000021',ARRAY['latin-america-caribbean'],'Venezuela',ARRAY['bread']);
  UPDATE public.global_book_editorial_classifications SET regions=ARRAY['asia'],revision=revision+1
    WHERE book_id='03600000-0000-4000-8000-000000000021' AND revision=1;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'owner update rejected'; END IF;
  UPDATE public.global_book_editorial_classifications SET regions=ARRAY['europe'],revision=revision+1
    WHERE book_id='03600000-0000-4000-8000-000000000021' AND revision=1;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'stale revision accepted'; END IF;
  BEGIN
    UPDATE public.global_book_editorial_classifications SET regions=ARRAY['fake'];
    RAISE EXCEPTION 'invalid region accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.global_book_editorial_classifications SET regions=ARRAY['unclassified','asia'];
    RAISE EXCEPTION 'mixed unclassified accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    UPDATE public.global_book_editorial_classifications SET specialties=ARRAY['invalid'];
    RAISE EXCEPTION 'invalid specialty accepted';
  EXCEPTION WHEN check_violation THEN NULL; END;
  BEGIN
    DELETE FROM public.global_book_editorial_classifications;
    RAISE EXCEPTION 'delete accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.global_books SET cuisine_region='Changed' WHERE id='03600000-0000-4000-8000-000000000021';
    RAISE EXCEPTION 'original book write accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.global_book_editorial_classifications SET book_id='03600000-0000-4000-8000-000000000022';
    RAISE EXCEPTION 'book reassignment accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$test$;
SELECT set_config('app.tenant_id','03600000-0000-4000-8000-000000000002',true);
DO $test$
DECLARE n integer;
BEGIN
  UPDATE public.global_book_editorial_classifications SET country='Wrong';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'owner with mismatched tenant scope accepted'; END IF;
END
$test$;
SELECT set_config('app.tenant_id','03600000-0000-4000-8000-000000000001',true);
SELECT set_config('app.user_id','03600000-0000-4000-8000-000000000012',true);
DO $test$
DECLARE n integer;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM public.global_book_editorial_classifications WHERE book_id='03600000-0000-4000-8000-000000000021' AND revision=2 AND regions=ARRAY['asia']) THEN RAISE EXCEPTION 'customer classification unavailable'; END IF;
  UPDATE public.global_book_editorial_classifications SET country='Wrong';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'customer update accepted'; END IF;
  BEGIN
    INSERT INTO public.global_book_editorial_classifications(book_id,regions,specialties) VALUES ('03600000-0000-4000-8000-000000000022',ARRAY['europe'],ARRAY[]::text[]);
    RAISE EXCEPTION 'customer insert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$test$;
SELECT set_config('app.tenant_id','03600000-0000-4000-8000-000000000002',true),set_config('app.user_id','03600000-0000-4000-8000-000000000013',true);
DO $test$
DECLARE n integer;
BEGIN
  UPDATE public.global_book_editorial_classifications SET country='Wrong';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>0 THEN RAISE EXCEPTION 'review owner update accepted'; END IF;
  BEGIN
    INSERT INTO public.global_book_editorial_classifications(book_id,regions,specialties) VALUES ('03600000-0000-4000-8000-000000000022',ARRAY['europe'],ARRAY[]::text[]);
    RAISE EXCEPTION 'review owner insert accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$test$;
RESET ROLE;
DO $test$
BEGIN
  IF (SELECT cuisine_region FROM public.global_books WHERE id='03600000-0000-4000-8000-000000000021') <> 'Original' THEN RAISE EXCEPTION 'original changed'; END IF;
END
$test$;
ROLLBACK;
SELECT 'PASS 036 owner edit, optimistic revision, customer and unscoped denial, manual-review denial, invalid taxonomy, no deletion or book reassignment, original metadata intact';
