-- Prepared dishes are not raw inventory or new purchases.
CREATE TABLE public.household_leftovers (
  id uuid PRIMARY KEY,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  initial_portions integer NOT NULL,
  used_portions integer NOT NULL DEFAULT 0,
  discarded_portions integer NOT NULL DEFAULT 0,
  prepared_at timestamptz NOT NULL,
  storage text NOT NULL,
  cold_chain_confirmed boolean NOT NULL,
  revision integer NOT NULL DEFAULT 0,
  last_action_id uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT leftovers_name_check CHECK (char_length(btrim(name)) BETWEEN 1 AND 100),
  CONSTRAINT leftovers_portions_check CHECK (initial_portions BETWEEN 1 AND 50 AND used_portions >= 0 AND discarded_portions >= 0 AND used_portions + discarded_portions <= initial_portions),
  CONSTRAINT leftovers_storage_check CHECK (storage IN ('fridge','freezer')),
  CONSTRAINT leftovers_revision_check CHECK (revision >= 0 AND (revision = 0) = (last_action_id IS NULL))
);
CREATE INDEX household_leftovers_tenant_idx ON public.household_leftovers(tenant_id, prepared_at);
ALTER TABLE public.household_leftovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.household_leftovers FORCE ROW LEVEL SECURITY;
CREATE POLICY leftovers_runtime_select ON public.household_leftovers FOR SELECT TO cocinacore_runtime_rls
 USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY leftovers_runtime_insert ON public.household_leftovers FOR INSERT TO cocinacore_runtime_rls
 WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND user_id = NULLIF(current_setting('app.user_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY leftovers_runtime_update ON public.household_leftovers FOR UPDATE TO cocinacore_runtime_rls
 USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.runtime_identity_probe))
 WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
GRANT SELECT, INSERT ON public.household_leftovers TO cocinacore_runtime_rls;
GRANT UPDATE (used_portions, discarded_portions, revision, last_action_id, updated_at) ON public.household_leftovers TO cocinacore_runtime_rls;
