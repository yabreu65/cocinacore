-- Retire a pantry lot without deleting its historical movement or purchase links.
ALTER TABLE public.recipe_inventory_items ADD COLUMN archived_at timestamptz;
GRANT UPDATE (archived_at) ON public.recipe_inventory_items TO cocinacore_runtime_rls;
