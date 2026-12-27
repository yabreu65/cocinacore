'use client';

import { useState } from 'react';
import {
  convertFilledSpoon, publishedSpoonFoods, publishedSpoonGrams, publishedSpoonSource,
  type Spoon, type SpoonDirection, type SpoonFill,
} from '@/lib/smartmeasure/filled-spoons';
import { formatMeasureNumber, unitLabel } from './presentation';

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base text-bistro-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bistro-action-primary';
const label = 'grid min-w-0 gap-1.5 text-sm font-semibold text-bistro-text-primary';

export default function FilledSpoonCalculator() {
  const [foodId, setFoodId] = useState('');
  const [otherFood, setOtherFood] = useState('');
  const [spoon, setSpoon] = useState<Spoon>('tablespoon');
  const [fill, setFill] = useState<SpoonFill>('level');
  const [personal, setPersonal] = useState(false);
  const [gramsPerSpoon, setGramsPerSpoon] = useState('');
  const [amount, setAmount] = useState('1,5');
  const [direction, setDirection] = useState<SpoonDirection>('spoons-to-grams');
  const food = publishedSpoonFoods.find((entry) => entry.id === foodId);
  const foodName = food?.label ?? (foodId === 'other' ? otherFood.trim() : '');
  const published = publishedSpoonGrams(foodId, spoon, fill);
  const publication = publishedSpoonSource(foodId);
  const usePersonal = personal || published === null;
  const result = foodName ? convertFilledSpoon({
    amount, spoon, fill, direction,
    reference: usePersonal ? { kind: 'personal', gramsPerSpoon } : { kind: 'published', foodId },
  }) : null;

  function resetReference() {
    setPersonal(false);
    setGramsPerSpoon('');
  }

  const fillLabel = { level: 'rasa', rounded: 'redondeada', heaped: 'colmada' }[fill];
  const spoonLabel = unitLabel(spoon, true);
  const spoonPlural = unitLabel(spoon);

  return (
    <section aria-label="Cucharas con llenado" className="grid min-w-0 gap-4">
      <div className="grid min-w-0 gap-4 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-6">
        <div>
          <h2 className="font-bistro-heading text-xl font-semibold text-bistro-text-primary">Cucharas con llenado</h2>
          <p className="mt-1 text-sm text-bistro-text-secondary">Elegí cómo llenaste la cuchara. El peso cambia según el alimento y el utensilio.</p>
        </div>
        <div className={label}>
          <label htmlFor="filled-food">Alimento</label>
          <select id="filled-food" className={field} value={foodId} onChange={(event) => {
            setFoodId(event.target.value); setOtherFood(''); resetReference();
          }}>
            <option value="">Elegí un alimento</option>
            {publishedSpoonFoods.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
            <option value="other">Otro alimento</option>
          </select>
        </div>
        {foodId === 'other' && <label className={label}>
          Nombre del alimento
          <input className={field} value={otherFood} maxLength={80} onChange={(event) => {
            setOtherFood(event.target.value); setGramsPerSpoon('');
          }} />
        </label>}
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <div className={label}>
            <label htmlFor="filled-spoon">Cuchara</label>
            <select id="filled-spoon" className={field} value={spoon} onChange={(event) => {
              setSpoon(event.target.value as Spoon); resetReference();
            }}>
              <option value="tablespoon">Cucharada</option>
              <option value="teaspoon">Cucharadita</option>
            </select>
          </div>
          <div className={label}>
            <label htmlFor="filled-fill">Llenado</label>
            <select id="filled-fill" className={field} value={fill} onChange={(event) => {
              setFill(event.target.value as SpoonFill); resetReference();
            }}>
              <option value="level">Rasa</option>
              <option value="rounded">Redondeada</option>
              <option value="heaped">Colmada</option>
            </select>
          </div>
        </div>
        <p className="text-xs text-bistro-text-secondary">
          Rasa queda al borde. Redondeada forma una pequeña curva. Colmada lleva un montículo mayor.
        </p>
        {foodName && published !== null && <label className="flex min-h-11 items-center gap-2 text-sm font-semibold text-bistro-text-primary">
          <input type="checkbox" className="size-5 accent-bistro-action-primary" checked={personal} onChange={(event) => {
            setPersonal(event.target.checked); setGramsPerSpoon('');
          }} /> Usar mi propia referencia
        </label>}
        {foodName && usePersonal && <>
          <p className="text-sm text-bistro-text-secondary">
            No hay un peso publicado para esta combinación o elegiste tu propia referencia. Ingresá el peso conocido de una {spoonLabel} {fillLabel} del mismo alimento.
          </p>
          <label className={label}>
            Gramos por cuchara
            <input className={field} type="text" inputMode="decimal" value={gramsPerSpoon} maxLength={100}
              placeholder="Ej. 8,5" onChange={(event) => setGramsPerSpoon(event.target.value)} />
          </label>
        </>}
        <fieldset className="grid min-w-0 gap-2">
          <legend className="mb-2 text-sm font-semibold text-bistro-text-primary">Convertir</legend>
          <div className="grid grid-cols-2 gap-2">
            {([['spoons-to-grams', 'Cucharas a gramos'], ['grams-to-spoons', 'Gramos a cucharas']] as const).map(([value, text]) =>
              <button key={value} type="button" aria-pressed={direction === value}
                className={`min-h-11 rounded-xl border px-2 py-2 text-sm font-semibold ${direction === value
                  ? 'border-bistro-action-primary bg-bistro-action-primary text-white'
                  : 'border-bistro-border bg-white text-bistro-text-primary'}`}
                onClick={() => setDirection(value)}>{text}</button>
            )}
          </div>
        </fieldset>
        <label className={label}>
          Cantidad {direction === 'spoons-to-grams' ? 'de cucharas' : 'en gramos'}
          <input className={field} type="text" value={amount} maxLength={100}
            onChange={(event) => setAmount(event.target.value)} />
        </label>
        <p className="text-xs text-bistro-text-secondary">Podés escribir decimales o fracciones, como 1,5 o 1 1/2.</p>
      </div>
      <section aria-label="Resultado de cucharas" className="grid min-w-0 gap-2 rounded-2xl border border-bistro-border bg-bistro-page p-4 text-center sm:p-6">
        <h3 className="text-sm font-semibold text-bistro-text-secondary">Resultado estimado</h3>
        <div aria-live="polite" aria-atomic="true">
          {!foodName && <p className="text-sm text-bistro-text-secondary">Elegí un alimento para calcular.</p>}
          {foodName && usePersonal && !gramsPerSpoon && <p className="text-sm text-bistro-text-secondary">Ingresá una referencia propia para calcular.</p>}
          {result?.status === 'invalid' && !(usePersonal && !gramsPerSpoon) && <p className="text-sm text-bistro-text-secondary">Revisá la cantidad y los gramos por cuchara. El peso debe ser mayor que cero.</p>}
          {result?.status === 'unavailable' && <p className="text-sm text-bistro-text-secondary">No hay una referencia publicada para esta combinación.</p>}
          {result?.status === 'ok' && <>
            <p className="break-words font-bistro-heading text-3xl font-bold text-bistro-text-primary">
              ≈ {formatMeasureNumber(result.value)} {direction === 'spoons-to-grams' ? 'g' : result.value === 1 ? spoonLabel : spoonPlural}
            </p>
            <p className="mt-2 text-sm text-bistro-text-secondary">{foodName} · {spoonLabel} {fillLabel} · {result.gramsPerSpoon.replace('.', ',')} g por cuchara</p>
            <p className="mt-1 text-xs text-bistro-text-secondary">
              {result.source === 'published' && publication ? <a className="underline" href={publication.url} target="_blank" rel="noreferrer">{publication.name}</a> : 'Referencia personal temporal'}
            </p>
          </>}
        </div>
        <p className="text-xs text-bistro-text-secondary">La fuente publicada no indica el volumen ni el método de pesaje. Cuando falta una referencia publicada, podés ingresar un peso propio.</p>
      </section>
    </section>
  );
}
