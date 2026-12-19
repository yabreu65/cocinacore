-- Optional fourteen-day budget anchored to a local calendar date.
ALTER TABLE public.tenants
  ADD COLUMN budget_fortnight numeric(10,2),
  ADD COLUMN budget_fortnight_start date;
ALTER TABLE public.tenants ADD CONSTRAINT tenants_budget_fortnight_check CHECK (
  (budget_fortnight IS NULL AND budget_fortnight_start IS NULL)
  OR (budget_fortnight IS NOT NULL AND budget_fortnight_start IS NOT NULL
      AND budget_currency IS NOT NULL AND budget_timezone IS NOT NULL
      AND budget_fortnight >= 0 AND budget_fortnight <= 99999999.99
      AND (budget_currency <> 'CLP' OR budget_fortnight = trunc(budget_fortnight)))
);
GRANT UPDATE (budget_fortnight,budget_fortnight_start) ON public.tenants TO cocinacore_runtime_rls;
