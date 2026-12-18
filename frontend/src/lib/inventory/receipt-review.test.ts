import { describe, expect, it } from 'vitest';
import { receiptReviewIssues } from './receipt-review';
import type { ReceiptDraft } from './receipt-import';
const base: ReceiptDraft = {
  merchant: 'Mercado',
  number: '001',
  date: '2026-12-15',
  currency: 'ARS',
  total: '100',
  lines: [{ name: 'Arroz', quantity: '1', unit: 'kg', amount: '100', itemKind: 'food' }],
};
const now = new Date('2026-12-15T15:00:00Z');
describe('receipt review indicators', () => {
  it('clears all warnings for a valid draft', () =>
    expect(receiptReviewIssues(base, 'UTC', now)).toMatchObject({ count: 0, mismatch: false }));
  it('highlights each missing field, not the entire receipt', () =>
    expect(
      receiptReviewIssues(
        {
          ...base,
          number: null,
          date: '2026-12-16',
          lines: [{ ...base.lines[0], quantity: null, unit: null }],
        },
        'UTC',
        now
      )
    ).toMatchObject({
      count: 4,
      fields: { number: true, date: true },
      lines: [{ quantity: true, unit: true }],
    }));
  it('marks lines without a proposed classification as pending review', () =>
    expect(
      receiptReviewIssues(
        {
          ...base,
          lines: [{ ...base.lines[0], itemKind: null, quantity: null, unit: null }],
        },
        'UTC',
        now
      )
    ).toMatchObject({
      count: 1,
      lines: [{ classification: true, quantity: false, unit: false }],
    }));
  it('requires quantity and unit for household lines too', () =>
    expect(
      receiptReviewIssues(
        {
          ...base,
          lines: [{ ...base.lines[0], itemKind: 'household', quantity: null, unit: null }],
        },
        'UTC',
        now
      )
    ).toMatchObject({
      count: 2,
      lines: [{ classification: false, quantity: true, unit: true }],
    }));
  it('detects exact cent differences including household products', () =>
    expect(receiptReviewIssues({ ...base, total: '100.01' }, 'UTC', now)).toMatchObject({
      count: 0,
      mismatch: true,
    }));
});
