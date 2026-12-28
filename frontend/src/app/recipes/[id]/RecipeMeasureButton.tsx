'use client';

import { lazy, Suspense, useState } from 'react';
import { volumeEquivalents } from '@/lib/smartmeasure/volume-equivalents';
import type { KitchenProfile } from '@/lib/smartmeasure/kitchen-volume';
import { recipeMassInput } from '@/lib/smartmeasure/recipe-mass-measure';
import { recipeMeasureInput, type RecipeMeasureIngredient } from '@/lib/smartmeasure/recipe-measure';

const RecipeMeasurePanel = lazy(() => import('../smartmeasure/RecipeMeasurePanel'));
const RecipeMassMeasurePanel = lazy(() => import('../smartmeasure/RecipeMassMeasurePanel'));

export default function RecipeMeasureButton({ original, scaled, profile = 'us-kitchen' }: {
  original: RecipeMeasureIngredient;
  scaled: RecipeMeasureIngredient;
  profile?: KitchenProfile;
}) {
  const [open, setOpen] = useState(false);
  const input = recipeMeasureInput(scaled);
  const massInput = recipeMassInput(scaled);
  if (!input && !massInput) return null;
  const equivalents = input ? volumeEquivalents(input, profile) : [];
  const action = massInput ? '¿Cómo medir sin balanza?' : 'Estimar gramos';
  const accessibleAction = massInput ? 'Cómo medir sin balanza de ' : 'Estimar gramos de ';

  return (
    <div className="ml-5 grid min-w-0 gap-2">
      {equivalents.length > 0 && <p className="text-sm text-bistro-text-secondary">
        <span className="font-semibold text-bistro-text-primary">Equivale a </span>{equivalents.join(' · ')}
      </p>}
      <button type="button" aria-label={(open ? 'Cerrar estimación de ' : accessibleAction) + scaled.name} aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center justify-self-start rounded-lg px-2 text-sm font-semibold text-bistro-action-primary">
        {open ? 'Cerrar estimación' : action}
      </button>
      {open && <Suspense fallback={<p role="status" className="text-sm text-bistro-text-secondary">Cargando medidas inteligentes…</p>}>
        {massInput ? <RecipeMassMeasurePanel name={scaled.name} original={original} input={massInput} profile={profile} /> : input && <RecipeMeasurePanel name={scaled.name} original={original} input={input} recipeProfile={profile} />}
      </Suspense>}
    </div>
  );
}
