'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { StructuredMealPlan, StructuredMealType } from '@/lib/meal-planner/structured-plan';
import type { MealConsumptionPayload } from '@/lib/meal-planner/consumption';
import { plannedCalendarDate, weeklyGroups } from '@/lib/meal-planner/weekly-view';

export const weeklyMealLabels: Record<StructuredMealType, string> = {
  breakfast: 'Desayuno',
  lunch: 'Almuerzo',
  dinner: 'Cena',
};

export function WeeklyOverview({
  plan,
  previewStartDate,
  consumptions,
  selectedDay,
  onSelectDay,
  selectedWeek,
  onSelectWeek,
  disabled = false,
}: {
  plan: StructuredMealPlan;
  previewStartDate?: string;
  consumptions: MealConsumptionPayload;
  selectedDay: number;
  selectedWeek: number;
  onSelectDay: (day: number) => void;
  onSelectWeek: (week: number) => void;
  disabled?: boolean;
}) {
  const weeks = weeklyGroups(plan);
  const week = Math.min(selectedWeek, Math.max(0, weeks.length - 1));
  const days = weeks[week] ?? [];
  const fullDate = (date: string) =>
    new Intl.DateTimeFormat('es-AR', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
      timeZone: 'UTC',
    }).format(new Date(date + 'T00:00:00Z'));
  const first = days[0] && plannedCalendarDate(plan, days[0].dayIndex, previewStartDate);
  const last = days.length && plannedCalendarDate(plan, days[days.length - 1].dayIndex, previewStartDate);
  return (
    <section
      aria-label="Vista semanal del menú"
      className="mt-4 rounded-2xl border border-bistro-border bg-bistro-page p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-bistro-heading text-lg font-semibold">Mi semana</h3>
        {weeks.length > 1 && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Semana anterior"
              disabled={disabled || week === 0}
              onClick={() => onSelectWeek(week - 1)}
              className="grid size-11 place-items-center rounded-lg border border-bistro-border bg-white disabled:opacity-50"
            >
              <ChevronLeft size={18} />
            </button>
            <select
              aria-label="Semana del menú"
              disabled={disabled}
              value={week}
              onChange={(event) => onSelectWeek(Number(event.target.value))}
              className="min-h-11 rounded-lg border border-bistro-border bg-white px-2 text-sm"
            >
              {weeks.map((_, index) => (
                <option key={index} value={index}>
                  {index + 1} de {weeks.length}
                </option>
              ))}
            </select>
            <button
              type="button"
              aria-label="Semana siguiente"
              disabled={disabled || week === weeks.length - 1}
              onClick={() => onSelectWeek(week + 1)}
              className="grid size-11 place-items-center rounded-lg border border-bistro-border bg-white disabled:opacity-50"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </div>
      <p className="mt-1 text-xs text-bistro-text-secondary">
        {first && last
          ? fullDate(first) + ' – ' + fullDate(last) + (plan.schedule?.portionConfirmation ? '' : ' · propuesta')
          : 'Propuesta sin fecha de inicio confirmada'}
      </p>
      <div className="mt-3 grid grid-cols-7 gap-1">
        {days.map((day) => {
          const date = plannedCalendarDate(plan, day.dayIndex, previewStartDate);
          const complete =
            day.meals.length > 0 &&
            day.meals.every((meal) => !!consumptions[day.dayIndex + ':' + meal.mealType]);
          return (
            <a
              key={day.dayIndex}
              href={'#planner-day-' + day.dayIndex}
              aria-label={date ? fullDate(date) : 'Día ' + day.dayIndex}
              aria-current={day.dayIndex === selectedDay ? 'date' : undefined}
              aria-disabled={disabled}
              onClick={(event) => {
                event.preventDefault();
                if (!disabled) onSelectDay(day.dayIndex);
              }}
              className={
                'flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-lg border px-0.5 py-2 text-center ' +
                (day.dayIndex === selectedDay
                  ? 'border-bistro-inverse bg-bistro-inverse text-white'
                  : 'border-bistro-border bg-white text-bistro-text-primary') +
                ' ' +
                (disabled ? 'cursor-not-allowed opacity-60' : '')
              }
            >
              <span className="text-[10px]">
                {date
                  ? new Intl.DateTimeFormat('es-AR', { weekday: 'short', timeZone: 'UTC' }).format(
                      new Date(date + 'T00:00:00Z')
                    )
                  : 'Día'}
              </span>
              <strong className="text-base">{date ? Number(date.slice(-2)) : day.dayIndex}</strong>
              {complete && (
                <span aria-label="Día preparado" className="text-xs">
                  ✓
                </span>
              )}
            </a>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-bistro-text-secondary">
        Seleccioná un día para ver sus comidas.
      </p>
    </section>
  );
}
