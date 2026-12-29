import { getLocalDateInTimeZone, type StructuredMealPlan } from './structured-plan';
import { getMealPlanDayCount, type MealPlanPeriod } from './prompt';

export type PlanningHorizon = 7 | 14 | 30;

export function parsePlanningHorizon(value: unknown): PlanningHorizon | null {
  if (value === 7 || value === '7') return 7;
  if (value === 14 || value === '14') return 14;
  if (value === 30 || value === '30') return 30;
  return null;
}

export function periodHorizon(period: MealPlanPeriod): PlanningHorizon {
  return getMealPlanDayCount(period);
}

/** Prefer the longest supported horizon still covered by the confirmed calendar. */
export function suggestedPlanningHorizon(plan: StructuredMealPlan, now = new Date()): PlanningHorizon {
  const schedule = plan.schedule;
  if (!schedule) return periodHorizon(plan.period);
  const today = getLocalDateInTimeZone(now, schedule.timeZone);
  if (!today) return 7;
  const elapsed = Math.max(0, (Date.parse(today + 'T00:00:00Z') -
    Date.parse(schedule.startDate + 'T00:00:00Z')) / 86400000);
  const remaining = plan.dayCount - elapsed;
  return remaining >= 30 ? 30 : remaining >= 14 ? 14 : 7;
}
