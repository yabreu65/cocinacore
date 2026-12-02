import { describe, expect, it } from 'vitest';
import { emptyCookingTimer, formatCookingTime, pauseCookingTimer, remainingCookingTime, resumeCookingTimer, startCookingTimer } from './cooking-timer';

describe('local cooking timer', () => {
  it('rejects invalid or unbounded durations', () => {
    for (const value of ['', '0', '-1', '1.5', '241', 'NaN', 'Infinity']) expect(startCookingTimer(value, 1000)).toBeNull();
    expect(startCookingTimer('240', 1000)?.remainingMs).toBe(14400000);
  });
  it('uses an absolute deadline rather than counting interval callbacks', () => {
    const timer = startCookingTimer('5', 1000)!;
    expect(remainingCookingTime(timer, 181000)).toBe(120000);
    expect(remainingCookingTime(timer, 400000)).toBe(0);
    expect(formatCookingTime(remainingCookingTime(timer, 400000))).toBe('00:00');
  });
  it('preserves remaining time when paused and resumes from the new instant', () => {
    const paused = pauseCookingTimer(startCookingTimer('1', 1000)!, 21000);
    expect(remainingCookingTime(paused, 80000)).toBe(40000);
    expect(remainingCookingTime(resumeCookingTimer(paused, 80000), 90000)).toBe(30000);
    expect(resumeCookingTimer(emptyCookingTimer, 1000)).toEqual(emptyCookingTimer);
    expect(formatCookingTime(59999)).toBe('01:00');
  });
});
