import { describe, it, expect } from 'vitest';
import { priority, validateDraft, type LeftoverDraft } from './leftover-draft';
const now = Date.parse('2026-12-15T18:00:00Z');
const base: LeftoverDraft = {
  name: 'Pollo al horno',
  portions: 2,
  preparedAt: '2026-12-15T12:00:00Z',
  storage: 'fridge',
  coldChainConfirmed: true,
};
describe('leftovers planning, not food safety certification', () => {
  it('prioritizes recent confirmed refrigerated dishes', () =>
    expect(priority(base, now)).toBe('today'));
  it('does not suggest reuse on unconfirmed storage', () =>
    expect(priority({ ...base, coldChainConfirmed: false }, now)).toBe('review'));
  it('does not suggest reuse of a frozen dish without thaw verification', () =>
    expect(priority({ ...base, storage: 'freezer' }, now)).toBe('frozen'));
  it('pauses suggestions after conservative 24 hour window', () =>
    expect(priority({ ...base, preparedAt: '2026-12-14T18:00:00Z' }, now)).toBe('review'));
  it('rejects invalid and future dates', () => {
    for (const preparedAt of ['', '2026-12-16T12:00:00Z'])
      expect(validateDraft({ ...base, preparedAt }, now)).not.toBeNull();
  });
  it('rejects invalid portions and blank names', () => {
    expect(validateDraft({ ...base, portions: 0 }, now)).not.toBeNull();
    expect(validateDraft({ ...base, name: ' ' }, now)).not.toBeNull();
  });
  it('permits recording unknown conservation without suggesting reuse', () =>
    expect(validateDraft({ ...base, coldChainConfirmed: false }, now)).toBeNull());
});
