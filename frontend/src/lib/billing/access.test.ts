import { describe, expect, it } from 'vitest';
import { billingAccessState } from './access';
import {
  normalizeReference,
  parsePriceMinor,
  paidThrough,
  receiptMime,
  MAX_RECEIPT_BYTES,
} from './domain';
const end = '2026-12-29T12:00:00Z';
const now = Date.parse(end);
const state = (offset: number, pendingAt: string | null = null, paidUntil: string | null = null) =>
  billingAccessState({ trialUntil: end, paidUntil, pendingAt, now: now + offset });
describe('billing access', () => {
  it('preserves active paid time and legacy accounts', () => {
    expect(state(-1)).toBe('active');
    expect(state(1000, null, '2027-01-29T12:00:00Z')).toBe('active');
    expect(billingAccessState({ trialUntil: null, paidUntil: null, pendingAt: null, now })).toBe(
      'legacy'
    );
  });
  it('grants at most 48 hours for a payment submitted before expiry', () => {
    expect(state(1, end)).toBe('grace');
    expect(state(48 * 3600000, end)).toBe('expired');
    expect(state(1, '2026-12-29T12:00:01Z')).toBe('expired');
    expect(state(1)).toBe('expired');
  });
  it('extends from the latest of now, trial and paid time', () => {
    expect(paidThrough(new Date(end), new Date('2027-01-10T12:00:00Z'), null).toISOString()).toBe(
      '2027-02-09T12:00:00.000Z'
    );
    expect(paidThrough(new Date(end), null, new Date('2027-01-01T12:00:00Z')).toISOString()).toBe(
      '2027-01-31T12:00:00.000Z'
    );
  });
});
describe('billing validation', () => {
  it('parses exact minor units without accepting ambiguous amounts', () => {
    expect(parsePriceMinor('123.45')).toBe(12345);
    expect(parsePriceMinor('12')).toBe(1200);
    expect(parsePriceMinor('1,25')).toBe(125);
    for (const v of ['0', '1,234', '1.234', '-5', '1e3', '']) expect(parsePriceMinor(v)).toBeNull();
  });
  it('normalizes references and rejects invalid input', () => {
    expect(normalizeReference('  abc   123  ')).toBe('ABC 123');
    expect(normalizeReference('<script>')).toBeNull();
  });
  it('accepts only bounded PNG or JPEG signatures', () => {
    expect(receiptMime(new Uint8Array([255, 216, 255, 1, 2, 3, 255, 217]))).toBe('image/jpeg');
    expect(receiptMime(new Uint8Array(12))).toBeNull();
    expect(receiptMime(new Uint8Array(MAX_RECEIPT_BYTES + 1))).toBeNull();
  });
});
