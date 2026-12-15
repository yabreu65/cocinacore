export function normalizeInventoryName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

// Explicit grammatical variants only; preserve persisted/display names and never
// collapse preparations, species or similarly spelled ingredients by fuzzy matching.
const ingredientPluralKeys = new Map([
  ['huevos', 'huevo'],
  ['papas', 'papa'],
  ['patatas', 'patata'],
  ['tomates', 'tomate'],
  ['zanahorias', 'zanahoria'],
  ['cebollas', 'cebolla'],
  ['lentejas', 'lenteja'],
  ['garbanzos', 'garbanzo'],
  ['manzanas', 'manzana'],
  ['bananas', 'banana'],
  ['limones', 'limon'],
  ['naranjas', 'naranja'],
]);
export function ingredientIdentity(value: string): string {
  const normalized = normalizeInventoryName(value);
  return ingredientPluralKeys.get(normalized) ?? normalized;
}

export const HOUSEHOLD_CATEGORIES = [
  'Carnes',
  'Aves',
  'Pescados y mariscos',
  'Verduras y hortalizas',
  'Frutas',
  'Cereales y derivados',
  'Legumbres',
  'Lácteos',
  'Huevos',
  'Hierbas y especias',
  'Aceites y grasas',
  'Frutos secos y semillas',
  'Conservas y salsas',
  'Azúcares y endulzantes',
  'Bebidas',
  'Otros',
] as const;
type HouseholdCategory = (typeof HOUSEHOLD_CATEGORIES)[number];
const rules: [HouseholdCategory, RegExp][] = [
  [
    'Conservas y salsas',
    /\b(salsas?|caldo|vinagre|mostaza|mayonesa|conserva|mermelada|ketchup|atun en lata|tomate en lata)\b/,
  ],
  ['Huevos', /\b(huevos?|codorniz)\b/],
  ['Aves', /\b(pollo|pavo|pato|gallina|pechuga|muslos? de pollo)\b/],
  [
    'Pescados y mariscos',
    /\b(pescados?|merluza|salmon|atun|sardinas?|camaron(es)?|langostinos?|mejillones?|calamar|pulpo|bacalao|trucha)\b/,
  ],
  [
    'Carnes',
    /\b(carne|res|cerdo|cordero|lomito|lomo|bife|chorizo|jamon|costilla|vacuno|ternera|milanesa de res)\b/,
  ],
  ['Aceites y grasas', /\b(aceite|manteca|mantequilla|margarina|grasa)\b/],
  [
    'Frutos secos y semillas',
    /\b(nueces|nuez|almendras?|mani|avellanas?|pistachos?|semillas?|chia|sesamo|linaza)\b/,
  ],
  ['Legumbres', /\b(lentejas?|garbanzos?|frijol(?:es)?|porotos?|alubias?|arvejas?|soja)\b/],
  [
    'Hierbas y especias',
    /\b(oregano|tomillo|pimienta|sal|perejil|romero|albahaca|cilantro|canela|comino|curcuma|pimenton en polvo|laurel)\b/,
  ],
  [
    'Verduras y hortalizas',
    /\b(tomates?|papas?|patatas?|cebollas?|zanahorias?|ajos?|lechuga|brocoli|pimientos?|pimenton|pepino|calabaza|zapallo|berenjena|acelga|espinaca|batata|apio|repollo|champiñones|champinones)\b/,
  ],
  [
    'Frutas',
    /\b(manzanas?|bananas?|platano|naranjas?|limones?|limon|limas?|aguacates?|paltas?|fresas?|frutillas?|uvas?|peras?|mango|papaya|kiwi|durazno|piña|pina)\b/,
  ],
  [
    'Cereales y derivados',
    /\b(arroz|harina|avena|pasta|fideos|pan|trigo|maiz|quinoa|cuscus|polenta|cereal)\b/,
  ],
  ['Lácteos', /\b(leche|queso|yogur|yogurt|crema|ricota|requeson|nata)\b/],
  ['Azúcares y endulzantes', /\b(azucar|miel|edulcorante|stevia|panela|papelon)\b/],
  ['Bebidas', /\b(agua|jugo|zumo|gaseosa|cafe|te|vino|cerveza)\b/],
];
export function detectInventoryCategory(name: string): HouseholdCategory {
  const n = normalizeInventoryName(name);
  return rules.find(([, r]) => r.test(n))?.[0] ?? 'Otros';
}
export const LEGACY_CATEGORIES = [
  'Proteínas',
  'Verduras',
  'Granos',
  'Especias',
  'Despensa',
] as const;
export type InventoryCategory = HouseholdCategory | (typeof LEGACY_CATEGORIES)[number];
const legacyCompatible: Record<(typeof LEGACY_CATEGORIES)[number], readonly InventoryCategory[]> = {
  Proteínas: ['Carnes', 'Aves', 'Pescados y mariscos', 'Huevos'],
  Verduras: ['Verduras y hortalizas'],
  Granos: ['Cereales y derivados', 'Legumbres'],
  Especias: ['Hierbas y especias'],
  Despensa: [
    'Aceites y grasas',
    'Conservas y salsas',
    'Azúcares y endulzantes',
    'Bebidas',
    'Frutos secos y semillas',
  ],
};
/** Read-only presentation; never overwrite explicit stored categories. */
export function displayInventoryCategory(name: string, stored: string | null): string {
  if (!stored) return 'Sin categoría';
  const allowed = legacyCompatible[stored as keyof typeof legacyCompatible];
  if (!Array.isArray(allowed)) return stored;
  const inferred = detectInventoryCategory(name);
  return allowed.includes(inferred) ? inferred : stored;
}

function parseLeadingNumber(value: string | null): number | null {
  if (!value) return null;
  const normalized = value.replace(',', '.').trim();
  const match = normalized.match(/^(\d+(\.\d+)?)/);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : null;
}

export function getStockBadge(
  quantity: string | null,
  lowStockThreshold: number | null
): 'suficiente' | 'bajo stock' | 'sin cantidad' {
  const qty = parseLeadingNumber(quantity);
  if (qty === null) return 'sin cantidad';
  if (
    typeof lowStockThreshold === 'number' &&
    Number.isFinite(lowStockThreshold) &&
    qty <= lowStockThreshold
  ) {
    return 'bajo stock';
  }
  return 'suficiente';
}

// A date-only value (including its persisted UTC-midnight form) denotes a
// calendar day, not an instant to shift into the browser's local time zone.
export function expirationCalendarDay(value: string): number | null {
  const calendar = value.match(/^(\d{4}-\d{2}-\d{2})(?:T00:00:00(?:\.0+)?Z)?$/);
  if (calendar) {
    const parsed = new Date(`${calendar[1]}T00:00:00.000Z`);
    if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== calendar[1])
      return null;
    return parsed.getTime();
  }
  const parsed = new Date(value);
  if (!Number.isFinite(parsed.getTime())) return null;
  return Date.UTC(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

export function isExpiringSoon(expirationDate: string | null, days = 5): boolean {
  if (!expirationDate) return false;
  const today = new Date();
  const todayDay = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const endDay = expirationCalendarDay(expirationDate);
  if (endDay === null) return false;
  const diffDays = (endDay - todayDay) / 86400000;
  return diffDays >= 0 && diffDays <= days;
}
