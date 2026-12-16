import { z } from 'zod';
import { ingredientIdentity } from '@/lib/inventory/normalize-inventory';
import { expiryState } from '@/lib/inventory/inventory-overview';
import {
  addQuantity,
  compareQuantity,
  zeroQuantity,
  exactQuantityText,
} from '@/lib/inventory/exact-quantity';
import {
  parseExactStoredQuantity,
  convertExactQuantity,
} from '@/lib/inventory/quantity-normalization';
import { assessIngredientRestrictions } from './structured-ingredients';
import { hasUndeclaredCommonIngredient } from './planned-recipe-coherence';
import { normalizeIngredientName } from './ingredient-name';
import type { ManualRecipeIngredient } from '@/lib/db/types';

const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((v) => !/[\u0000-\u001f\u007f]/.test(v));
export const substitutionProposalSchema = z
  .object({
    title: line(200),
    name: line(200),
    quantity: line(100),
    unit: line(50),
    reason: line(500),
    instructions: z.string().trim().min(1).max(20000),
  })
  .strict();
export type SubstitutionProposal = z.infer<typeof substitutionProposalSchema>;
export const substitutionRequestSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('suggest'),
      versionId: z.string().uuid(),
      index: z.number().int().min(0).max(99),
    })
    .strict(),
  z
    .object({
      action: z.literal('apply'),
      versionId: z.string().uuid(),
      index: z.number().int().min(0).max(99),
      proposal: substitutionProposalSchema,
      token: z.string().min(1).max(2048),
      reviewed: z.literal(true),
    })
    .strict(),
]);
export type PantryLot = {
  ingredient_name: string;
  quantity: string | null;
  unit: string | null;
  expiration_date: string | null;
  archived_at?: string | null;
};
export type Stock = {
  status: 'enough' | 'insufficient' | 'unknown' | 'absent';
  quantity: string | null;
  unit: string | null;
};
export function stockFor(
  name: string,
  quantity: string | null,
  unit: string | null,
  lots: readonly PantryLot[],
  now = new Date()
): Stock {
  const req = parseExactStoredQuantity({ quantity, unit });
  const rows = lots.filter(
    (r) => !r.archived_at && ingredientIdentity(r.ingredient_name) === ingredientIdentity(name)
  );
  if (!rows.length) return { status: 'absent', quantity: null, unit: null };
  if (!req) return { status: 'unknown', quantity: null, unit: null };
  let total = zeroQuantity,
    unknown = false;
  for (const row of rows) {
    const expiry = expiryState(row.expiration_date, now);
    if (expiry === 'expired' || expiry === 'invalid') continue;
    const parsed = parseExactStoredQuantity(row);
    const value = parsed && convertExactQuantity(parsed.quantity, parsed.unit, req.unit);
    if (!value) {
      unknown = true;
      continue;
    }
    total = addQuantity(total, value);
  }
  return {
    status:
      compareQuantity(total, req.quantity) >= 0 ? 'enough' : unknown ? 'unknown' : 'insufficient',
    quantity: exactQuantityText(total),
    unit: req.unit,
  };
}
export function pantryCandidates(lots: readonly PantryLot[], now = new Date()) {
  return lots
    .filter((r) => {
      const expiry = expiryState(r.expiration_date, now);
      const amount = parseExactStoredQuantity(r);
      return (
        !r.archived_at &&
        expiry !== 'expired' &&
        expiry !== 'invalid' &&
        !!amount &&
        amount.quantity.numerator > BigInt(0)
      );
    })
    .slice(0, 80)
    .map((r) => ({ name: r.ingredient_name, quantity: r.quantity, unit: r.unit }));
}
export function sensitivePreparation(text: string) {
  return /\b(?:enlatado|envasado al vacio|conserva casera|esterilizar frascos|curado|curar carne|fermentacion|fermentar|sal de cura|nitrito|infantil|formula lactea)\b/u.test(
    text
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .toLowerCase()
  );
}
export function applyProposal(
  ingredients: readonly ManualRecipeIngredient[],
  index: number,
  proposal: SubstitutionProposal,
  restrictions: readonly string[],
  title: string
): ManualRecipeIngredient[] | null {
  const original = ingredients[index];
  if (!original || !substitutionProposalSchema.safeParse(proposal).success) return null;
  const originalName = ingredientIdentity(original.name),
    name = ingredientIdentity(proposal.name);
  const amount = parseExactStoredQuantity(proposal);
  if (
    !name ||
    name === originalName ||
    !amount ||
    amount.quantity.numerator <= BigInt(0) ||
    ingredients.some((r, i) => i !== index && ingredientIdentity(r.name) === name)
  )
    return null;
  const updated = ingredients.map((r, i) =>
    i === index ? { name: proposal.name, quantity: proposal.quantity, unit: proposal.unit } : r
  );
  if (
    sensitivePreparation(title + ' ' + proposal.title + ' ' + proposal.instructions) ||
    assessIngredientRestrictions(
      updated.map((r) => r.name),
      restrictions
    ).status !== 'clear' ||
    assessIngredientRestrictions(
      [proposal.title, proposal.instructions, proposal.reason],
      restrictions
    ).status !== 'clear'
  )
    return null;
  const normalizedSteps = normalizeIngredientName(proposal.instructions);
  // Do not keep the removed ingredient in the cooking steps or introduce common
  // undeclared ingredients. Lexical checks are bounded, not a safety guarantee.
  const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const contains = (s: string, text = normalizedSteps) =>
    new RegExp('(?:^|[^\\p{L}\\p{N}])' + escape(s) + '(?:$|[^\\p{L}\\p{N}])', 'u').test(text);
  if (
    !contains(name) ||
    contains(originalName) ||
    contains(originalName, normalizeIngredientName(proposal.title)) ||
    hasUndeclaredCommonIngredient(proposal.instructions, updated)
  )
    return null;
  return updated;
}
export function restrictionSnapshot(hard: readonly string[]) {
  return [...new Set(hard)].sort();
}
