-- Disposable fixture only; all business-data checks roll back.
BEGIN;
DO $test$
DECLARE base record; after_admin record; after_clients record;
DECLARE h1 uuid; h2 uuid; h3 uuid; hp uuid; u1 uuid; u2 uuid;
BEGIN
  SELECT * INTO base FROM public.owner_global_metrics;
  IF base.users IS NULL OR base.tenants IS NULL THEN RAISE EXCEPTION '035 guard unavailable'; END IF;
  INSERT INTO public.tenants(name,tenant_type) VALUES ('035 admin-only test','home') RETURNING id INTO h1;
  INSERT INTO public.tenants(name,tenant_type) VALUES ('035 shared test','home') RETURNING id INTO h2;
  INSERT INTO public.tenants(name,tenant_type) VALUES ('035 empty test','home') RETURNING id INTO h3;
  INSERT INTO public.tenants(name,tenant_type) VALUES ('035 professional test','professional') RETURNING id INTO hp;
  INSERT INTO public.users(email,password_hash,tenant_id) VALUES ('035-admin-a@example.test','fixture',h1) RETURNING id INTO u1;
  INSERT INTO public.users(email,password_hash,tenant_id) VALUES ('035-admin-b@example.test','fixture',h2) RETURNING id INTO u2;
  INSERT INTO public.platform_owners(user_id,requires_manual_review) VALUES(u1,false),(u2,false);
  SELECT * INTO after_admin FROM public.owner_global_metrics;
  IF after_admin.tenants <> base.tenants OR after_admin.users <> base.users OR after_admin.owners <> base.owners+2 THEN
    RAISE EXCEPTION '035 admin-only or empty counts incorrect';
  END IF;
  INSERT INTO public.users(email,password_hash,tenant_id) VALUES
    ('035-client-one@example.test','fixture',h2),('035-client-two@example.test','fixture',h2),('035-professional@example.test','fixture',hp);
  SELECT * INTO after_clients FROM public.owner_global_metrics;
  IF after_clients.tenants <> base.tenants+1 OR after_clients.users <> base.users+3 OR after_clients.owners <> base.owners+2 THEN
    RAISE EXCEPTION '035 shared or professional household counts incorrect';
  END IF;
  IF after_clients.books <> base.books OR after_clients.pdfs <> base.pdfs OR after_clients.chunks <> base.chunks OR after_clients.reports <> base.reports THEN
    RAISE EXCEPTION '035 unrelated metrics changed';
  END IF;
  IF has_any_column_privilege('cocinacore_owner_metrics','public.users','SELECT')
     OR has_any_column_privilege('cocinacore_owner_metrics','public.tenants','SELECT')
     OR has_table_privilege('cocinacore_runtime_rls','public.owner_global_metrics','SELECT')
     OR has_table_privilege('cocinacore_auth','public.owner_global_metrics','SELECT') THEN
    RAISE EXCEPTION '035 leaked direct access';
  END IF;
END
$test$;
-- An extra, unauthorized source column must fail the aggregate guard closed.
GRANT SELECT (email) ON public.users TO cocinacore_metrics_view_owner;
DO $test$
BEGIN
  IF (SELECT available FROM public.owner_metrics_rls_guard) IS DISTINCT FROM false
     OR EXISTS(SELECT 1 FROM public.owner_global_metrics WHERE tenants IS NOT NULL OR users IS NOT NULL OR owners IS NOT NULL) THEN
     RAISE EXCEPTION '035 drift did not fail closed';
  END IF;
END
$test$;
ROLLBACK;
SELECT 'PASS 035 admin-only, shared home, empty home, professional client, unrelated metrics, ACL, fail-closed drift';
