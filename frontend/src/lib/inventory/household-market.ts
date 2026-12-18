/** Non-food suggestions are opt-in and never imply an automatic purchase. */
export const HOUSEHOLD_MARKET_CATALOG = [
  { id: 'toothpaste', name: 'Pasta dental', category: 'Higiene personal', perPerson: false },
  { id: 'toothbrush', name: 'Cepillo de dientes', category: 'Higiene personal', perPerson: true },
  { id: 'bath-soap', name: 'Jabón de baño', category: 'Higiene personal', perPerson: false },
  { id: 'shampoo', name: 'Champú', category: 'Higiene personal', perPerson: false },
  { id: 'toilet-paper', name: 'Papel higiénico', category: 'Higiene personal', perPerson: false },
  { id: 'laundry-soap', name: 'Jabón para lavar ropa', category: 'Lavado y limpieza', perPerson: false },
  { id: 'fabric-softener', name: 'Suavizante de ropa', category: 'Lavado y limpieza', perPerson: false },
  { id: 'bleach', name: 'Lavandina (cloro)', category: 'Lavado y limpieza', perPerson: false },
  { id: 'dish-soap', name: 'Detergente para platos', category: 'Lavado y limpieza', perPerson: false },
  { id: 'floor-cleaner', name: 'Limpiador de pisos', category: 'Lavado y limpieza', perPerson: false },
  { id: 'sponge', name: 'Esponja de limpieza', category: 'Lavado y limpieza', perPerson: false },
  { id: 'trash-bags', name: 'Bolsas de basura', category: 'Artículos del hogar', perPerson: false },
  { id: 'paper-towels', name: 'Papel de cocina', category: 'Artículos del hogar', perPerson: false },
  { id: 'napkins', name: 'Servilletas', category: 'Artículos del hogar', perPerson: false },
] as const;

export type HouseholdMarketProduct = (typeof HOUSEHOLD_MARKET_CATALOG)[number];

/** An editable starting point, not a prediction of consumption or need. */
export function householdSuggestedQuantity(product: HouseholdMarketProduct, people: number | null): number {
  return product.perPerson && Number.isInteger(people) && people !== null && people >= 1 && people <= 12
    ? people
    : 1;
}
