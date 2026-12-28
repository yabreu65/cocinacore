import type { SmartMeasureFood, SmartMeasurePortion, SmartMeasurePreparation, SmartMeasureSize } from '@/lib/smartmeasure/catalog';
import type { ConversionMeasure, KitchenProfile, SmartMeasureConversionUnit } from '@/lib/smartmeasure/convert';

const labels: Record<SmartMeasureConversionUnit, readonly [string, string]> = {
  g: ['gramo', 'gramos'], kg: ['kilogramo', 'kilogramos'],
  ml: ['mililitro', 'mililitros'], l: ['litro', 'litros'],
  cup: ['taza', 'tazas'], tablespoon: ['cucharada', 'cucharadas'],
  teaspoon: ['cucharadita', 'cucharaditas'], item: ['unidad', 'unidades'],
  piece: ['trozo', 'trozos'], slice: ['rebanada', 'rebanadas'],
  clove: ['diente', 'dientes'], fillet: ['filete', 'filetes'],
  breast: ['pechuga', 'pechugas'], thigh: ['muslo', 'muslos'],
  drumstick: ['pata', 'patas'], steak: ['bistec', 'bistecs'],
};
const preparations: Record<SmartMeasurePreparation, string> = {
  chopped: 'picado', diced: 'en cubos', sliced: 'en láminas', shredded: 'rallado fino',
  cooked: 'cocido', mashed: 'hecho puré', grated: 'rallado',
  'whole-kernels': 'granos enteros', pieces: 'en trozos', 'chopped-or-sliced': 'picado o en láminas',
};
const sizes: Record<SmartMeasureSize, string> = {
  small: 'pequeña', medium: 'mediana', large: 'grande', 'extra-large': 'extragrande', jumbo: 'jumbo',
};
export const kitchenProfiles: ReadonlyArray<{ id: KitchenProfile; label: string; description: string }> = [
  { id: 'us-kitchen', label: 'Estadounidense', description: 'Valores nominales · Taza 240 ml · cucharada 15 ml · cucharadita 5 ml' },
  { id: 'metric-kitchen', label: 'Métrico', description: 'Valores nominales · Taza 250 ml · cucharada 15 ml · cucharadita 5 ml' },
  { id: 'australian-kitchen', label: 'Australiano', description: 'Valores nominales · Taza 250 ml · cucharada 20 ml · cucharadita 5 ml' },
];

export function unitLabel(unit: SmartMeasureConversionUnit, singular = false): string {
  return labels[unit][singular ? 0 : 1];
}

export function formatMeasureNumber(value: number): string {
  return new Intl.NumberFormat('es-AR', { maximumSignificantDigits: 6 }).format(value);
}

export function portionLabel(portion: SmartMeasurePortion): string {
  const parts = [`${portion.amount.replace('.', ',')} ${unitLabel(portion.unit, Number(portion.amount) === 1)}`];
  if (portion.size) parts.push(sizes[portion.size]);
  if (portion.preparation) parts.push(preparations[portion.preparation]);
  parts.push(`${portion.grams.replace('.', ',')} g`);
  return parts.join(' · ');
}

export function availableUnits(portion: SmartMeasurePortion): readonly SmartMeasureConversionUnit[] {
  const volumeUnits: readonly SmartMeasureConversionUnit[] = ['cup', 'tablespoon', 'teaspoon', 'ml', 'l'];
  if (['cup', 'tablespoon', 'teaspoon'].includes(portion.unit)) {
    return [portion.unit, ...volumeUnits.filter((unit) => unit !== portion.unit)];
  }
  return [portion.unit];
}

export function referenceMeasure(portion: SmartMeasurePortion, unit: SmartMeasureConversionUnit): ConversionMeasure {
  return {
    unit,
    ...(portion.preparation ? { preparation: portion.preparation } : {}),
    ...(portion.size ? { size: portion.size } : {}),
  };
}

function searchable(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es').trim();
}

export function searchFoods(foods: readonly SmartMeasureFood[], query: string): SmartMeasureFood[] {
  const words = searchable(query).split(/\s+/).filter(Boolean);
  return foods.filter((food) => {
    const name = searchable(`${food.nameEs} ${food.sourceName}`);
    return words.every((word) => name.includes(word));
  }).sort((a, b) => a.nameEs.localeCompare(b.nameEs, 'es'));
}
