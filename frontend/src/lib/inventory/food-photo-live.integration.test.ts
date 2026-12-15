import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { extractFoodPhoto } from './food-photo-scan';

describe.runIf(process.env.CC_FOOD_PHOTO_LIVE_TEST === '1')(
  'opt-in public food photograph recognition',
  () => {
    it('identifies clearly visible tomatoes and carrots without inventing their weights', async () => {
      const file = process.env.CC_FOOD_PHOTO_LIVE_IMAGE;
      if (!file) throw new Error('Public vegetable photo required');
      const start = Date.now();
      const draft = await extractFoodPhoto(readFileSync(file), 'image/jpeg');
      console.log(JSON.stringify({ elapsedMs: Date.now() - start, draft }));
      expect(draft.lines.some((row) => /tomate/i.test(row.name))).toBe(true);
      expect(draft.lines.some((row) => /zanahoria/i.test(row.name))).toBe(true);
      expect(
        draft.lines.every(
          (row) => row.quantity === null || (row.unit === 'unidad' && row.evidence === 'count')
        )
      ).toBe(true);
    }, 110000);
  }
);
