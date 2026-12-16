import { describe, it, expect } from 'vitest';
import { leftoverRecipeAllowed, usesConfirmedLeftover } from './recipe-context';
import { createLeftoverSchema, changeLeftoverSchema } from './contract';
const now = Date.parse('2026-12-15T18:00:00Z');
const id = '00000000-0000-4000-8000-000000000001';
const item = {
  id,
  name: 'Pollo al horno',
  portions: 2,
  preparedAt: '2026-12-15T16:00:00Z',
  storage: 'fridge' as const,
  coldChainConfirmed: true,
  revision: 0,
};
describe('leftover recipe context', () => {
  it('requires verified recent storage, confirmed composition and configured profile', () => {
    expect(leftoverRecipeAllowed(item, true, [], true, now)).toBe(true);
    expect(leftoverRecipeAllowed(item, false, [], true, now)).toBe(false);
    expect(leftoverRecipeAllowed(item, true, ['Leche'], true, now)).toBe(false);
    expect(leftoverRecipeAllowed(item, true, [], false, now)).toBe(false);
    expect(leftoverRecipeAllowed({ ...item, coldChainConfirmed: false }, true, [], true, now)).toBe(
      false
    );
  });
  it('accepts only an explicit exact-name portion row', () => {
    const row = { name: item.name, quantity: 2, unit: 'porciones' };
    expect(usesConfirmedLeftover(item, [row])).toBe(true);
    for (const bad of [
      { ...row, name: 'Pollo crudo' },
      { ...row, quantity: 3 },
      { ...row, quantity: 1.5 },
      { ...row, unit: 'kg' },
      { ...row, quantity: null },
    ])
      expect(usesConfirmedLeftover(item, [bad])).toBe(false);
    expect(usesConfirmedLeftover(item, [row, row])).toBe(false);
  });
  it('rejects spoofed scope and unsafe mutation inputs', () => {
    const { revision, ...draft } = item;
    expect(revision).toBe(0);
    expect(createLeftoverSchema.safeParse(draft).success).toBe(true);
    expect(createLeftoverSchema.safeParse({ ...draft, tenantId: id }).success).toBe(false);
    const change = { id, actionId: id, revision: 0, reason: 'used', portions: 1 };
    expect(changeLeftoverSchema.safeParse(change).success).toBe(true);
    expect(changeLeftoverSchema.safeParse({ ...change, portions: -1 }).success).toBe(false);
  });
});
