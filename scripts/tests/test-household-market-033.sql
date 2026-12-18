-- Disposable migrated database only; all fixture writes are rolled back.
BEGIN;
DO $guard$
BEGIN
  IF current_database() NOT IN ('cocinacore_local_db','signup_real_disposable','first_admin_disposable') OR NOT EXISTS (
    SELECT 1 FROM public.schema_migrations WHERE filename='033_household_market.sql'
  ) THEN RAISE EXCEPTION 'Expected disposable 033 migration fixture'; END IF;
  IF has_column_privilege('cocinacore_runtime_rls','public.recipe_inventory_items','item_kind','UPDATE')
    OR has_column_privilege('cocinacore_runtime_rls','public.shopping_list_items','item_kind','UPDATE')
    OR has_table_privilege('cocinacore_runtime_rls','public.shopping_list_items','UPDATE')
  THEN RAISE EXCEPTION 'Item kind must not be reclassified'; END IF;
END
$guard$;
INSERT INTO public.tenants(id,name) VALUES
 ('03300000-0000-4000-8000-000000000001','Family A'),
 ('03300000-0000-4000-8000-000000000002','Family B');
INSERT INTO public.users(id,tenant_id,email,password_hash) VALUES
 ('03300000-0000-4000-8000-000000000011','03300000-0000-4000-8000-000000000001','home-owner@example.test','fixture'),
 ('03300000-0000-4000-8000-000000000012','03300000-0000-4000-8000-000000000002','home-other@example.test','fixture');
INSERT INTO public.tenant_memberships(tenant_id,user_id,role) VALUES
 ('03300000-0000-4000-8000-000000000001','03300000-0000-4000-8000-000000000011','owner'),
 ('03300000-0000-4000-8000-000000000002','03300000-0000-4000-8000-000000000012','owner');
SET LOCAL ROLE cocinacore_runtime_rls;
SELECT set_config('app.tenant_id','03300000-0000-4000-8000-000000000001',true),
       set_config('app.user_id','03300000-0000-4000-8000-000000000011',true);
INSERT INTO public.recipe_inventory_items(id,tenant_id,user_id,ingredient_name,item_kind,quantity,unit) VALUES
 ('03300000-0000-4000-8000-000000000021','03300000-0000-4000-8000-000000000001','03300000-0000-4000-8000-000000000011','Lavandina (cloro)','household','1','unidad');
INSERT INTO public.shopping_list_items(id,tenant_id,user_id,ingredient_name,item_kind,quantity) VALUES
 ('03300000-0000-4000-8000-000000000031','03300000-0000-4000-8000-000000000001','03300000-0000-4000-8000-000000000011','Lavandina (cloro)','household','1 unidad');
DO $owner$
DECLARE n integer;
BEGIN
  UPDATE public.shopping_list_items SET status='purchased',updated_at=now() WHERE id='03300000-0000-4000-8000-000000000031';
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n<>1 THEN RAISE EXCEPTION 'Normal shopping status update denied'; END IF;
  BEGIN
    UPDATE public.shopping_list_items SET item_kind='food' WHERE id='03300000-0000-4000-8000-000000000031';
    RAISE EXCEPTION 'Shopping item reclassification accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.recipe_inventory_items SET item_kind='food' WHERE id='03300000-0000-4000-8000-000000000021';
    RAISE EXCEPTION 'Household stock reclassification accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END
$owner$;
SELECT set_config('app.tenant_id','03300000-0000-4000-8000-000000000002',true),
       set_config('app.user_id','03300000-0000-4000-8000-000000000012',true);
DO $other$
BEGIN
  IF EXISTS (SELECT 1 FROM public.recipe_inventory_items WHERE id='03300000-0000-4000-8000-000000000021')
     OR EXISTS (SELECT 1 FROM public.shopping_list_items WHERE id='03300000-0000-4000-8000-000000000031')
  THEN RAISE EXCEPTION 'Cross-family household access accepted'; END IF;
END
$other$;
ROLLBACK;
SELECT 'PASS household kind restrictions and family isolation';
