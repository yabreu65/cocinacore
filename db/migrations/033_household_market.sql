-- Typed family market items. Existing rows retain their historical food behavior.
ALTER TABLE public.recipe_inventory_items
  ADD COLUMN item_kind text NOT NULL DEFAULT 'food';
ALTER TABLE public.recipe_inventory_items ADD CONSTRAINT inventory_item_kind_check
  CHECK (item_kind IN ('food', 'household'));
ALTER TABLE public.shopping_list_items
  ADD COLUMN item_kind text NOT NULL DEFAULT 'food';
ALTER TABLE public.shopping_list_items ADD CONSTRAINT shopping_item_kind_check
  CHECK (item_kind IN ('food', 'household'));
-- Existing shopping operations update only these four columns. Restrict updates
-- so a non-food item cannot be reclassified after it enters the list.
REVOKE UPDATE ON public.shopping_list_items FROM cocinacore_runtime_rls;
GRANT UPDATE (status, transfer_inventory_item_id, transferred_at, updated_at)
  ON public.shopping_list_items TO cocinacore_runtime_rls;
