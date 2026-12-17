import { ingredientIdentity } from './normalize-inventory';
import { assessLocalIngredientRestrictions } from '@/lib/recipes/structured-ingredients';
import type { PersistedRecipeContext } from '@/lib/recipes/persisted-context';

// Selección del calendario Cuatro Estaciones de Argentina.
// https://www.argentina.gob.ar/produccion/cuatroestaciones/epoca-del-ano
// Los usos solo describen el producto para no introducir otros ingredientes.
const produce = {
  tomate: ['Tomate', 'Asalo a la mitad para una salsa.', 'Tomates'],
  choclo: ['Choclo', 'Desgranalo para una ensalada.', 'Choclos', 'Maíz', 'Maíz dulce'],
  berenjena: ['Berenjena', 'Dorala en rodajas a la plancha.', 'Berenjenas'],
  sandia: ['Sandía', 'Enfriala en cubos para la merienda.', 'Sandías'],
  durazno: [
    'Durazno',
    'Grillalo en mitades para el postre.',
    'Duraznos',
    'Melocotón',
    'Melocotones',
  ],
  uva: ['Uva', 'Usala en una ensalada fresca.', 'Uvas'],
  zanahoria: ['Zanahoria', 'Asala en bastones como guarnición.', 'Zanahorias'],
  brocoli: ['Brócoli', 'Cocinalo al vapor para una ensalada.', 'Brócolis', 'Brécol'],
  zapallo: [
    'Zapallo anco',
    'Hornealo para un puré cremoso.',
    'Calabaza',
    'Zapallos anco',
    'Calabazas',
  ],
  manzana: ['Manzana', 'Cocinala en cubos para una compota.', 'Manzanas'],
  pera: ['Pera', 'Horneala en mitades para el postre.', 'Peras'],
  naranja: ['Naranja', 'Sumá sus gajos a una ensalada.', 'Naranjas', 'Cítricos', 'Cítrico'],
  cabutia: ['Zapallo cabutia', 'Asalo en gajos con su cáscara.', 'Cabutiá', 'Calabaza cabutia'],
  mandarina: [
    'Mandarina',
    'Separala en gajos para la merienda.',
    'Mandarinas',
    'Cítricos',
    'Cítrico',
  ],
  pomelo: ['Pomelo', 'Usá los gajos en una ensalada.', 'Pomelos', 'Toronja', 'Cítricos', 'Cítrico'],
  lechuga: ['Lechuga', 'Usá las hojas como base de un relleno.', 'Lechugas'],
  arveja: ['Arveja', 'Hervila para hacer un puré.', 'Arvejas', 'Guisantes'],
  chaucha: ['Chaucha', 'Cocinala al vapor para una guarnición.', 'Chauchas', 'Judías verdes'],
  frutilla: ['Frutilla', 'Pisala para una salsa de frutas.', 'Frutillas', 'Fresas', 'Fresa'],
  arandano: ['Arándano', 'Usalo en una compota rápida.', 'Arándanos'],
} as const;
type Key = keyof typeof produce;
const calendar = [
  {
    title: 'Verano',
    months: 'Dic – Feb',
    vegetables: ['tomate', 'choclo', 'berenjena'],
    fruits: ['sandia', 'durazno', 'uva'],
  },
  {
    title: 'Otoño',
    months: 'Mar – May',
    vegetables: ['zanahoria', 'brocoli', 'zapallo'],
    fruits: ['manzana', 'pera', 'naranja'],
  },
  {
    title: 'Invierno',
    months: 'Jun – Ago',
    vegetables: ['brocoli', 'zapallo', 'cabutia'],
    fruits: ['mandarina', 'naranja', 'pomelo'],
  },
  {
    title: 'Primavera',
    months: 'Sep – Nov',
    vegetables: ['lechuga', 'arveja', 'chaucha'],
    fruits: ['frutilla', 'arandano'],
  },
] satisfies { title: string; months: string; vegetables: Key[]; fruits: Key[] }[];

export function seasonIndex(now: Date) {
  const month = Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Argentina/Buenos_Aires',
      month: 'numeric',
    }).format(now)
  );
  return Math.floor((month % 12) / 3);
}

export function seasonalGuide(
  context: Pick<PersistedRecipeContext, 'profile' | 'quickLots'>,
  now: Date
) {
  const { profile, quickLots } = context;
  const restrictions = [
    ...(profile?.avoid ?? []),
    ...(profile?.allergies ?? []),
    ...(profile?.dislikedIngredients ?? []),
  ].flatMap((value) => {
    const bare = value.replace(/^sin\s+/iu, '').trim();
    return bare && bare !== value ? [value, bare] : [value];
  });
  const stock = new Set(quickLots?.map((lot) => ingredientIdentity(lot.ingredient_name)));
  function suggestions(keys: Key[]) {
    return keys.flatMap((key) => {
      const [name, tip, ...aliases] = produce[key];
      const names = [name, ...aliases];
      const result = assessLocalIngredientRestrictions(names, restrictions);
      if (result.status === 'conflict') return [];
      // Group exclusions are broader than a match in the pantry or the shopping list.
      const identities = [
        ...new Set(
          names.filter((n) => !/^(cítricos?|calabazas?)$/i.test(n)).map(ingredientIdentity)
        ),
      ];
      return [
        {
          name,
          tip,
          identities,
          inPantry: identities.some((id) => stock.has(id)),
          review: result.status === 'review' || !!profile?.allergies?.length,
        },
      ];
    });
  }
  return {
    current: seasonIndex(now),
    seasons: calendar.map(({ title, months, vegetables, fruits }) => ({
      title,
      months,
      vegetables: suggestions(vegetables),
      fruits: suggestions(fruits),
    })),
  };
}
export type SeasonalGuide = ReturnType<typeof seasonalGuide>;
