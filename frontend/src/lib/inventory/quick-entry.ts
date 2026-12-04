import { normalizeInventoryUnit, type InventoryUnit } from './inventory-input';
import { detectInventoryCategory, normalizeInventoryName } from './normalize-inventory';

type KnownIngredient = { ingredient_name: string; unit: string | null };

const COMMON: Readonly<Record<string, InventoryUnit>> = {
  Arroz: 'kg',
  Harina: 'kg',
  Huevos: 'unidad',
  Huevo: 'unidad',
  Leche: 'l',
  Aceite: 'l',
  Azúcar: 'kg',
  Sal: 'g',
  Tomate: 'kg',
  Tomates: 'kg',
  Cebolla: 'kg',
  Papas: 'kg',
  Pollo: 'kg',
  'Carne molida': 'kg',
  Pasta: 'g',
};

export function ingredientSuggestions(rows: readonly KnownIngredient[], query: string): string[] {
  const unique = new Map<string, string>();
  for (const name of [...rows.map((row) => row.ingredient_name), ...Object.keys(COMMON)]) {
    const key = normalizeInventoryName(name);
    if (key && !unique.has(key)) unique.set(key, name);
  }
  const prefix = normalizeInventoryName(query);
  return [...unique.entries()]
    .filter(([key]) => !prefix || key.includes(prefix))
    .sort(([a], [b]) => Number(b.startsWith(prefix)) - Number(a.startsWith(prefix)))
    .slice(0, 12)
    .map(([, name]) => name);
}

export function suggestedIngredientUnit(
  rows: readonly KnownIngredient[],
  name: string
): InventoryUnit | null {
  const key = normalizeInventoryName(name);
  if (!key) return null;
  const matches = rows.filter((row) => normalizeInventoryName(row.ingredient_name) === key);
  if (matches.length) {
    const units = matches.map((row) => normalizeInventoryUnit(row.unit));
    return units[0] && units.every((unit) => unit === units[0]) ? units[0] : null;
  }
  const known = Object.entries(COMMON).find(([item]) => normalizeInventoryName(item) === key)?.[1];
  if (known) return known;
  const category = detectInventoryCategory(name);
  if (category === 'Huevos') return 'unidad';
  if (category === 'Hierbas y especias' || category === 'Frutos secos y semillas') return 'g';
  if (/\b(leche|aceite|agua|jugo)\b/.test(key)) return 'l';
  if (
    [
      'Carnes',
      'Aves',
      'Pescados y mariscos',
      'Verduras y hortalizas',
      'Frutas',
      'Cereales y derivados',
      'Legumbres',
    ].includes(category)
  )
    return 'kg';
  return null;
}
