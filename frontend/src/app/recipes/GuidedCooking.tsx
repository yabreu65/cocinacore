'use client';

import { useState } from 'react';
import type { CookingIntentPreview } from '@/lib/cooking-intent-preview';
import CookingTools from './CookingTools';
import CookingTeacherPanel from './CookingTeacherPanel';

export default function GuidedCooking({ preview }: { preview: CookingIntentPreview }) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [finished, setFinished] = useState(false);
  const [checked, setChecked] = useState<Set<number>>(new Set());
  if (preview.source !== 'saved_recipe' || preview.status === 'blocked' || preview.restrictions.status !== 'clear' || !preview.steps.length) return null;
  const current = preview.steps[step];
  const originalPortions = preview.portions.original === preview.portions.requested;
  return <section aria-label="Modo cocina" className="mt-4 rounded-2xl border border-bistro-border bg-white p-4">
    <h2 className="font-bistro-heading text-xl font-semibold">Modo cocina</h2>
    <p className="mt-1 text-sm text-bistro-text-secondary">Cociná paso a paso sin crear un menú. Revisá ingredientes, etiquetas y cantidades: la receta no certifica ausencia de alérgenos.</p>
    {!open ? <button type="button" onClick={() => setOpen(true)} className="mt-3 min-h-12 w-full rounded-xl bg-bistro-action-primary px-4 font-semibold text-white">Iniciar modo cocina</button> : <div className="mt-4 grid gap-4">
      <details className="rounded-xl border border-bistro-border p-3">
        <summary className="min-h-11 cursor-pointer font-semibold">Ingredientes preparados ({checked.size}/{preview.ingredients.length})</summary>
        <ul className="divide-y divide-bistro-border">
          {preview.ingredients.map((ingredient, index) => <li key={index}>
            <label className="flex min-h-11 items-center gap-3 py-2">
              <input type="checkbox" checked={checked.has(index)} onChange={(event) => { const selected = event.target.checked; setChecked((previous) => { const next = new Set(previous); if (selected) next.add(index); else next.delete(index); return next; }); }} className="size-5 shrink-0 accent-bistro-action-primary" />
              <span className="min-w-0 break-words">{ingredient.name} · {ingredient.requiredQuantity ?? 'Cantidad por revisar'} {ingredient.requiredUnit === 'unknown' ? '' : ingredient.requiredUnit}</span>
            </label>
          </li>)}
        </ul>
      </details>
      {finished ? <div className="rounded-xl bg-bistro-page p-4">
        <h3 className="text-xl font-semibold">Preparación terminada</h3>
        <p className="mt-2 text-sm">Terminaste el recorrido de la receta. No se registró consumo ni se modificó el inventario.</p>
        <button type="button" onClick={() => setFinished(false)} className="mt-3 min-h-11 font-semibold text-bistro-action-primary underline">Volver al último paso</button>
      </div> : <div className="rounded-xl bg-bistro-page p-4">
        <p aria-live="polite" className="text-sm font-semibold">Paso {step + 1} de {preview.steps.length}</p>
        <progress aria-label="Progreso de la receta" value={step + 1} max={preview.steps.length} className="mt-2 h-2 w-full accent-bistro-action-primary" />
        <h3 className="mt-3 break-words text-xl font-semibold">{current.title}</h3>
        <p className="mt-3 whitespace-pre-wrap break-words text-lg leading-relaxed">{current.instruction}</p>
        {originalPortions ? <div className="mt-4"><CookingTeacherPanel key={preview.recipeVersion.versionId + ':' + current.index} standalone={{ ...preview.recipeVersion, stepIndex: current.index }} /></div> : <p className="mt-3 text-sm text-bistro-text-secondary">El tutor contextual está disponible con las porciones originales de la receta.</p>}
        <div className="mt-4 grid grid-cols-2 gap-2">
          <button type="button" disabled={step === 0} onClick={() => setStep((value) => Math.max(0, value - 1))} className="min-h-12 rounded-xl border border-bistro-border bg-white px-3 font-semibold disabled:opacity-50">Paso anterior</button>
          <button type="button" onClick={() => { if (step + 1 === preview.steps.length) setFinished(true); else setStep((value) => value + 1); }} className="min-h-12 rounded-xl bg-bistro-action-primary px-3 font-semibold text-white">{step + 1 === preview.steps.length ? 'Terminar recorrido' : 'Siguiente paso'}</button>
        </div>
      </div>}
      <CookingTools />
      <button type="button" onClick={() => { if (window.confirm('¿Salir del modo cocina? Se perderán el avance local y el temporizador.')) { setOpen(false); setStep(0); setFinished(false); setChecked(new Set()); } }} className="min-h-11 rounded-xl border border-bistro-border px-3 font-semibold">Salir del modo cocina</button>
      <p className="text-xs text-bistro-text-secondary">El avance es local a esta página. Para registrar consumo real, asociá la receta a una comida del menú.</p>
    </div>}
  </section>;
}
