import { mealConsumptionKey, type MealConsumptionPayload } from './consumption';
import {
  getLocalDateInTimeZone,
  type StructuredMealPlan,
  type StructuredMeal,
} from './structured-plan';
import { plannedCalendarDate, weeklyGroups } from './weekly-view';

export type BatchDish = { key: string; date: string; forToday: boolean; meal: StructuredMeal };

export function pendingDishes(
  plan: StructuredMealPlan,
  week: number,
  consumed: MealConsumptionPayload,
  now: Date
): BatchDish[] {
  if (!plan.schedule?.portionConfirmation) return [];
  const today = getLocalDateInTimeZone(now, plan.schedule.timeZone);
  if (!today) return [];
  return (weeklyGroups(plan)[week] ?? []).flatMap((day) => {
    const date = plannedCalendarDate(plan, day.dayIndex);
    if (!date || date < today) return [];
    return day.meals.flatMap((meal) => {
      const key = mealConsumptionKey(day.dayIndex, meal.mealType);
      return consumed[key] || meal.recipeRef ? [] : [{ key, date, forToday: date === today, meal }];
    });
  });
}

export function organizeBatch(dishes: BatchDish[]) {
  // The planner already supplies totals for all diners. Never multiply by servings.
  const totals = new Map<string, { name: string; unit: string; quantity: number }>();
  const review: string[] = [];
  for (const { meal } of dishes) {
    if (!meal.ingredients.length) review.push(meal.title + ' · sin ingredientes detallados');
    for (const { name, unit, quantity } of meal.ingredients) {
      if (!unit || quantity === null || !Number.isFinite(quantity) || quantity <= 0) {
        review.push(name + ' · ' + meal.title);
        continue;
      }
      const key = JSON.stringify([name.trim().toLocaleLowerCase('es'), unit]);
      const current = totals.get(key);
      if (current) current.quantity += quantity;
      else totals.set(key, { name, unit, quantity });
    }
  }
  const order = [...dishes].sort((a, b) => (b.meal.prepMinutes ?? -1) - (a.meal.prepMinutes ?? -1));
  const minutes = dishes.every(({ meal }) => meal.prepMinutes != null)
    ? dishes.reduce((total, { meal }) => total + (meal.prepMinutes ?? 0), 0)
    : null;
  return { order, minutes, ingredients: [...totals.values()], review };
}
