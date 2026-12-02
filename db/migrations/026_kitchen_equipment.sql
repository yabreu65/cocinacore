-- Dedicated optional household equipment; 025 is attested by the runner.
ALTER TABLE public.user_culinary_profiles
  ADD COLUMN kitchen_equipment text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD CONSTRAINT user_culinary_profiles_kitchen_equipment_check CHECK (
    cardinality(kitchen_equipment) <= 10
    AND (array_ndims(kitchen_equipment) IS NULL OR array_ndims(kitchen_equipment) = 1)
    AND array_position(kitchen_equipment, NULL::text) IS NULL
    AND kitchen_equipment <@ ARRAY['stovetop','oven','microwave','air_fryer','blender','mixer','food_processor','pressure_cooker','slow_cooker','grill']::text[]
  );

GRANT UPDATE (kitchen_equipment) ON public.user_culinary_profiles TO cocinacore_runtime_rls;
