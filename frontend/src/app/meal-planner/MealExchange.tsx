'use client';

import { useState } from 'react';
import type { StructuredMealPlan, StructuredMealType } from '@/lib/meal-planner/structured-plan';
import type { MealConsumptionPayload } from '@/lib/meal-planner/consumption';
import { eligibleSwapDays, swapPlannedMeals } from '@/lib/meal-planner/weekly-view';
import { weeklyMealLabels } from './WeeklyOverview';

export function MealExchange({ plan, consumptions, disabled, onExchange }: {
  plan: StructuredMealPlan;
  consumptions: MealConsumptionPayload;
  disabled: boolean;
  onExchange: (mealType: StructuredMealType, first: number, second: number) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [mealType, setMealType] = useState<StructuredMealType>('lunch');
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  if (!plan.schedule?.portionConfirmation && (!plan.proposedStartDate || plan.schedule)) return null;
  const eligible = eligibleSwapDays(plan, consumptions, mealType, new Date());
  const preview = swapPlannedMeals(plan, consumptions, mealType, Number(first), Number(second), new Date());
  return <section className="mt-3 rounded-xl border border-bistro-border p-3">
    <button type="button" aria-expanded={open} disabled={disabled} onClick={() => setOpen(!open)} className="min-h-11 font-semibold text-bistro-action-primary disabled:opacity-50">Cambiar comidas de día</button>
    {open && <div className="grid gap-3">
      <p className="text-sm text-bistro-text-secondary">Elegí dos comidas del mismo tipo. Se conservan ingredientes y porciones; no se registran compras ni consumos.</p>
      <label className="grid gap-1 text-sm font-semibold">Tipo de comida
        <select value={mealType} disabled={disabled} onChange={(event) => { setMealType(event.target.value as StructuredMealType); setFirst(''); setSecond(''); }} className="min-h-11 rounded-lg border border-bistro-border px-2">
          {(['breakfast', 'lunch', 'dinner'] as const).map((type) => <option key={type} value={type}>{weeklyMealLabels[type]}</option>)}
        </select>
      </label>
      {eligible.length < 2 && <p className="text-sm text-bistro-text-secondary">No hay dos comidas futuras disponibles para intercambiar. Las comidas cocinadas, pasadas y vinculadas están protegidas.</p>}
      {([['Primera comida', first, setFirst], ['Segunda comida', second, setSecond]] as const).map(([label, value, setValue]) =>
        <label key={label} className="grid gap-1 text-sm font-semibold">{label}
          <select value={value} disabled={disabled} onChange={(event) => setValue(event.target.value)} className="min-h-11 min-w-0 rounded-lg border border-bistro-border px-2">
            <option value="">Elegir día</option>
            {eligible.map((day) => <option key={day.dayIndex} value={day.dayIndex}>Día {day.dayIndex} · {day.meals.find((meal) => meal.mealType === mealType)?.title}</option>)}
          </select>
        </label>)}
      <button type="button" disabled={disabled || !preview} onClick={() => { if (preview) void onExchange(mealType, Number(first), Number(second)); }} className="min-h-11 rounded-lg bg-bistro-action-primary px-3 font-semibold text-white disabled:opacity-50">Confirmar intercambio</button>
    </div>}
  </section>;
}
