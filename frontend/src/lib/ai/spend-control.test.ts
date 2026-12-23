import { describe, expect, it } from 'vitest';
import { estimateMicroUsd } from './spend-control';

describe('estimateMicroUsd (PC04.1 conservative integer estimate)', () => {
  it('charges the full input window plus the hard output ceiling, rounded up to micro-USD', () => {
    // Tariff: $10 per 1M input, $30 per 1M output (typical documented shape).
    const tariff = { input: 10, cached: 2.5, output: 30 };
    // 200k input * $10/M = $2.00; 4k output * $30/M = $0.12 => $2.12 = 2_120_000 µUSD
    expect(estimateMicroUsd(tariff, 4_000, 200_000)).toBe(BigInt(2120000));
  });

  it('rounds up per token before multiplying: over-estimate, never under', () => {
    // 3 tokens at $1/M input: 3 µUSD exactly. 3 tokens at $0.5/M: ceil(0.5)=1
    // per token -> 3 µUSD (>= 1.5), never below the true cost.
    expect(estimateMicroUsd({ input: 1, cached: 0, output: 0 }, 0, 3)).toBe(BigInt(3));
    expect(estimateMicroUsd({ input: 0.5, cached: 0, output: 0 }, 0, 3)).toBe(BigInt(3));
  });

  it('uses the documented flat ceiling when the model has no trusted price', () => {
    expect(estimateMicroUsd(null, 999_999, 999_999)).toBe(BigInt(2000000));
  });

  it('never returns a negative estimate', () => {
    expect(estimateMicroUsd({ input: 10, cached: 0, output: 30 }, 0, 0)).toBe(BigInt(0));
    expect(estimateMicroUsd({ input: 10, cached: 0, output: 30 }, -5, -5)).toBe(BigInt(0));
  });

  it('ignores the cached rate for the conservative estimate (worst case has no cache)', () => {
    const tariff = { input: 10, cached: 0, output: 30 };
    expect(estimateMicroUsd(tariff, 1_000, 100_000)).toBe(estimateMicroUsd({ input: 10, cached: 10, output: 30 }, 1_000, 100_000));
  });
});
