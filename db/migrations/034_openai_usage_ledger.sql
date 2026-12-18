-- Append-only provider attempt metadata; never store request content.
CREATE TABLE public.openai_usage_ledger (
  attempt_id uuid CONSTRAINT openai_usage_ledger_pkey PRIMARY KEY,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  tenant_id uuid,
  user_id uuid,
  feature text NOT NULL,
  endpoint text NOT NULL,
  requested_model text NOT NULL,
  effective_model text,
  outcome text NOT NULL,
  input_tokens bigint,
  cached_input_tokens bigint,
  output_tokens bigint,
  estimated_usd numeric(20,10),
  tariff_version text,
  CONSTRAINT openai_usage_identity_check CHECK ((tenant_id IS NULL) = (user_id IS NULL)),
  CONSTRAINT openai_usage_endpoint_check CHECK (endpoint IN ('responses','embeddings')),
  CONSTRAINT openai_usage_outcome_check CHECK (outcome IN ('completed','incomplete','failed','unknown')),
  CONSTRAINT openai_usage_tokens_check CHECK (input_tokens >= 0 AND output_tokens >= 0 AND cached_input_tokens >= 0 AND (cached_input_tokens IS NULL OR (input_tokens IS NOT NULL AND cached_input_tokens <= input_tokens))),
  CONSTRAINT openai_usage_cost_check CHECK (estimated_usd >= 0 AND ((estimated_usd IS NULL) = (tariff_version IS NULL)))
);
CREATE INDEX openai_usage_ledger_occurred_idx ON public.openai_usage_ledger(occurred_at);
CREATE INDEX openai_usage_ledger_family_idx ON public.openai_usage_ledger(tenant_id, occurred_at);
ALTER TABLE public.openai_usage_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.openai_usage_ledger FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.openai_usage_ledger FROM PUBLIC, cocinacore_runtime_rls;
GRANT INSERT, SELECT ON public.openai_usage_ledger TO cocinacore_runtime_rls;
CREATE POLICY openai_usage_insert ON public.openai_usage_ledger FOR INSERT TO cocinacore_runtime_rls
 WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id',true),'')::uuid
 AND user_id = NULLIF(current_setting('app.user_id',true),'')::uuid
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
CREATE POLICY openai_usage_owner_read ON public.openai_usage_ledger FOR SELECT TO cocinacore_runtime_rls
 USING (EXISTS (SELECT 1 FROM public.platform_owners p WHERE p.user_id = NULLIF(current_setting('app.user_id',true),'')::uuid)
 AND EXISTS (SELECT 1 FROM public.runtime_identity_probe));
