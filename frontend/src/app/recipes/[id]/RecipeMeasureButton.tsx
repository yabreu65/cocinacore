'use client';

import { lazy, Suspense, useState } from 'react';
import { recipeMassInput } from '@/lib/smartmeasure/recipe-mass-measure';
import { recipeMeasureInput, type RecipeMeasureIngredient } from '@/lib/smartmeasure/recipe-measure';

const RecipeMeasurePanel = lazy(() => import('../smartmeasure/RecipeMeasurePanel'));
const RecipeMassMeasurePanel = lazy(() => import('../smartmeasure/RecipeMassMeasurePanel'));

export default function RecipeMeasureButton({ original, scaled }: {
  original: RecipeMeasureIngredient;
  scaled: RecipeMeasureIngredient;
}) {
  const [open, setOpen] = useState(false);
  const input = recipeMeasureInput(scaled);
  const massInput = recipeMassInput(scaled);
  if (!input && !massInput) return null;
  const action = massInput ? '¿Cómo medir sin balanza?' : 'Estimar gramos';
  const accessibleAction = massInput ? 'Cómo medir sin balanza de ' : 'Estimar gramos de ';

  return (
    <div className="ml-5 grid min-w-0 gap-2">
      <button type="button" aria-label={(open ? 'Cerrar estimación de ' : accessibleAction) + scaled.name} aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center justify-self-start rounded-lg px-2 text-sm font-semibold text-bistro-action-primary">
        {open ? 'Cerrar estimación' : action}
      </button>
      {open && <Suspense fallback={<p role="status" className="text-sm text-bistro-text-secondary">Cargando medidas inteligentes…</p>}>
        {massInput ? <RecipeMassMeasurePanel name={scaled.name} original={original} input={massInput} /> : input && <RecipeMeasurePanel name={scaled.name} original={original} input={input} />}
      </Suspense>}
    </div>
  );
}
