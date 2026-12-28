import {
  divideQuantity, multiplyQuantity, parseExactQuantity, quantityNumber, rational,
} from '../inventory/exact-quantity';

/** A provisional cost using a user-supplied price per kilogram. */
export function estimateMeasureCost(
  grams: { numerator: string; denominator: string }, pricePerKg: string
): number | null {
  if (!/^\d{1,100}$/.test(grams.numerator) || !/^\d{1,100}$/.test(grams.denominator)) return null;
  const denominator = BigInt(grams.denominator);
  const price = parseExactQuantity(pricePerKg);
  if (denominator === BigInt(0) || !price || price.numerator <= BigInt(0)) return null;
  const mass = rational(BigInt(grams.numerator), denominator);
  const cost = divideQuantity(multiplyQuantity(mass, price), rational(BigInt(1000)));
  const value = quantityNumber(cost);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
