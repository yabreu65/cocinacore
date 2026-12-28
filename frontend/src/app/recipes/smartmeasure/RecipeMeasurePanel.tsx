'use client';

import { useId, useMemo, useState } from 'react';
import EstimatedIngredientCost from './EstimatedIngredientCost';
import { getSmartMeasureFood, smartMeasureCatalog } from '@/lib/smartmeasure/catalog';
import { convertSmartMeasure, type KitchenProfile } from '@/lib/smartmeasure/convert';
import type { RecipeMeasureIngredient, RecipeMeasureInput } from '@/lib/smartmeasure/recipe-measure';
import { suggestedFoodId, volumeReferenceChoices } from './recipe-measure-suggestions';
import { formatMeasureNumber, kitchenProfiles, portionLabel, referenceMeasure, searchFoods, unitLabel } from './presentation';

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base text-bistro-text-primary';
const label = 'grid min-w-0 gap-1.5 text-sm font-semibold text-bistro-text-primary';

export default function RecipeMeasurePanel({ name, original, input, context = 'recipe', recipeProfile }: {
  name: string;
  original: RecipeMeasureIngredient;
  input: RecipeMeasureInput;
  context?: 'recipe' | 'pantry' | 'shopping' | 'budget';
  recipeProfile?: KitchenProfile;
}) {
  const id = useId();
  const [query, setQuery] = useState(name);
  const [foodId, setFoodId] = useState(() => context === 'recipe' ? suggestedFoodId(name) : '');
  const [portionId, setPortionId] = useState('');
  const [editingFood, setEditingFood] = useState(() => context !== 'recipe' || !suggestedFoodId(name));
  const [localProfile, setProfile] = useState<KitchenProfile>('us-kitchen');
  const profile = context === 'recipe' && recipeProfile ? recipeProfile : localProfile;
  const foods = useMemo(() => searchFoods(smartMeasureCatalog.foods, query), [query]);
  const food = getSmartMeasureFood(foodId);
  const portions = context === 'recipe' ? volumeReferenceChoices(food)
    : food?.portions.filter((entry) => ['cup', 'tablespoon', 'teaspoon'].includes(entry.unit)) ?? [];
  const portion = context === 'recipe' && portions.length === 1 ? portions[0] : portions.find((entry) => entry.id === portionId);
  const result = food && portion ? convertSmartMeasure({
    amount: input.amount,
    from: referenceMeasure(portion, input.unit),
    to: { unit: 'g' },
    profile,
    reference: { foodId: food.fdcId, portionId: portion.id },
  }) : null;

  return (
    <section aria-label={'Estimación de ' + name} className="grid min-w-0 gap-3 rounded-xl border border-bistro-border bg-bistro-page p-3">
      <p className="text-sm text-bistro-text-secondary">
        {context === 'recipe' && <>Original { [original.quantity, original.unit].filter(Boolean).join(' ') || 'sin cantidad' } · </>}
        {context === 'recipe' ? 'Para las porciones elegidas' : 'Cantidad consultada'} {input.amount} {unitLabel(input.unit, input.amount === '1')}.
      </p>
      {(context !== 'recipe' || editingFood) && <>
      <label className={label}>
        Buscar referencia de alimento
        <input type="search" className={field} value={query} maxLength={100} onChange={(event) => {
          setQuery(event.target.value); setFoodId(''); setPortionId('');
        }} />
      </label>
      <div className={label}>
        <label htmlFor={'recipe-measure-food-' + id}>Alimento de referencia</label>
        <select id={'recipe-measure-food-' + id} className={field} value={foodId} disabled={!foods.length}
          onChange={(event) => { setFoodId(event.target.value); setPortionId(''); if (context === 'recipe' && event.target.value) setEditingFood(false); }}>
          <option value="">{foods.length ? 'Elegí el alimento' : 'Sin coincidencias'}</option>
          {foods.slice(0, 40).map((entry) => <option key={entry.fdcId} value={entry.fdcId}>{entry.nameEs}</option>)}
        </select>
      </div>
      {foods.length > 40 && <p className="text-xs text-bistro-text-secondary">Escribí más para acotar los resultados.</p>}
      </>}
      {context === 'recipe' && !editingFood && food && <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-bistro-text-secondary">Referencia · {food.nameEs}</p>
        <button type="button" className="min-h-11 text-sm font-semibold text-bistro-action-primary underline"
          onClick={() => { setEditingFood(true); setQuery(name); setFoodId(''); setPortionId(''); }}>Cambiar alimento</button>
      </div>}
      {food && !portions.length && <p className="text-sm text-bistro-text-secondary">Este alimento no tiene una referencia de volumen. Elegí otro alimento compatible.</p>}
      {(context !== 'recipe' || portions.length !== 1) && <div className={label}>
        <label htmlFor={'recipe-measure-portion-' + id}>{context === 'recipe' ? 'Preparación de referencia' : 'Porción USDA'}</label>
        <select id={'recipe-measure-portion-' + id} className={field} value={portionId} disabled={!portions.length}
          onChange={(event) => setPortionId(event.target.value)}>
          <option value="">Elegí una porción de referencia</option>
          {portions.map((entry) => <option key={entry.id} value={entry.id}>{portionLabel(entry)}</option>)}
        </select>
      </div>}
      {!(context === 'recipe' && recipeProfile) && <details className="text-sm text-bistro-text-secondary">
        <summary className="cursor-pointer font-semibold">Tamaño de taza y cucharas</summary>
      <div className={label + ' mt-2'}>
        <label htmlFor={'recipe-measure-profile-' + id}>Perfil de medidas</label>
        <select id={'recipe-measure-profile-' + id} className={field} value={profile}
          onChange={(event) => setProfile(event.target.value as KitchenProfile)}>
          {kitchenProfiles.map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
        </select>
      </div>
      <p className="text-xs text-bistro-text-secondary">{kitchenProfiles.find((entry) => entry.id === profile)?.description}</p>
      </details>}
      <div aria-live="polite">
        {!result && <p className="text-sm text-bistro-text-secondary">Elegí alimento y porción para estimar.</p>}
        {result?.status === 'ok' && <div>
          <p className="text-xl font-bold text-bistro-text-primary">≈ {formatMeasureNumber(result.value)} g</p>
          <p className="text-xs text-bistro-text-secondary">
            {result.reference?.foodName} · {portion && portionLabel(portion)} · {result.reference?.source} {result.reference?.release} · alimento FDC {food?.fdcId} · porción {portion?.id}
          </p>
        </div>}
        {result && result.status !== 'ok' && <p className="text-sm text-bistro-text-secondary">No hay una conversión compatible con esta referencia.</p>}
      </div>
      {context !== 'recipe' && result?.status === 'ok' && <EstimatedIngredientCost grams={result.basis} />}
      <p className="text-xs text-bistro-text-secondary">{context === 'recipe' ? 'La estimación es orientativa. La receta y sus cantidades guardadas se conservan.' : 'La estimación es orientativa. No se modifican cantidades, compras ni gastos guardados.'}</p>
    </section>
  );
}
