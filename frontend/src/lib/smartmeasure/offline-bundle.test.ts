import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import { smartMeasureCatalog } from './catalog';
import { convertSmartMeasure, type KitchenProfile } from './convert';
import {
  convertFilledSpoon,
  publishedSpoonFoods,
  type Spoon,
  type SpoonFill,
} from './filled-spoons';

const bundle = readFileSync(
  new URL('../../../public/smartmeasure-offline-engine.js', import.meta.url),
  'utf8'
);
const context = runInNewContext(bundle + '\n;globalThis.CCSmartMeasure') as {
  catalog: typeof import('./catalog');
  convert: typeof import('./convert');
  filled: typeof import('./filled-spoons');
};

describe('offline SmartMeasure bundle', () => {
  it('matches the checked-in sources and compiler output', () => {
    const script = fileURLToPath(
      new URL('../../../scripts/build-smartmeasure-offline.mjs', import.meta.url)
    );
    expect(() => execFileSync(process.execPath, [script, '--check'])).not.toThrow();
  }, 30000);

  it('uses the same catalog and results in both directions and all profiles', () => {
    expect(context.catalog.smartMeasureCatalog.source.sha256).toBe(
      smartMeasureCatalog.source.sha256
    );
    const profiles: KitchenProfile[] = ['us-kitchen', 'metric-kitchen', 'australian-kitchen'];
    for (const food of smartMeasureCatalog.foods)
      for (const portion of food.portions) {
        const measure = {
          unit: portion.unit,
          ...(portion.preparation ? { preparation: portion.preparation } : {}),
          ...(portion.size ? { size: portion.size } : {}),
        };
        for (const profile of profiles)
          for (const reverse of [false, true]) {
            const request = {
              amount: '1,5',
              profile,
              reference: { foodId: food.fdcId, portionId: portion.id },
              from: reverse ? { unit: 'g' as const } : measure,
              to: reverse ? measure : { unit: 'g' as const },
            };
            expect(JSON.stringify(context.convert.convertSmartMeasure(request))).toBe(
              JSON.stringify(convertSmartMeasure(request))
            );
          }
      }
  }, 60000);

  it('matches published and personal spoon references, including unavailable combinations', () => {
    for (const food of publishedSpoonFoods)
      for (const spoon of ['teaspoon', 'tablespoon'] as Spoon[])
        for (const fill of ['level', 'rounded', 'heaped'] as SpoonFill[])
          for (const direction of ['spoons-to-grams', 'grams-to-spoons'] as const) {
            const request = {
              amount: '1 1/2',
              spoon,
              fill,
              direction,
              reference: { kind: 'published' as const, foodId: food.id },
            };
            expect(JSON.stringify(context.filled.convertFilledSpoon(request))).toBe(
              JSON.stringify(convertFilledSpoon(request))
            );
          }
    const personal = {
      amount: '2',
      spoon: 'tablespoon' as const,
      fill: 'rounded' as const,
      direction: 'spoons-to-grams' as const,
      reference: { kind: 'personal' as const, gramsPerSpoon: '8,5' },
    };
    expect(JSON.stringify(context.filled.convertFilledSpoon(personal))).toBe(
      JSON.stringify(convertFilledSpoon(personal))
    );
  });
});
