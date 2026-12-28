'use client';

import { lazy, Suspense, useState } from 'react';
import { recipeMeasureInput, type RecipeMeasureIngredient } from '@/lib/smartmeasure/recipe-measure';

const RecipeMeasurePanel = lazy(() => import('../smartmeasure/RecipeMeasurePanel'));

export default function RecipeMeasureButton({ original, scaled }: {
  original: RecipeMeasureIngredient;
  scaled: RecipeMeasureIngredient;
}) {
  const [open, setOpen] = useState(false);
  const input = recipeMeasureInput(scaled);
  if (!input) return null;

  return (
    <div className="ml-5 grid min-w-0 gap-2">
      <button type="button" aria-label={(open ? 'Cerrar estimación de ' : 'Estimar gramos de ') + scaled.name} aria-expanded={open} onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center justify-self-start rounded-lg px-2 text-sm font-semibold text-bistro-action-primary">
        {open ? 'Cerrar estimación' : 'Estimar gramos'}
      </button>
      {open && <Suspense fallback={<p role="status" className="text-sm text-bistro-text-secondary">Cargando medidas inteligentes…</p>}>
        <RecipeMeasurePanel name={scaled.name} original={original} input={input} />
      </Suspense>}
    </div>
  );
}
