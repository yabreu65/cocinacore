export const KITCHEN_EQUIPMENT = [
  { id: 'stovetop', label: 'Cocina / hornallas' },
  { id: 'oven', label: 'Horno' },
  { id: 'microwave', label: 'Microondas' },
  { id: 'air_fryer', label: 'Freidora de aire' },
  { id: 'blender', label: 'Licuadora' },
  { id: 'mixer', label: 'Batidora' },
  { id: 'food_processor', label: 'Procesadora' },
  { id: 'pressure_cooker', label: 'Olla a presión' },
  { id: 'slow_cooker', label: 'Olla de cocción lenta' },
  { id: 'grill', label: 'Parrilla' },
] as const;

export type KitchenEquipmentId = (typeof KITCHEN_EQUIPMENT)[number]['id'];

export function readKitchenEquipment(value: unknown): KitchenEquipmentId[] {
  if (!Array.isArray(value)) return [];
  return KITCHEN_EQUIPMENT.filter(({ id }) => value.includes(id)).map(({ id }) => id);
}

export function kitchenEquipmentLabels(value: unknown): string[] {
  const ids = readKitchenEquipment(value);
  return KITCHEN_EQUIPMENT.filter(({ id }) => ids.includes(id)).map(({ label }) => label);
}
