import { describe, it, expect } from 'vitest';
import { pendingDishes, organizeBatch } from './batch-cooking';
import type { StructuredMealPlan } from './structured-plan';
const now = new Date('2026-12-03T01:00:00Z');
function fixture(): StructuredMealPlan {
  return {
    period: 'month',
    dayCount: 30,
    schedule: {
      startDate: '2026-12-01',
      timeZone: 'America/Argentina/Buenos_Aires',
      confirmedAt: now.toISOString(),
      portionConfirmation: { peopleCount: 4, confirmedAt: now.toISOString() },
    },
    days: Array.from({ length: 30 }, (_, i) => ({
      dayIndex: i + 1,
      label: 'Día ' + (i + 1),
      meals: [
        {
          mealType: 'lunch',
          title: 'Plato ' + (i + 1),
          description: null,
          prepMinutes: i + 10,
          ingredients: [{ name: 'Arroz', quantity: 150, unit: 'g' }],
        },
      ],
    })),
  };
}
describe('C03 weekly batches', () => {
  it('requires confirmed portions and a valid local date', () => {
    const plan = fixture();
    expect(pendingDishes(plan, 0, {}, new Date(NaN))).toEqual([]);
    delete plan.schedule!.portionConfirmation;
    expect(pendingDishes(plan, 0, {}, now)).toEqual([]);
  });
  it('uses local dates and skips consumed, linked and previous meals', () => {
    const plan = fixture();
    plan.days[2].meals[0].recipeRef = { recipeId: 'r', versionId: 'v' };
    expect(
      pendingDishes(
        plan,
        0,
        {
          '4:lunch': {
            dayIndex: 4,
            mealTitle: 'Plato 4',
            mealType: 'lunch',
            consumedAt: now.toISOString(),
            decrements: [],
            skipped: [],
          },
        },
        now
      ).map((d) => d.date)
    ).toEqual(['2026-12-02', '2026-12-05', '2026-12-06', '2026-12-07']);
  });
  it('isolates the partial last week', () => {
    expect(pendingDishes(fixture(), 4, {}, now).map((d) => d.key)).toEqual([
      '29:lunch',
      '30:lunch',
    ]);
  });
  it('adds only equal units once per dish and sorts without changing the plan', () => {
    const dishes = pendingDishes(fixture(), 0, {}, now).slice(0, 2);
    dishes[1].meal.ingredients[0].name = 'arroz';
    dishes[1].meal.ingredients.push({ name: 'Arroz', quantity: 1, unit: 'taza' });
    const batch = organizeBatch(dishes);
    expect(batch.ingredients.map((i) => [i.quantity, i.unit])).toEqual([
      [300, 'g'],
      [1, 'taza'],
    ]);
    expect(batch.minutes).toBe(23);
    expect(batch.order[0].key).toBe('3:lunch');
    expect(dishes[0].key).toBe('2:lunch');
    expect(dishes[0].meal.ingredients[0].quantity).toBe(150);
  });
  it('flags gaps without guessing totals or time', () => {
    const dishes = pendingDishes(fixture(), 0, {}, now).slice(0, 2);
    dishes[0].meal.ingredients = [];
    dishes[1].meal.prepMinutes = null;
    dishes[1].meal.ingredients.push(
      { name: 'Sal', quantity: null, unit: 'g' },
      { name: 'Aceite', quantity: 2, unit: null }
    );
    const batch = organizeBatch(dishes);
    expect(batch.minutes).toBeNull();
    expect(batch.ingredients).toHaveLength(1);
    expect(batch.review).toHaveLength(3);
  });
});

it('distinguishes today from future portions across local midnight', () => {
  const plan = fixture();
  const before = pendingDishes(plan, 0, {}, now);
  expect(before.filter((d) => d.forToday).map((d) => d.date)).toEqual(['2026-12-02']);
  expect(before[1].forToday).toBe(false);
  const after = pendingDishes(plan, 0, {}, new Date('2026-12-03T03:00:00Z'));
  expect(after.filter((d) => d.forToday).map((d) => d.date)).toEqual(['2026-12-03']);
  expect(pendingDishes(plan, 1, {}, now).some((d) => d.forToday)).toBe(false);
});
