import { getLocalDateInTimeZone, type StructuredMealPlan, type StructuredMealPlanDay, type StructuredMealType } from './structured-plan';
import type { MealConsumptionPayload } from './consumption';

export function plannedCalendarDate(plan: StructuredMealPlan, dayIndex: number, previewStartDate?: string): string | null {
  const date = plan.schedule?.startDate ?? previewStartDate ?? plan.proposedStartDate;
  if (!date || !Number.isInteger(dayIndex) || dayIndex < 1 || dayIndex > plan.dayCount) return null;
  const start = new Date(date + 'T00:00:00.000Z');
  if (!Number.isFinite(start.getTime()) || start.toISOString().slice(0, 10) !== date) return null;
  start.setUTCDate(start.getUTCDate() + dayIndex - 1);
  return start.toISOString().slice(0, 10);
}

export function weeklyGroups(plan: StructuredMealPlan): StructuredMealPlanDay[][] {
  const groups: StructuredMealPlanDay[][] = [];
  for (const day of plan.days) {
    const week = Math.floor((day.dayIndex - 1) / 7);
    (groups[week] ??= []).push(day);
  }
  return groups;
}

export function eligibleSwapDays(plan: StructuredMealPlan, consumptions: MealConsumptionPayload, mealType: StructuredMealType, now: Date, lockedKeys: readonly string[] = []): StructuredMealPlanDay[] {
  if (!plan.schedule?.portionConfirmation && (!plan.proposedStartDate || plan.schedule)) return [];
  const today = plan.schedule ? getLocalDateInTimeZone(now, plan.schedule.timeZone) : null;
  if (plan.schedule && !today) return [];
  return plan.days.filter((day) => {
    const date = plannedCalendarDate(plan, day.dayIndex);
    const meal = day.meals.find((candidate) => candidate.mealType === mealType);
    const key = day.dayIndex + ':' + mealType;
    return !!date && (today === null || date >= today) && !!meal && !meal.recipeRef && !consumptions[key] && !lockedKeys.includes(key);
  });
}

export function swapPlannedMeals(plan: StructuredMealPlan, consumptions: MealConsumptionPayload, mealType: StructuredMealType, first: number, second: number, now: Date, lockedKeys: readonly string[] = []): StructuredMealPlan | null {
  if (first === second) return null;
  const eligible = eligibleSwapDays(plan, consumptions, mealType, now, lockedKeys);
  const a = eligible.find((day) => day.dayIndex === first)?.meals.find((meal) => meal.mealType === mealType);
  const b = eligible.find((day) => day.dayIndex === second)?.meals.find((meal) => meal.mealType === mealType);
  if (!a || !b || JSON.stringify(a) === JSON.stringify(b)) return null;
  return {
    ...plan,
    days: plan.days.map((day) => day.dayIndex !== first && day.dayIndex !== second ? day : {
      ...day, meals: day.meals.map((meal) => meal.mealType !== mealType ? meal : day.dayIndex === first ? b : a),
    }),
  };
}
