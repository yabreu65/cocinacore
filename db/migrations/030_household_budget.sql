-- Optional household budget; preserve existing tenant RLS and historical data.
ALTER TABLE public.tenants
  ADD COLUMN budget_weekly numeric(10,2),
  ADD COLUMN budget_monthly numeric(10,2),
  ADD COLUMN budget_currency text,
  ADD COLUMN budget_timezone text;
ALTER TABLE public.tenants ADD CONSTRAINT tenants_budget_check CHECK (
  (budget_weekly IS NULL AND budget_monthly IS NULL AND budget_currency IS NULL AND budget_timezone IS NULL)
  OR (
    budget_currency IS NOT NULL AND budget_currency IN ('ARS','COP','VES','USD','EUR','MXN','CLP','PEN')
    AND budget_timezone IS NOT NULL AND char_length(budget_timezone) BETWEEN 1 AND 80
    AND budget_timezone ~ '^(UTC|[A-Za-z_]+(/[A-Za-z0-9_+-]+)+)$'
    AND (budget_weekly IS NULL OR (budget_weekly >= 0 AND budget_weekly <= 99999999.99))
    AND (budget_monthly IS NULL OR (budget_monthly >= 0 AND budget_monthly <= 99999999.99))
    AND (budget_currency <> 'CLP' OR
      ((budget_weekly IS NULL OR budget_weekly = trunc(budget_weekly))
       AND (budget_monthly IS NULL OR budget_monthly = trunc(budget_monthly))))
  )
);
-- Existing identity_tenants_currency_update policy already restricts UPDATE
-- to owner/admin members of the authenticated tenant. No new policy.
GRANT UPDATE (budget_weekly,budget_monthly,budget_currency,budget_timezone) ON public.tenants TO cocinacore_runtime_rls;
