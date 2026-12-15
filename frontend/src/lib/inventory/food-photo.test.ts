import { describe, expect, it } from 'vitest';
import { validateFoodPhoto } from './food-photo';
const line = { name: 'Huevos', quantity: '6', unit: 'unidad', separateLot: false };
const body = { reviewed: true, imageHash: 'a'.repeat(64), lines: [line] };
describe('food photo import validation', () => {
  it('validates explicit counts and category', () => {
    expect(validateFoodPhoto(body)).toMatchObject({
      ok: true,
      lines: [{ quantity: '6', identity: 'huevo', category: 'Huevos' }],
    });
  });
  it.each([
    { reviewed: false },
    { imageHash: 'fake' },
    { tenantId: 'foreign' },
    { lines: [] },
    { lines: [{ ...line, quantity: '' }] },
    { lines: [{ ...line, quantity: '0' }] },
    { lines: [{ ...line, quantity: '1.5' }] },
    { lines: [{ ...line, quantity: '-2' }] },
    { lines: [{ ...line, unit: 'unknown' }] },
    { lines: [line, { ...line, name: 'Huevo' }] },
    { lines: [{ ...line, price: '20' }] },
  ])('rejects invalid or duplicate input %j', (change) =>
    expect(validateFoodPhoto({ ...body, ...change }).ok).toBe(false)
  );
  it('accepts verified fractional weight', () =>
    expect(
      validateFoodPhoto({
        ...body,
        lines: [{ ...line, name: 'Tomate', quantity: '0,75', unit: 'kg' }],
      })
    ).toMatchObject({ ok: true, lines: [{ quantity: '0.75', unit: 'kg' }] }));
});
