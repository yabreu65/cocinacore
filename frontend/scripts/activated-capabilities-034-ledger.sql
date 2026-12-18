DO $ledger$
BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_class WHERE oid='public.openai_usage_ledger'::regclass AND relrowsecurity AND relforcerowsecurity)
 OR NOT has_table_privilege('cocinacore_runtime_rls','public.openai_usage_ledger','INSERT')
 OR NOT has_table_privilege('cocinacore_runtime_rls','public.openai_usage_ledger','SELECT')
 OR has_table_privilege('cocinacore_runtime_rls','public.openai_usage_ledger','UPDATE,DELETE,TRUNCATE')
 OR (SELECT count(*) FROM pg_policy WHERE polrelid='public.openai_usage_ledger'::regclass) <> 2
 OR NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.openai_usage_ledger'::regclass AND polname='openai_usage_insert' AND polcmd='a' AND polwithcheck IS NOT NULL AND polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='cocinacore_runtime_rls')])
 OR NOT EXISTS (SELECT 1 FROM pg_policy WHERE polrelid='public.openai_usage_ledger'::regclass AND polname='openai_usage_owner_read' AND polcmd='r' AND polqual IS NOT NULL AND polroles=ARRAY[(SELECT oid FROM pg_roles WHERE rolname='cocinacore_runtime_rls')])
 THEN RAISE EXCEPTION 'OPENAI_USAGE_034_SECURITY_MISMATCH'; END IF;
END
$ledger$;
