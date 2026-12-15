import { z } from 'zod';
import { parseInventoryDecimal } from './inventory-input';
import {
  ingredientIdentity,
  normalizeInventoryName,
  detectInventoryCategory,
} from './normalize-inventory';

export const FOOD_PHOTO_MAX_LINES = 30;
export const PHOTO_UNITS = ['g', 'kg', 'ml', 'l', 'unidad', 'paquete'] as const;
export const foodPhotoLine = z
  .object({
    name: z.string().trim().min(1).max(160),
    quantity: z.string().max(20).nullable(),
    unit: z.enum(PHOTO_UNITS).nullable(),
    evidence: z.enum(['count', 'label', 'unknown']),
  })
  .strict();
export const foodPhotoDraft = z
  .object({
    lines: z.array(foodPhotoLine).min(1).max(FOOD_PHOTO_MAX_LINES),
  })
  .strict();
export type FoodPhotoDraft = z.infer<typeof foodPhotoDraft>;
export type FoodPhotoLine = z.infer<typeof foodPhotoLine>;
const confirmedLine = z
  .object({
    name: z.string().trim().min(1).max(160),
    quantity: z.string().max(20),
    unit: z.enum(PHOTO_UNITS),
    separateLot: z.boolean(),
  })
  .strict();
export const foodPhotoConfirm = z
  .object({
    imageHash: z.string().regex(/^[a-f0-9]{64}$/),
    reviewed: z.literal(true),
    lines: z.array(confirmedLine).min(1).max(FOOD_PHOTO_MAX_LINES),
  })
  .strict();
export function validateFoodPhoto(input: unknown) {
  const parsed = foodPhotoConfirm.safeParse(input);
  if (!parsed.success)
    return {
      ok: false as const,
      error: 'Revisa los nombres, cantidades y unidades de los alimentos.',
    };
  const lines = [];
  const names = new Set<string>();
  for (const row of parsed.data.lines) {
    const quantity = parseInventoryDecimal(row.quantity);
    const name = row.name;
    const normalizedName = normalizeInventoryName(name);
    const identity = ingredientIdentity(name);
    if (
      !normalizedName ||
      /[\u0000-\u001f\u007f]/.test(name) ||
      quantity === null ||
      quantity <= 0 ||
      (['unidad', 'paquete'].includes(row.unit) && !Number.isInteger(quantity))
    )
      return {
        ok: false as const,
        error:
          'Introduce cantidades positivas y unidades válidas. No se admiten cantidades estimadas.',
      };
    if (names.has(identity))
      return { ok: false as const, error: 'Agrupa los alimentos repetidos antes de confirmar.' };
    names.add(identity);
    lines.push({
      ...row,
      quantity: String(quantity),
      normalizedName,
      identity,
      category: detectInventoryCategory(name),
    });
  }
  return { ok: true as const, imageHash: parsed.data.imageHash, lines };
}
export type ConfirmedFoodPhoto = Extract<ReturnType<typeof validateFoodPhoto>, { ok: true }>;
