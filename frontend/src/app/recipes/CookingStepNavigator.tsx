'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CookingInstructionStep } from '@/lib/cooking-session';
import CookingTools from './CookingTools';

type Ingredient = { name: string; quantityLabel?: string };
type Props = {
  steps: readonly CookingInstructionStep[];
  ingredients?: readonly Ingredient[];
  summary?: ReactNode;
  renderStepHelp?: (stepIndex: number) => ReactNode;
};

export default function CookingStepNavigator({ steps, ingredients = [], summary, renderStepHelp }: Props) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [finished, setFinished] = useState(false);
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const heading = useRef<HTMLHeadingElement>(null);
  const startButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) heading.current?.focus();
    else if (wasOpen.current) startButton.current?.focus();
    wasOpen.current = open;
  }, [open, step, finished]);

  if (!steps.length || steps.length > 100) return summary ?? null;
  const current = steps[step];
  if (!current) return summary ?? null;

  function exit() {
    if (!window.confirm('¿Salir del modo cocina? Se perderán el avance local y el temporizador.')) return;
    setOpen(false);
    setStep(0);
    setFinished(false);
    setChecked(new Set());
  }

  return <section aria-label="Modo cocina" className="mt-4 rounded-2xl border border-bistro-border bg-white p-4">
    <h2 className="font-bistro-heading text-xl font-semibold">Modo cocina</h2>
    {!open ? <>
      <p className="mt-1 text-sm text-bistro-text-secondary">Seguí la preparación un paso a la vez, con ingredientes y temporizador a mano.</p>
      <button ref={startButton} type="button" onClick={() => setOpen(true)} className="mt-3 min-h-12 w-full rounded-xl bg-bistro-action-primary px-4 font-semibold text-white">Iniciar modo cocina</button>
      {summary && <div className="mt-4">{summary}</div>}
    </> : <div className="mt-4 grid gap-4">
      {ingredients.length > 0 && <details className="rounded-xl border border-bistro-border p-3">
        <summary className="min-h-11 cursor-pointer font-semibold">Ingredientes preparados ({checked.size}/{ingredients.length})</summary>
        <ul className="divide-y divide-bistro-border">
          {ingredients.map((ingredient, index) => <li key={index}>
            <label className="flex min-h-11 items-center gap-3 py-2">
              <input type="checkbox" checked={checked.has(index)} onChange={event => {
                const selected = event.target.checked;
                setChecked(previous => { const next = new Set(previous); if (selected) next.add(index); else next.delete(index); return next; });
              }} className="size-5 shrink-0 accent-bistro-action-primary" />
              <span className="min-w-0 break-words">{ingredient.name}{ingredient.quantityLabel ? ' · ' + ingredient.quantityLabel : ''}</span>
            </label>
          </li>)}
        </ul>
      </details>}
      <div className="rounded-xl bg-bistro-page p-4 sm:p-5">
        {finished ? <>
          <h3 ref={heading} tabIndex={-1} className="text-xl font-semibold">Preparación terminada</h3>
          <p className="mt-2 text-sm">Terminaste el recorrido. Revisá el punto de cocción antes de servir. El inventario no se modificó.</p>
          <button type="button" onClick={() => setFinished(false)} className="mt-3 min-h-11 rounded-xl border border-bistro-border bg-white px-3 font-semibold text-bistro-action-primary">Volver al último paso</button>
        </> : <>
          <p aria-live="polite" className="text-sm font-semibold">Paso {step + 1} de {steps.length}</p>
          <progress aria-label="Progreso de la receta" value={step + 1} max={steps.length} className="mt-2 h-2 w-full accent-bistro-action-primary" />
          <h3 ref={heading} tabIndex={-1} className="mt-3 text-xl font-semibold">{current.title}</h3>
          <p className="mt-3 whitespace-pre-wrap break-words text-lg leading-relaxed">{current.instruction}</p>
          {renderStepHelp?.(current.index)}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" disabled={step === 0} onClick={() => setStep(value => Math.max(0, value - 1))} className="min-h-12 rounded-xl border border-bistro-border bg-white px-3 font-semibold disabled:opacity-50">Paso anterior</button>
            <button type="button" onClick={() => { if (step + 1 === steps.length) setFinished(true); else setStep(value => value + 1); }} className="min-h-12 rounded-xl bg-bistro-action-primary px-3 font-semibold text-white">{step + 1 === steps.length ? 'Terminar recorrido' : 'Siguiente paso'}</button>
          </div>
        </>}
      </div>
      <details className="rounded-xl border border-bistro-border bg-white p-3">
        <summary className="min-h-11 cursor-pointer font-semibold">Temporizador y pantalla activa</summary>
        <CookingTools />
      </details>
      <button type="button" onClick={exit} className="min-h-11 rounded-xl border border-bistro-border px-3 font-semibold">Salir del modo cocina</button>
      <p className="text-xs text-bistro-text-secondary">El avance es local a esta página. Terminar el recorrido no registra consumo.</p>
    </div>}
  </section>;
}
