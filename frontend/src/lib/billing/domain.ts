export const billingCountries = ['AR', 'VE'] as const;
export const billingPlans = ['home', 'professional'] as const;
export type BillingCountry = (typeof billingCountries)[number];
export type BillingPlan = (typeof billingPlans)[number];
export type PaymentStatus = 'pending' | 'approved' | 'rejected';
export const MAX_RECEIPT_BYTES = 2 * 1024 * 1024;
export const currencyFor = (country: BillingCountry) => (country === 'AR' ? 'ARS' : 'VES');
export const isCountry = (v: unknown): v is BillingCountry => v === 'AR' || v === 'VE';
export const isPlan = (v: unknown): v is BillingPlan => v === 'home' || v === 'professional';

export function parsePriceMinor(value: unknown): number | null {
  if (typeof value !== 'string' || !/^\d{1,9}(?:[.,]\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ''] = value.trim().replace(',', '.').split('.');
  const amount = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return amount > 0 && amount <= 99999999999 ? amount : null;
}
export function normalizeReference(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const ref = value.trim().replace(/\s+/g, ' ').toUpperCase();
  return /^[A-Z0-9][A-Z0-9 .\/-]{3,79}$/.test(ref) ? ref : null;
}
export function receiptMime(bytes: Uint8Array): 'image/png' | 'image/jpeg' | null {
  if (bytes.length < 8 || bytes.length > MAX_RECEIPT_BYTES) return null;
  const png = [137, 80, 78, 71, 13, 10, 26, 10].every((b, i) => bytes[i] === b);
  if (png && bytes.length >= 45 && String.fromCharCode(...bytes.slice(12, 16)) === 'IHDR') {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16),
      height = view.getUint32(20);
    const end = String.fromCharCode(...bytes.slice(bytes.length - 8, bytes.length - 4));
    if (width > 0 && height > 0 && width * height <= 24000000 && end === 'IEND') return 'image/png';
  }
  if (
    bytes[0] === 255 &&
    bytes[1] === 216 &&
    bytes[2] === 255 &&
    bytes[bytes.length - 2] === 255 &&
    bytes[bytes.length - 1] === 217
  )
    return 'image/jpeg';
  return null;
}
export function formatMoney(minor: number | string, country: BillingCountry): string {
  return new Intl.NumberFormat('es', {
    style: 'currency',
    currency: currencyFor(country),
    currencyDisplay: 'code',
  }).format(Number(minor) / 100);
}
export function paidThrough(now: Date, previous: Date | null, trial: Date | null): Date {
  const start = Math.max(now.getTime(), previous?.getTime() ?? 0, trial?.getTime() ?? 0);
  return new Date(start + 30 * 24 * 60 * 60 * 1000);
}
