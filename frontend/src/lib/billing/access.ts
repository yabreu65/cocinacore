export type BillingAccessState = 'legacy' | 'active' | 'grace' | 'expired';
export function billingAccessState(input: {
  trialUntil: string | null;
  paidUntil: string | null;
  pendingAt: string | null;
  now?: number;
}): BillingAccessState {
  const now = input.now ?? Date.now();
  const dates = [input.trialUntil, input.paidUntil]
    .flatMap((v) => (v ? [Date.parse(v)] : []))
    .filter(Number.isFinite);
  if (!dates.length) return 'legacy';
  const until = Math.max(...dates);
  if (now < until) return 'active';
  const submitted = input.pendingAt ? Date.parse(input.pendingAt) : NaN;
  if (Number.isFinite(submitted) && submitted <= until && now < until + 48 * 60 * 60 * 1000)
    return 'grace';
  return 'expired';
}
export function billingEnforcementEnabled() {
  return process.env.COCINACORE_BILLING_ENFORCEMENT === 'true';
}
