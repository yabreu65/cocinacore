BEGIN;
DO $$ BEGIN
 IF current_database() <> 'cocinacore_local_db' OR NOT EXISTS (SELECT 1 FROM public.schema_migrations WHERE filename='034_openai_usage_ledger.sql') THEN RAISE EXCEPTION 'Expected disposable migrated fixture'; END IF;
END $$;
INSERT INTO public.tenants(id,name) VALUES ('03400000-0000-4000-8000-000000000001','Usage A'),('03400000-0000-4000-8000-000000000002','Usage B');
INSERT INTO public.users(id,tenant_id,email,password_hash) VALUES ('03400000-0000-4000-8000-000000000011','03400000-0000-4000-8000-000000000001','usage-a@example.test','fixture'),('03400000-0000-4000-8000-000000000012','03400000-0000-4000-8000-000000000002','usage-b@example.test','fixture');
INSERT INTO public.tenant_memberships(tenant_id,user_id,role) VALUES ('03400000-0000-4000-8000-000000000001','03400000-0000-4000-8000-000000000011','owner'),('03400000-0000-4000-8000-000000000002','03400000-0000-4000-8000-000000000012','owner');
INSERT INTO public.platform_owners(user_id,requires_manual_review) VALUES ('03400000-0000-4000-8000-000000000012',false);
SET LOCAL ROLE cocinacore_runtime_rls;
SELECT set_config('app.tenant_id','03400000-0000-4000-8000-000000000001',true),set_config('app.user_id','03400000-0000-4000-8000-000000000011',true);
INSERT INTO public.openai_usage_ledger(attempt_id,tenant_id,user_id,feature,endpoint,requested_model,outcome,input_tokens) VALUES ('03400000-0000-4000-8000-000000000021','03400000-0000-4000-8000-000000000001','03400000-0000-4000-8000-000000000011','test','responses','test','completed',100);
DO $$ BEGIN
 IF EXISTS(SELECT 1 FROM public.openai_usage_ledger) THEN RAISE EXCEPTION 'Family can read ledger'; END IF;
 BEGIN
 INSERT INTO public.openai_usage_ledger(attempt_id,tenant_id,user_id,feature,endpoint,requested_model,outcome) VALUES ('03400000-0000-4000-8000-000000000022','03400000-0000-4000-8000-000000000002','03400000-0000-4000-8000-000000000012','test','responses','test','completed');
 RAISE EXCEPTION 'Cross family insert allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF has_table_privilege(current_user,'public.openai_usage_ledger','UPDATE') OR has_table_privilege(current_user,'public.openai_usage_ledger','DELETE') THEN RAISE EXCEPTION 'Ledger mutable'; END IF;
END $$;
SELECT set_config('app.tenant_id','03400000-0000-4000-8000-000000000002',true),set_config('app.user_id','03400000-0000-4000-8000-000000000012',true);
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.openai_usage_ledger WHERE attempt_id='03400000-0000-4000-8000-000000000021') THEN RAISE EXCEPTION 'Owner cannot read'; END IF;
END $$;
ROLLBACK;
