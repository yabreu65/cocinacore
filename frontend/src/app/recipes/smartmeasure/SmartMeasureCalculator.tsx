'use client';

import { useMemo, useState } from 'react';
import FilledSpoonCalculator from './FilledSpoonCalculator';
import { getSmartMeasureFood, smartMeasureCatalog } from '@/lib/smartmeasure/catalog';
import { convertSmartMeasure, type KitchenProfile, type SmartMeasureConversionUnit } from '@/lib/smartmeasure/convert';
import {
  availableUnits, formatMeasureNumber, kitchenProfiles, portionLabel, referenceMeasure, searchFoods, unitLabel,
} from './presentation';

type Direction = 'measure-to-grams' | 'grams-to-measure';

export default function SmartMeasureCalculator() {
  const [mode, setMode] = useState<'standard' | 'filled'>('standard');
  const [query, setQuery] = useState('');
  const [foodId, setFoodId] = useState('');
  const [portionId, setPortionId] = useState('');
  const [unit, setUnit] = useState<SmartMeasureConversionUnit>('cup');
  const [profile, setProfile] = useState<KitchenProfile>('us-kitchen');
  const [direction, setDirection] = useState<Direction>('measure-to-grams');
  const [amount, setAmount] = useState('1,5');
  const foods = useMemo(() => searchFoods(smartMeasureCatalog.foods, query), [query]);
  const food = getSmartMeasureFood(foodId);
  const portion = food?.portions.find((entry) => entry.id === portionId);
  const selectedProfile = kitchenProfiles.find((entry) => entry.id === profile);
  const result = portion && food ? convertSmartMeasure({
    amount,
    from: direction === 'measure-to-grams' ? referenceMeasure(portion, unit) : { unit: 'g' },
    to: direction === 'measure-to-grams' ? { unit: 'g' } : referenceMeasure(portion, unit),
    profile,
    reference: { foodId: food.fdcId, portionId: portion.id },
  }) : null;

  function selectFood(id: string) {
    const next = getSmartMeasureFood(id);
    setFoodId(next?.fdcId ?? '');
    setPortionId('');
  }

  function selectPortion(id: string) {
    const next = food?.portions.find((entry) => entry.id === id);
    setPortionId(next?.id ?? '');
    if (next) setUnit(next.unit);
  }

  const field = 'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base text-bistro-text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bistro-action-primary disabled:opacity-60';
  const label = 'grid min-w-0 gap-1.5 text-sm font-semibold text-bistro-text-primary';

  return (
    <main className="min-w-0 flex-1 px-4 py-6 md:px-6">
      <section className="mx-auto grid w-full max-w-2xl gap-5">
        <header className="text-center">
          <p className="text-xs font-bold uppercase tracking-wide text-bistro-action-secondary">Herramientas de cocina</p>
          <h1 className="mt-1 font-bistro-heading text-3xl font-semibold text-bistro-text-primary">Medidas inteligentes</h1>
          <p className="mt-2 text-sm text-bistro-text-secondary">Convertí tazas, cucharadas y otras medidas de cocina a gramos y viceversa, sin balanza. El peso es una estimación según el alimento.</p>
          <a href="/smartmeasure-offline.html" className="mt-2 inline-block text-sm font-semibold text-bistro-action-primary underline">Preparar uso sin conexión</a>
        </header>

        <fieldset className="grid min-w-0 gap-2">
          <legend className="mb-2 text-sm font-semibold text-bistro-text-primary">Tipo de medida</legend>
          <div className="grid grid-cols-2 gap-2">
            {([['standard', 'Medidas habituales'], ['filled', 'Cucharas con llenado']] as const).map(([value, text]) =>
              <button key={value} type="button" aria-pressed={mode === value}
                className={`min-h-11 rounded-xl border px-2 py-2 text-sm font-semibold ${mode === value
                  ? 'border-bistro-action-primary bg-bistro-action-primary text-white'
                  : 'border-bistro-border bg-white text-bistro-text-primary'}`}
                onClick={() => setMode(value)}>{text}</button>
            )}
          </div>
        </fieldset>
        {mode === 'filled' ? <FilledSpoonCalculator /> : <>
        <div className="grid min-w-0 gap-4 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-6">
          <label className={label}>
            Buscar alimento
            <input type="search" value={query} maxLength={100} placeholder="Ej. harina, aceite, huevo"
              className={field} onChange={(event) => { setQuery(event.target.value); selectFood(''); }} />
          </label>
          <div className={label}>
            <label htmlFor="smartmeasure-food">Alimento</label>
            <select id="smartmeasure-food" value={foodId} className={field} onChange={(event) => selectFood(event.target.value)} disabled={!foods.length}>
              <option value="">{foods.length ? 'Elegí un alimento' : 'Sin coincidencias'}</option>
              {foods.slice(0, 40).map((entry) => <option key={entry.fdcId} value={entry.fdcId}>{entry.nameEs}</option>)}
            </select>
          </div>
          {foods.length > 40 && <p className="text-xs text-bistro-text-secondary">Se muestran 40 de {foods.length} alimentos. Escribí para acotar la búsqueda.</p>}
          {!foods.length && <p role="status" className="text-sm text-bistro-text-secondary">No encontramos ese alimento. Probá otro nombre.</p>}

          <div className={label}>
            <label htmlFor="smartmeasure-portion">Porción de referencia</label>
            <select id="smartmeasure-portion" className={field} value={portionId} disabled={!food} onChange={(event) => selectPortion(event.target.value)}>
              <option value="">{food ? 'Elegí una porción' : 'Primero elegí un alimento'}</option>
              {food?.portions.map((entry) => <option key={entry.id} value={entry.id}>{portionLabel(entry)}</option>)}
            </select>
          </div>

          <fieldset className="grid min-w-0 gap-2">
            <legend className="mb-2 text-sm font-semibold text-bistro-text-primary">Convertir</legend>
            <div className="grid grid-cols-2 gap-2">
              {([
                ['measure-to-grams', 'Medida a gramos'],
                ['grams-to-measure', 'Gramos a medida'],
              ] as const).map(([value, text]) => (
                <button key={value} type="button" aria-pressed={direction === value}
                  className={`min-h-11 rounded-xl border px-2 py-2 text-sm font-semibold ${direction === value
                    ? 'border-bistro-action-primary bg-bistro-action-primary text-white'
                    : 'border-bistro-border bg-white text-bistro-text-primary'}`}
                  onClick={() => setDirection(value)}>{text}</button>
              ))}
            </div>
          </fieldset>

          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
            <label className={label}>
              Cantidad
              <input type="text" inputMode="text" value={amount} maxLength={100} className={field}
                onChange={(event) => setAmount(event.target.value)} aria-describedby="smartmeasure-quantity-help" />
            </label>
            <div className={label}>
              <label htmlFor="smartmeasure-unit">Unidad de cocina</label>
              <select id="smartmeasure-unit" className={field} value={portion ? unit : ''} disabled={!portion}
                onChange={(event) => setUnit(event.target.value as SmartMeasureConversionUnit)}>
                {!portion && <option value="">Elegí una referencia</option>}
                {portion && availableUnits(portion).map((entry) => <option key={entry} value={entry}>{unitLabel(entry)}</option>)}
              </select>
            </div>
          </div>
          <p id="smartmeasure-quantity-help" className="text-xs text-bistro-text-secondary">
            {direction === 'measure-to-grams' ? 'Ingresá la cantidad de la unidad elegida' : 'Ingresá la cantidad en gramos'}. Podés usar 1,5 o 1 1/2.
          </p>

          <div className={label}>
            <label htmlFor="smartmeasure-profile">Perfil de medidas</label>
            <select id="smartmeasure-profile" className={field} value={profile} onChange={(event) => setProfile(event.target.value as KitchenProfile)}>
              {kitchenProfiles.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
            </select>
          </div>
          <p className="text-xs text-bistro-text-secondary">{selectedProfile?.description}. Los utensilios reales pueden variar.</p>
        </div>

        <section aria-label="Resultado" className="grid min-w-0 gap-2 rounded-2xl border border-bistro-border bg-bistro-page p-4 text-center sm:p-6">
          <h2 className="text-sm font-semibold text-bistro-text-secondary">Resultado estimado</h2>
          <div aria-live="polite" aria-atomic="true">
            {!result && <p className="text-sm text-bistro-text-secondary">Elegí un alimento y su referencia para calcular.</p>}
            {result?.status === 'invalid' && <p className="text-sm text-bistro-text-secondary">Ingresá una cantidad válida, como 1,5 o 1/2.</p>}
            {result?.status === 'unavailable' && <p className="text-sm text-bistro-text-secondary">No hay una equivalencia compatible con esta referencia.</p>}
            {result?.status === 'ok' && (
              <>
                <p className="break-words font-bistro-heading text-3xl font-bold text-bistro-text-primary">
                  ≈ {formatMeasureNumber(result.value)} {result.unit === 'g' ? 'g' : unitLabel(result.unit, result.value === 1)}
                </p>
                <p className="mt-2 text-sm text-bistro-text-secondary">
                  {result.reference?.foodName} · {result.reference && portionLabel(result.reference.portion)}
                </p>
                <p className="mt-1 text-xs text-bistro-text-secondary">
                  Fuente {result.reference?.source} · {result.reference?.release} · porción USDA {result.reference?.portionId}
                </p>
              </>
            )}
          </div>
          <p className="text-xs text-bistro-text-secondary">
            El peso depende del alimento y su preparación. La fuente no distingue cucharas rasas, colmadas o redondeadas.
          </p>
        </section>
        </>}
      </section>
    </main>
  );
}
