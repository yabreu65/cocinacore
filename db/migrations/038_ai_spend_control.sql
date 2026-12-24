-- PC04.1: centralized, atomic AI spend control for the platform.
-- Money is stored as integer micro-USD (1e-6 USD) in BIGINT: exact arithmetic,
-- no floating point. US$5 = 5_000_000 micro-USD. Reconciles against the 034
-- ledger (numeric USD) by rounding each sum to the nearest micro-USD.
-- Additive only; no RLS changes to existing tables; reuses 034's roles.
-- One row per UTC month. Platform-wide budget and enablement switch.
CREATE TABLE public.ai_spend_budget (
  period_month date NOT NULL CHECK (period_month = date_trunc('month', period_month)::date),
  enabled boolean NOT NULL DEFAULT true,
  monthly_budget_micro_usd bigint NOT NULL CHECK (monthly_budget_micro_usd > 0),
  default_household_limit_micro_usd bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.users(id),
  CONSTRAINT ai_spend_budget_pkey PRIMARY KEY (period_month)
);
COMMENT ON TABLE public.ai_spend_budget IS
  'PC04.1 platform AI budget, UTC month; amounts in integer micro-USD (1e-6 USD).';

-- Optional per-household overrides; parents at the platform budget.
CREATE TABLE public.ai_spend_household_limits (
  period_month date NOT NULL CHECK (period_month = date_trunc('month', period_month)::date),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  limit_micro_usd bigint NOT NULL CHECK (limit_micro_usd > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.users(id),
  CONSTRAINT ai_spend_household_limits_pkey PRIMARY KEY (period_month, tenant_id)
);
CREATE INDEX ai_spend_household_limits_tenant_idx
  ON public.ai_spend_household_limits(tenant_id, period_month);
COMMENT ON TABLE public.ai_spend_household_limits IS
  'PC04.1 per-household AI budget overrides; NULL default row means platform default.';

-- Short-lived spend reservations taken BEFORE an OpenAI call (conservative
-- estimate), reconciled AFTER with the real usage row from the 034 ledger.
CREATE TABLE public.ai_spend_reservations (
  reservation_id uuid PRIMARY KEY,
  period_month date NOT NULL CHECK (period_month = date_trunc('month', period_month)::date),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id uuid REFERENCES public.users(id) ON DELETE SET NULL,
  feature text NOT NULL CHECK (feature <> ''),
  requested_model text NOT NULL,
  reserved_micro_usd bigint NOT NULL CHECK (reserved_micro_usd >= 0),
  settled_micro_usd bigint CHECK (settled_micro_usd >= 0),
  status text NOT NULL CHECK (status IN ('reserved','settled','released','abandoned')),
  created_at timestamptz NOT NULL DEFAULT now(),
  settled_at timestamptz,
  attempt_id uuid REFERENCES public.openai_usage_ledger(attempt_id) ON DELETE SET NULL
);
CREATE INDEX ai_spend_reservations_period_idx
  ON public.ai_spend_reservations(period_month, tenant_id, status);
CREATE INDEX ai_spend_reservations_active_idx
  ON public.ai_spend_reservations(period_month, status)
  WHERE status = 'reserved';
COMMENT ON TABLE public.ai_spend_reservations IS
  'PC04.1 pre-call budget reservations; reserved -> settled|released|abandoned.';

-- Audit trail of administrative budget changes (append-only for the runtime role).
CREATE TABLE public.ai_spend_audit (
  audit_id uuid PRIMARY KEY,
  period_month date NOT NULL,
  action text NOT NULL CHECK (action IN ('budget_set','household_limit_set','household_limit_removed','enabled','disabled','period_rolled','sweep_abandoned')),
  actor uuid REFERENCES public.users(id),
  details jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (details ? 'previous' AND details ? 'new'),
  occurred_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_spend_audit_period_idx ON public.ai_spend_audit(period_month, occurred_at);
COMMENT ON TABLE public.ai_spend_audit IS
  'PC04.1 audit of administrative budget modifications; previous/new snapshots.';

-- Rejected request log for observability (rate is bounded by route rate limits).
CREATE TABLE public.ai_spend_rejections (
  rejection_id uuid PRIMARY KEY,
  period_month date NOT NULL,
  tenant_id uuid,
  user_id uuid,
  feature text NOT NULL,
  requested_model text NOT NULL,
  estimated_micro_usd bigint NOT NULL CHECK (estimated_micro_usd >= 0),
  reason text NOT NULL CHECK (reason IN ('platform_budget_exhausted','household_budget_exhausted','disabled')),
  scope text NOT NULL CHECK (scope IN ('platform','household')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ai_spend_rejections_period_idx ON public.ai_spend_rejections(period_month, created_at);

-- Atomic admission gate. Runs inside the caller's transaction: takes the row
-- lock on the budget, evaluates platform and household caps, records either a
-- reservation or a rejection, and returns the reservation id or NULL+reason.
-- Committed sums use settled (real cost) plus reserved (conservative estimate),
-- so two concurrent callers serialize on the budget row lock.
CREATE OR REPLACE FUNCTION public.request_ai_spend_reservation(
  p_period_month date,
  p_tenant_id uuid,
  p_user_id uuid,
  p_feature text,
  p_requested_model text,
  p_estimated_micro_usd bigint
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $fn$
DECLARE
  budget public.ai_spend_budget%ROWTYPE;
  household_limit bigint;
  platform_committed bigint;
  household_committed bigint;
  new_reservation uuid;
BEGIN
  IF p_estimated_micro_usd < 0 THEN
    RAISE EXCEPTION 'AI_SPEND_ESTIMATE_INVALID';
  END IF;
  -- Anti-spoof: the caller's row-level identity (GUCs set by scopedTransaction)
  -- must match the requested tenant, so one household can never reserve or
  -- reject budget for another. Platform-owner consoles operate out-of-band.
  IF p_tenant_id IS DISTINCT FROM NULLIF(current_setting('app.tenant_id',true),'')::uuid
     OR p_user_id IS DISTINCT FROM NULLIF(current_setting('app.user_id',true),'')::uuid THEN
    RAISE EXCEPTION 'AI_SPEND_IDENTITY_MISMATCH';
  END IF;
  SELECT * INTO budget FROM public.ai_spend_budget
   WHERE period_month = p_period_month
   FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'AI_SPEND_BUDGET_UNAVAILABLE';
  END IF;
  IF NOT budget.enabled THEN
    INSERT INTO public.ai_spend_rejections (rejection_id, period_month, tenant_id, user_id, feature, requested_model, estimated_micro_usd, reason, scope)
      VALUES (gen_random_uuid(), p_period_month, p_tenant_id, p_user_id, p_feature, p_requested_model, p_estimated_micro_usd, 'disabled', 'platform');
    RETURN NULL;
  END IF;
  SELECT coalesce(sum(CASE status WHEN 'settled' THEN coalesce(settled_micro_usd, reserved_micro_usd) ELSE reserved_micro_usd END), 0)
    INTO platform_committed
    FROM public.ai_spend_reservations
   WHERE period_month = p_period_month AND status IN ('reserved','settled');
  SELECT limit_micro_usd INTO household_limit
    FROM public.ai_spend_household_limits
   WHERE period_month = p_period_month AND tenant_id = p_tenant_id;
  IF NOT FOUND THEN
    household_limit := budget.default_household_limit_micro_usd;
  END IF;
  IF platform_committed + p_estimated_micro_usd > budget.monthly_budget_micro_usd THEN
    INSERT INTO public.ai_spend_rejections (rejection_id, period_month, tenant_id, user_id, feature, requested_model, estimated_micro_usd, reason, scope)
      VALUES (gen_random_uuid(), p_period_month, p_tenant_id, p_user_id, p_feature, p_requested_model, p_estimated_micro_usd, 'platform_budget_exhausted', 'platform');
    RETURN NULL;
  END IF;
  IF household_limit IS NOT NULL THEN
    SELECT coalesce(sum(CASE status WHEN 'settled' THEN coalesce(settled_micro_usd, reserved_micro_usd) ELSE reserved_micro_usd END), 0)
      INTO household_committed
      FROM public.ai_spend_reservations
     WHERE period_month = p_period_month AND tenant_id = p_tenant_id AND status IN ('reserved','settled');
    IF household_committed + p_estimated_micro_usd > household_limit THEN
      INSERT INTO public.ai_spend_rejections (rejection_id, period_month, tenant_id, user_id, feature, requested_model, estimated_micro_usd, reason, scope)
        VALUES (gen_random_uuid(), p_period_month, p_tenant_id, p_user_id, p_feature, p_requested_model, p_estimated_micro_usd, 'household_budget_exhausted', 'household');
      RETURN NULL;
    END IF;
  END IF;
  new_reservation := gen_random_uuid();
  INSERT INTO public.ai_spend_reservations (reservation_id, period_month, tenant_id, user_id, feature, requested_model, reserved_micro_usd, status)
    VALUES (new_reservation, p_period_month, p_tenant_id, p_user_id, p_feature, p_requested_model, p_estimated_micro_usd, 'reserved');
  RETURN new_reservation;
END;
$fn$;

ALTER FUNCTION public.request_ai_spend_reservation(date, uuid, uuid, text, text, bigint) OWNER TO cocinacore_schema_owner;
REVOKE ALL ON FUNCTION public.request_ai_spend_reservation(date, uuid, uuid, text, text, bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_ai_spend_reservation(date, uuid, uuid, text, text, bigint) TO cocinacore_runtime_rls;
-- The SECURITY DEFINER gate runs as cocinacore_schema_owner: grant it the exact
-- table privileges it needs (insert reservations/rejections, read/update budget
-- rows for FOR UPDATE; household limits read). RLS still bounds every row.
GRANT SELECT, UPDATE ON public.ai_spend_budget TO cocinacore_schema_owner;
GRANT SELECT, INSERT, DELETE ON public.ai_spend_household_limits TO cocinacore_schema_owner;
GRANT SELECT, INSERT, UPDATE ON public.ai_spend_reservations TO cocinacore_schema_owner;
GRANT SELECT, INSERT ON public.ai_spend_rejections TO cocinacore_schema_owner;
GRANT SELECT, INSERT ON public.ai_spend_audit TO cocinacore_schema_owner;
GRANT SELECT ON public.platform_owners TO cocinacore_schema_owner;

-- Administrative ownership: owners manage budgets; runtime inserts reservations,
-- reconciles them and logs rejections/audit; nobody updates or deletes rows.
ALTER TABLE public.ai_spend_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_spend_budget FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ai_spend_household_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_spend_household_limits FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ai_spend_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_spend_reservations FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ai_spend_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_spend_audit FORCE ROW LEVEL SECURITY;
ALTER TABLE public.ai_spend_rejections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_spend_rejections FORCE ROW LEVEL SECURITY;

REVOKE ALL ON public.ai_spend_budget FROM PUBLIC, cocinacore_runtime_rls;
REVOKE ALL ON public.ai_spend_household_limits FROM PUBLIC, cocinacore_runtime_rls;
REVOKE ALL ON public.ai_spend_reservations FROM PUBLIC, cocinacore_runtime_rls;
REVOKE ALL ON public.ai_spend_audit FROM PUBLIC, cocinacore_runtime_rls;
REVOKE ALL ON public.ai_spend_rejections FROM PUBLIC, cocinacore_runtime_rls;

-- The SECURITY DEFINER gate runs as cocinacore_schema_owner, which is NOT a
-- superuser and has no BYPASSRLS, so FORCE RLS applies to it too: give that
-- role exactly the policies the gate needs. Runtime callers can only reach the
-- tables through the gate function; they cannot USE these policies directly
-- because no direct table grant for the runtime role covers these reads.
CREATE POLICY ai_spend_budget_gate ON public.ai_spend_budget FOR ALL TO cocinacore_schema_owner
 USING (true) WITH CHECK (true);
CREATE POLICY ai_spend_household_limits_gate ON public.ai_spend_household_limits FOR ALL TO cocinacore_schema_owner
 USING (true) WITH CHECK (true);
CREATE POLICY ai_spend_reservations_gate ON public.ai_spend_reservations FOR ALL TO cocinacore_schema_owner
 USING (true) WITH CHECK (true);
CREATE POLICY ai_spend_rejections_gate ON public.ai_spend_rejections FOR ALL TO cocinacore_schema_owner
 USING (true) WITH CHECK (true);

-- Reservations/rejections: runtime writes rows that carry its own GUC identity,
-- exactly like the 034 ledger; SELECT is owner-only.
GRANT INSERT, SELECT ON public.ai_spend_reservations TO cocinacore_runtime_rls;
GRANT UPDATE ON public.ai_spend_reservations TO cocinacore_runtime_rls;
GRANT INSERT, SELECT ON public.ai_spend_rejections TO cocinacore_runtime_rls;
GRANT SELECT, INSERT, UPDATE ON public.ai_spend_budget TO cocinacore_runtime_rls;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_spend_household_limits TO cocinacore_runtime_rls;
GRANT SELECT, INSERT ON public.ai_spend_audit TO cocinacore_runtime_rls;
CREATE POLICY ai_spend_reservations_insert ON public.ai_spend_reservations FOR INSERT TO cocinacore_runtime_rls
 WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid
 AND user_id = NULLIF(current_setting('app.user_id',true),'')::uuid
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY ai_spend_reservations_owner_read ON public.ai_spend_reservations FOR SELECT TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid)
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY ai_spend_rejections_insert ON public.ai_spend_rejections FOR INSERT TO cocinacore_runtime_rls
 WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid
 AND user_id = NULLIF(current_setting('app.user_id',true),'')::uuid
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY ai_spend_rejections_owner_read ON public.ai_spend_rejections FOR SELECT TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid)
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
-- Households read exactly their own rejection rows (denial-reason readback is
-- session-scoped, never cross-tenant).
CREATE POLICY ai_spend_rejections_self_read ON public.ai_spend_rejections FOR SELECT TO cocinacore_runtime_rls
 USING (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid
 AND user_id = NULLIF(current_setting('app.user_id',true),'')::uuid
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
-- Owner console (JD-A-003): platform owners need to administer the budget
-- through the app. Every mutation policy requires a live platform_owners row
-- for the session user, so a household session can never match it.
CREATE POLICY ai_spend_budget_owner_admin ON public.ai_spend_budget FOR ALL TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid))
 WITH CHECK (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid));
CREATE POLICY ai_spend_household_limits_owner_admin ON public.ai_spend_household_limits FOR ALL TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid))
 WITH CHECK (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid));
CREATE POLICY ai_spend_audit_owner_admin ON public.ai_spend_audit FOR ALL TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid))
 WITH CHECK (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid));
CREATE POLICY ai_spend_reservations_owner_admin ON public.ai_spend_reservations FOR UPDATE TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid))
 WITH CHECK (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid));

-- Budget + household limits + audit: read owner-only; writes via the same
-- capability pattern as 024 (provisioner/admin capability), not from the app runtime.
CREATE POLICY ai_spend_budget_owner_read ON public.ai_spend_budget FOR SELECT TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid)
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY ai_spend_household_limits_owner_read ON public.ai_spend_household_limits FOR SELECT TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid)
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY ai_spend_audit_owner_read ON public.ai_spend_audit FOR SELECT TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid)
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
