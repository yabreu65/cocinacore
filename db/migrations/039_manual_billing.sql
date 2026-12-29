-- CC08. Manual bank transfers. No prices or bank details are enabled by default.
CREATE TABLE public.billing_offers (
  plan text NOT NULL CHECK (plan IN ('home','professional')),
  country text NOT NULL CHECK (country IN ('AR','VE')),
  price_minor bigint NOT NULL CHECK (price_minor > 0 AND price_minor <= 99999999999),
  bank_instructions text NOT NULL CHECK (char_length(bank_instructions) BETWEEN 5 AND 1000),
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (plan,country)
);
CREATE TABLE public.billing_subscriptions (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  paid_until timestamptz NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.billing_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  submitted_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  tenant_name text NOT NULL CHECK (char_length(tenant_name) <= 200),
  plan text NOT NULL CHECK (plan IN ('home','professional')),
  country text NOT NULL CHECK (country IN ('AR','VE')),
  price_minor bigint NOT NULL CHECK (price_minor > 0),
  trial_until timestamptz,
  bank_reference text NOT NULL CHECK (char_length(bank_reference) BETWEEN 4 AND 80),
  receipt_type text NOT NULL CHECK (receipt_type IN ('image/jpeg','image/png')),
  receipt bytea NOT NULL CHECK (octet_length(receipt) BETWEEN 8 AND 2097152),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz,
  decided_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  decision_note text CHECK (char_length(decision_note) <= 500),
  CHECK ((status = 'pending' AND decided_at IS NULL AND decided_by IS NULL) OR
         (status <> 'pending' AND decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX billing_payments_one_pending ON public.billing_payments(tenant_id) WHERE status = 'pending';
CREATE UNIQUE INDEX billing_payments_reference ON public.billing_payments(country, lower(bank_reference)) WHERE status <> 'rejected';
CREATE INDEX billing_payments_tenant_date ON public.billing_payments(tenant_id, submitted_at DESC);
ALTER TABLE public.billing_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_offers FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_payments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_offers, public.billing_subscriptions, public.billing_payments FROM PUBLIC, cocinacore_runtime_rls;
CREATE POLICY billing_offers_read ON public.billing_offers FOR SELECT TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY billing_offers_owner ON public.billing_offers FOR ALL TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND NOT p.requires_manual_review) AND EXISTS (SELECT 1 FROM public.runtime_identity_probe))
 WITH CHECK (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND NOT p.requires_manual_review) AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY billing_subscriptions_self ON public.billing_subscriptions FOR SELECT TO cocinacore_runtime_rls
 USING (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY billing_subscriptions_owner ON public.billing_subscriptions FOR ALL TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND NOT p.requires_manual_review) AND EXISTS (SELECT 1 FROM public.runtime_identity_probe))
 WITH CHECK (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND NOT p.requires_manual_review) AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY billing_payments_self_read ON public.billing_payments FOR SELECT TO cocinacore_runtime_rls
 USING (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY billing_payments_self_insert ON public.billing_payments FOR INSERT TO cocinacore_runtime_rls
 WITH CHECK (
  tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid
  AND submitted_by = NULLIF(current_setting('app.user_id',true),'')::uuid
  AND status = 'pending' AND EXISTS (SELECT 1 FROM public.runtime_identity_probe)
  AND EXISTS (SELECT 1 FROM public.tenants t JOIN public.billing_offers o ON o.plan = t.tenant_type
    WHERE t.id = billing_payments.tenant_id AND t.tenant_type = billing_payments.plan
      AND left(t.name,200) = billing_payments.tenant_name
      AND t.trial_ends_at IS NOT DISTINCT FROM billing_payments.trial_until
      AND o.country = billing_payments.country AND o.enabled AND o.price_minor = billing_payments.price_minor)
 );
CREATE POLICY billing_payments_owner ON public.billing_payments FOR ALL TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND NOT p.requires_manual_review) AND EXISTS (SELECT 1 FROM public.runtime_identity_probe))
 WITH CHECK (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid AND NOT p.requires_manual_review) AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
GRANT SELECT, INSERT, UPDATE ON public.billing_offers TO cocinacore_runtime_rls;
GRANT SELECT, INSERT, UPDATE ON public.billing_subscriptions TO cocinacore_runtime_rls;
GRANT SELECT ON public.billing_payments TO cocinacore_runtime_rls;
GRANT INSERT (tenant_id, submitted_by, tenant_name, plan, country, price_minor, trial_until, bank_reference, receipt_type, receipt) ON public.billing_payments TO cocinacore_runtime_rls;
GRANT UPDATE (status, decided_at, decided_by, decision_note) ON public.billing_payments TO cocinacore_runtime_rls;
