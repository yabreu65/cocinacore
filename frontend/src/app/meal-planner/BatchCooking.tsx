'use client';

import { useState, useRef } from 'react';
import { CookingPot, ChevronDown, Refrigerator, Snowflake } from 'lucide-react';
import type { StructuredMealPlan } from '@/lib/meal-planner/structured-plan';
import type { MealConsumptionPayload } from '@/lib/meal-planner/consumption';
import { pendingDishes, organizeBatch, type BatchDish } from '@/lib/meal-planner/batch-cooking';
import { weeklyMealLabels } from './WeeklyOverview';

const calendar = new Intl.DateTimeFormat('es-AR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});
const amount = new Intl.NumberFormat('es-AR', { maximumSignificantDigits: 14 });
const button =
  'min-h-12 w-full rounded-xl bg-bistro-action-primary px-3 font-semibold text-white disabled:opacity-50';
function DishLabel({ dish }: { dish: BatchDish }) {
  return (
    <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
      <span className="block text-xs text-bistro-text-secondary">
        {calendar.format(new Date(dish.date + 'T00:00:00Z'))} ·{' '}
        {weeklyMealLabels[dish.meal.mealType]}
      </span>
      <strong>{dish.meal.title}</strong>
      {dish.meal.prepMinutes != null && (
        <span className="ml-2 whitespace-nowrap text-xs text-bistro-text-secondary">
          {dish.meal.prepMinutes} min
        </span>
      )}
    </span>
  );
}
export default function BatchCooking({
  plan,
  week,
  consumptions,
}: {
  plan: StructuredMealPlan;
  week: number;
  consumptions: MealConsumptionPayload;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [started, setStarted] = useState(false);
  const [done, setDone] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const people = plan.schedule?.portionConfirmation?.peopleCount;
  if (!people) return null;
  const dishes = pendingDishes(plan, week, consumptions, new Date());
  const batch = organizeBatch(dishes.filter((d) => selected.includes(d.key)));
  const count = batch.order.length;
  const ready = batch.order.filter((d) => done.includes(d.key)).length;
  const toggle = (keys: string[], key: string) =>
    keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key];
  function switchView(active: boolean) {
    setStarted(active);
    requestAnimationFrame(() => heading.current?.focus());
  }
  return (
    <details className="group mt-3 rounded-2xl border border-bistro-border bg-white text-sm text-bistro-text-primary">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 p-3 font-semibold text-bistro-action-primary">
        <CookingPot aria-hidden size={22} />
        Cocinar por lotes
        <ChevronDown aria-hidden className="ml-auto group-open:rotate-180" size={18} />
      </summary>
      <div className="grid gap-3 px-3 pb-3 [overflow-wrap:anywhere]">
        <h3
          tabIndex={-1}
          ref={heading}
          className="scroll-mt-24 font-bistro-heading text-xl font-semibold"
        >
          {started && count > 0 ? 'Mi cocina' : '¿Qué quieres adelantar?'}
        </h3>
        {!started || !count ? (
          <>
            <p>
              Elige los platos que vas a preparar juntos.
              {plan.days.some((day) => day.meals.some((meal) => meal.recipeRef)) &&
                ' Las recetas vinculadas se preparan por separado.'}
            </p>
            {!dishes.length ? (
              <p>Sin platos pendientes para esta tanda.</p>
            ) : (
              <>
                <div className="grid max-h-72 overflow-y-auto divide-y divide-bistro-border rounded-xl border border-bistro-border">
                  {dishes.map((d) => (
                    <label
                      key={d.key}
                      className="flex min-h-14 cursor-pointer items-center gap-3 p-3 has-checked:bg-bistro-page"
                    >
                      <input
                        type="checkbox"
                        className="size-5 shrink-0 accent-bistro-action-primary"
                        checked={selected.includes(d.key)}
                        onChange={() => {
                          setSelected((prev) => toggle(prev, d.key));
                          setDone((prev) => prev.filter((key) => key !== d.key));
                        }}
                      />
                      <DishLabel dish={d} />
                    </label>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={!count}
                  className={button}
                  onClick={() => switchView(true)}
                >
                  Organizar mi cocina {count > 0 && '(' + count + ')'}
                </button>
              </>
            )}
          </>
        ) : (
          <>
            <p>
              {count} {count === 1 ? 'plato' : 'platos'} para {people}{' '}
              {people === 1 ? 'persona' : 'personas'} ·{' '}
              {batch.minutes === null
                ? 'Tiempo total sin estimar'
                : batch.minutes + ' min si cocinas un plato a la vez'}
            </p>
            <button
              type="button"
              className="min-h-11 justify-self-start font-semibold text-bistro-action-primary underline"
              onClick={() => switchView(false)}
            >
              Cambiar platos
            </button>
            <div className="rounded-xl bg-bistro-page p-3">
              <h4 className="mb-2 font-semibold">1. Reúne los ingredientes</h4>
              <ul>
                {batch.ingredients.map(({ name, quantity, unit }, i) => (
                  <li key={i} className="flex flex-wrap justify-between gap-x-3 py-1">
                    <span>{name}</span>
                    <strong>
                      {amount.format(quantity)} {unit}
                    </strong>
                  </li>
                ))}
              </ul>
              {!!batch.review.length && (
                <>
                  <p className="mt-2 font-semibold">Revisa estas cantidades por separado</p>
                  <ul>
                    {batch.review.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <h4 className="font-semibold">2. Prepara y separa por día</h4>
            <div className="grid gap-2">
              <div
                role="status"
                className="flex justify-between font-semibold text-bistro-action-primary"
              >
                <span>
                  {ready === count ? '¡Tanda lista!' : ready + ' de ' + count + ' platos'}
                </span>
                <span>{Math.round((100 * ready) / count)}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Platos preparados"
                aria-valuemin={0}
                aria-valuemax={count}
                aria-valuenow={ready}
                className="h-2 overflow-hidden rounded-full bg-bistro-border"
              >
                <div
                  className="h-full rounded-full bg-bistro-action-primary"
                  style={{ width: (100 * ready) / count + '%' }}
                />
              </div>
            </div>
            <p className="text-xs text-bistro-text-secondary">
              Las marcas duran solo en esta vista y no afectan tu despensa.
            </p>
            <div className="rounded-xl bg-bistro-page p-3">
              <h5 className="font-semibold">Si cocinas hoy</h5>
              <p>
                Divide la comida cocida en porciones pequeñas. Enfría y guarda en la primera hora,
                especialmente si lleva arroz.
              </p>
            </div>
            {batch.order.map((d) => (
              <div key={d.key} className="rounded-xl border border-bistro-border p-3">
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-bistro-action-primary"
                    checked={done.includes(d.key)}
                    onChange={() => setDone((prev) => toggle(prev, d.key))}
                  />
                  <DishLabel dish={d} />
                </label>
                <ul className="mt-1 text-bistro-text-secondary">
                  {d.meal.ingredients.map(({ name, quantity, unit }, i) => (
                    <li key={i}>
                      {name} ·{' '}
                      {quantity && unit ? amount.format(quantity) + ' ' + unit : 'Revisar cantidad'}
                    </li>
                  ))}
                </ul>
                {d.forToday ? (
                  <p className="mt-2 flex items-start gap-2 rounded-lg bg-emerald-50 p-2 text-emerald-900">
                    <Refrigerator size={18} className="shrink-0" aria-hidden />
                    <span>
                      <strong>Heladera · 5 °C o menos</strong>
                      <br />
                      Si no lo sirves ahora, guárdalo para hoy.
                    </span>
                  </p>
                ) : (
                  <p className="mt-2 flex items-start gap-2 rounded-lg bg-sky-50 p-2 text-sky-900">
                    <Snowflake size={18} className="shrink-0" aria-hidden />
                    <span>
                      <strong>Freezer · −18 °C</strong>
                      <br />
                      Congela hoy si el plato lo permite. Si no, prepáralo el día que lo vas a
                      comer.
                    </span>
                  </p>
                )}
              </div>
            ))}
            <button
              type="button"
              className={button}
              onClick={() => {
                setSelected([]);
                setDone([]);
                switchView(false);
              }}
            >
              Organizar otra tanda
            </button>
          </>
        )}
      </div>
    </details>
  );
}
