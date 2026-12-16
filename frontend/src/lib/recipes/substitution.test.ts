import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  applyProposal,
  stockFor,
  pantryCandidates,
  substitutionRequestSchema,
  type SubstitutionProposal,
} from './substitution';
import { issueSubstitutionToken, verifySubstitutionToken } from './substitution-token';
const date = new Date('2026-12-16T12:00:00Z');
const ingredients = [
  { name: 'Pasta', quantity: '200', unit: 'g' },
  { name: 'Crema de leche', quantity: '150', unit: 'ml' },
];
const proposal: SubstitutionProposal = {
  title: 'Pasta con salsa de yogur',
  name: 'Yogur natural',
  quantity: '150',
  unit: 'g',
  reason: 'Textura más ligera. Añadir fuera del fuego.',
  instructions: 'Cocina la pasta. Fuera del fuego, mezcla con Yogur natural.',
};
const lot = {
  ingredient_name: 'Yogur natural',
  quantity: '0.1',
  unit: 'kg',
  expiration_date: '2026-12-20',
};
const uuid = (i: number) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0');
const scope = {
  userId: uuid(1),
  tenantId: uuid(2),
  recipeId: uuid(3),
  versionId: uuid(4),
  index: 1,
};
afterEach(() => vi.unstubAllEnvs());
describe('C02 substitution contract', () => {
  it('changes exactly one ingredient and leaves original immutable', () => {
    expect(applyProposal(ingredients, 1, proposal, [], 'Pasta con crema')).toEqual([
      ingredients[0],
      { name: 'Yogur natural', quantity: '150', unit: 'g' },
    ]);
    expect(ingredients[1].name).toBe('Crema de leche');
  });
  it('rejects restrictions, invalid quantity, duplicate, retained and undeclared ingredients', () => {
    expect(applyProposal(ingredients, 1, proposal, ['vegana'], 'Pasta')).toBeNull();
    for (const bad of [
      { ...proposal, quantity: '0' },
      { ...proposal, unit: 'al gusto' },
      { ...proposal, name: 'Pasta' },
      { ...proposal, instructions: 'Mezcla Yogur natural con crema de leche.' },
      { ...proposal, instructions: 'Mezcla Yogur natural con aceite.' },
      { ...proposal, title: 'Crema de leche con pasta' },
      { ...proposal, instructions: 'Cocina la pasta.' },
    ])
      expect(applyProposal(ingredients, 1, bad, [], 'Pasta')).toBeNull();
    expect(applyProposal(ingredients, 1, proposal, [], 'Conserva casera')).toBeNull();
  });
  it('compares actual stock across compatible lots; ignores expired and archived lots', () => {
    expect(
      stockFor(proposal.name, '150', 'g', [lot, { ...lot, quantity: '50', unit: 'g' }], date)
    ).toEqual({ status: 'enough', quantity: '150', unit: 'g' });
    expect(
      stockFor(
        proposal.name,
        '150',
        'g',
        [lot, { ...lot, expiration_date: '2026-12-01' }, { ...lot, archived_at: '2026-12-01' }],
        date
      ).status
    ).toBe('insufficient');
    expect(
      stockFor(proposal.name, '150', 'g', [{ ...lot, quantity: '200', unit: 'ml' }], date).status
    ).toBe('unknown');
    expect(stockFor('Ricota', '150', 'g', [lot], date).status).toBe('absent');
    expect(pantryCandidates([lot, { ...lot, expiration_date: '2026-12-01' }], date)).toHaveLength(
      1
    );
  });
  it('binds approval to signed proposal, user, recipe, version, profile and expiry', () => {
    vi.stubEnv('AUTH_SECRET', 'synthetic-test-secret-substitution');
    const now = Date.now(),
      token = issueSubstitutionToken(scope, proposal, [], now);
    expect(verifySubstitutionToken(token, scope, proposal, [], now)).toBe(true);
    for (const changed of [
      { ...scope, userId: uuid(8) },
      { ...scope, tenantId: uuid(8) },
      { ...scope, recipeId: uuid(8) },
      { ...scope, versionId: uuid(8) },
      { ...scope, index: 0 },
    ])
      expect(verifySubstitutionToken(token, changed, proposal, [], now)).toBe(false);
    expect(verifySubstitutionToken(token, scope, { ...proposal, quantity: '999' }, [], now)).toBe(
      false
    );
    expect(verifySubstitutionToken(token, scope, proposal, ['leche'], now)).toBe(false);
    expect(verifySubstitutionToken(token, scope, proposal, [], now + 900000)).toBe(false);
    expect(verifySubstitutionToken(token + 'x', scope, proposal, [], now)).toBe(false);
  });
  it('requires explicit confirmation and disallows forged scope', () => {
    const req = {
      action: 'apply',
      versionId: scope.versionId,
      index: 1,
      proposal,
      token: 'test',
      reviewed: true,
    };
    expect(substitutionRequestSchema.safeParse(req).success).toBe(true);
    expect(substitutionRequestSchema.safeParse({ ...req, reviewed: false }).success).toBe(false);
    expect(substitutionRequestSchema.safeParse({ ...req, tenantId: scope.tenantId }).success).toBe(
      false
    );
  });
});
