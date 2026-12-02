export type CookingTimer = { remainingMs: number; deadline: number | null };

export const emptyCookingTimer: CookingTimer = { remainingMs: 0, deadline: null };

export function remainingCookingTime(timer: CookingTimer, now: number): number {
  return Math.max(0, timer.deadline === null ? timer.remainingMs : timer.deadline - now);
}

export function startCookingTimer(minutes: string, now: number): CookingTimer | null {
  const value = Number(minutes);
  if (!minutes.trim() || !Number.isInteger(value) || value < 1 || value > 240) return null;
  return { remainingMs: value * 60_000, deadline: now + value * 60_000 };
}

export function pauseCookingTimer(timer: CookingTimer, now: number): CookingTimer {
  return { remainingMs: remainingCookingTime(timer, now), deadline: null };
}

export function resumeCookingTimer(timer: CookingTimer, now: number): CookingTimer {
  if (timer.deadline !== null || timer.remainingMs <= 0) return timer;
  return { ...timer, deadline: now + timer.remainingMs };
}

export function formatCookingTime(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}
