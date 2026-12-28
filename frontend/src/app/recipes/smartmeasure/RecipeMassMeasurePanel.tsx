'use client';

import { useId, useMemo, useState } from 'react';
import { getSmartMeasureFood, smartMeasureCatalog } from '@/lib/smartmeasure/catalog';
import type { KitchenProfile } from '@/lib/smartmeasure/convert';
import type { RecipeMassInput } from '@/lib/smartmeasure/recipe-mass-measure';
import type { RecipeMeasureIngredient } from '@/lib/smartmeasure/recipe-measure';
import { kitchenProfiles, portionLabel, searchFoods } from './presentation';
import { massToKitchenMeasures, suggestedFoodId, volumeReferenceChoices } from './recipe-measure-suggestions';

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base text-bistro-text-primary';
const label = 'grid min-w-0 gap-1.5 text-sm font-semibold text-bistro-text-primary';

export default function RecipeMassMeasurePanel({ name, original, input }: {
  name: string;
  original: RecipeMeasureIngredient;
  input: RecipeMassInput;
}) {
  const id = useId();
  const [foodId, setFoodId] = useState(() => suggestedFoodId(name));
  const [editingFood, setEditingFood] = useState(() => !suggestedFoodId(name));
  const [query, setQuery] = useState(name);
  const [portionId, setPortionId] = useState('');
  const [profile, setProfile] = useState<KitchenProfile>('us-kitchen');
  const foods = useMemo(() => searchFoods(smartMeasureCatalog.foods, query), [query]);
  const food = getSmartMeasureFood(foodId);
  const portions = volumeReferenceChoices(food);
  const portion = portions.length === 1 ? portions[0] : portions.find(entry => entry.id === portionId);
  const measures = food && portion ? massToKitchenMeasures(input, food, portion, profile) : null;

  return <section aria-label={'Medidas para ' + name} className="grid min-w-0 gap-3 rounded-xl border border-bistro-border bg-bistro-page p-3">
    <p className="text-sm text-bistro-text-secondary">
      Original {[original.quantity, original.unit].filter(Boolean).join(' ')} · Para estas porciones {input.amount} {input.unit}
    </p>
    {editingFood ? <div className="grid gap-2">
      <label className={label}>Buscar alimento
        <input type="search" className={field} value={query} maxLength={100}
          onChange={event => { setQuery(event.target.value); setFoodId(''); setPortionId(''); }} />
      </label>
      <label className={label}>Elegí el alimento de referencia
        <select className={field} value="" disabled={!foods.length} onChange={event => {
          setFoodId(event.target.value); setPortionId(''); setEditingFood(false);
        }}>
          <option value="">{foods.length ? 'Seleccionar alimento' : 'Sin coincidencias'}</option>
          {foods.slice(0, 40).map(entry => <option key={entry.fdcId} value={entry.fdcId}>{entry.nameEs}</option>)}
        </select>
      </label>
      {foods.length > 40 && <p className="text-xs text-bistro-text-secondary">Escribí más para acotar los resultados.</p>}
    </div> : food && <div className="flex flex-wrap items-center gap-2">
      <p className="text-sm text-bistro-text-secondary">Referencia · {food.nameEs}</p>
      <button type="button" className="min-h-11 text-sm font-semibold text-bistro-action-primary underline"
        onClick={() => { setEditingFood(true); setQuery(name); setFoodId(''); setPortionId(''); }}>Cambiar alimento</button>
    </div>}
    {food && !portions.length && <p className="text-sm text-bistro-text-secondary">No hay una medida de taza o cuchara para esta referencia. Elegí otra.</p>}
    {portions.length > 1 && <label className={label}>Preparación del alimento
      <select className={field} value={portionId} onChange={event => setPortionId(event.target.value)}>
        <option value="">Elegí la preparación</option>
        {portions.map(entry => <option key={entry.id} value={entry.id}>{portionLabel(entry)}</option>)}
      </select>
    </label>}
    <div aria-live="polite">
      {measures ? <>
        <p className="text-xs font-semibold text-bistro-text-secondary">Medida estimada sin balanza</p>
        <p className="text-xl font-bold text-bistro-text-primary">≈ {measures.primary}</p>
        {measures.alternative && <p className="text-sm text-bistro-text-secondary">También ≈ {measures.alternative}</p>}
      </> : <p className="text-sm text-bistro-text-secondary">Elegí el alimento y su preparación para ver la medida.</p>}
    </div>
    <details className="text-sm text-bistro-text-secondary">
      <summary className="cursor-pointer font-semibold">Tamaño de taza y cucharas</summary>
      <label className={label + ' mt-2'} htmlFor={id}>Sistema de medidas
        <select id={id} className={field} value={profile} onChange={event => setProfile(event.target.value as KitchenProfile)}>
          {kitchenProfiles.map(entry => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
        </select>
      </label>
      <p className="mt-1 text-xs">{kitchenProfiles.find(entry => entry.id === profile)?.description}</p>
      {portion && <p className="mt-1 text-xs">Referencia USDA · {portionLabel(portion)}</p>}
    </details>
    <p className="text-xs text-bistro-text-secondary">La cantidad es orientativa y puede variar según el alimento y cómo llenes la taza o cuchara.</p>
  </section>;
}
