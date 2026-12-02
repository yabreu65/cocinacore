'use client';

import { useState } from 'react';
import type { StructuredMealPlan, StructuredMealType } from '@/lib/meal-planner/structured-plan';
import type { MealConsumptionPayload } from '@/lib/meal-planner/consumption';
import { plannedCalendarDate, weeklyGroups } from '@/lib/meal-planner/weekly-view';

export const weeklyMealLabels: Record<StructuredMealType, string> = { breakfast: 'Desayuno', lunch: 'Almuerzo', dinner: 'Cena' };

export function WeeklyOverview({ plan, consumptions }: { plan: StructuredMealPlan; consumptions: MealConsumptionPayload }) {
  const [selectedWeek, setSelectedWeek] = useState(0);
  const weeks = weeklyGroups(plan);
  const week = Math.min(selectedWeek, Math.max(0, weeks.length - 1));
  const days = weeks[week] ?? [];
  return (
    <section aria-label="Vista semanal del menú" className="mt-4 rounded-2xl border border-bistro-border bg-bistro-page p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bistro-heading text-lg font-semibold">Mi semana</h3>
        {weeks.length > 1 && <label className="text-sm font-semibold">Semana <select aria-label="Semana del menú" value={week} onChange={(event) => setSelectedWeek(Number(event.target.value))} className="ml-2 min-h-11 rounded-lg border border-bistro-border bg-white px-2">
          {weeks.map((_, index) => <option key={index} value={index}>{index + 1} de {weeks.length}</option>)}
        </select></label>}
      </div>
      <p className="mt-1 text-xs text-bistro-text-secondary">{plan.schedule ? 'Tocá un día para ver ingredientes y preparación.' : 'Vista del menú propuesto. Confirmá la fecha para asignar días del calendario.'}</p>
      <div className="mt-3 grid gap-2">
        {days.map((day) => {
          const date = plannedCalendarDate(plan, day.dayIndex);
          return <div key={day.dayIndex} className="grid gap-2 rounded-xl border border-bistro-border bg-white p-3 sm:grid-cols-[8rem_repeat(3,minmax(0,1fr))]">
            <a href={'#planner-day-' + day.dayIndex} className="inline-flex min-h-11 flex-col justify-center font-semibold text-bistro-action-primary underline underline-offset-2">
              {date ? new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z')) : 'Día ' + day.dayIndex}
              <span className="text-xs font-normal">Ver detalle</span>
            </a>
            {(['breakfast', 'lunch', 'dinner'] as const).map((mealType) => {
              const meal = day.meals.find((candidate) => candidate.mealType === mealType);
              return <div key={mealType} className="min-w-0">
                <p className="text-xs font-semibold text-bistro-text-secondary">{weeklyMealLabels[mealType]}</p>
                <p className="break-words text-sm">{meal?.title ?? 'Sin información'}</p>
                {consumptions[day.dayIndex + ':' + mealType] && <p className="text-xs font-semibold text-bistro-success">Ya preparado</p>}
              </div>;
            })}
          </div>;
        })}
      </div>
    </section>
  );
}
