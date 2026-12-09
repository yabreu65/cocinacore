import { getSafeRedirectPath } from './safeRedirect';
import { isPrivilegedRole } from './guards';
import type { TenantRole } from './types';

const HOUSEHOLD_ROOTS = ['/app', '/dashboard', '/members', '/billing', '/library', '/meal-planner', '/shopping-list', '/premium', '/profile', '/recipes'];

export function matchesPathPrefix(path: string, root: string): boolean {
  return path === root || path.startsWith(root + '/');
}

export function isHouseholdPath(path: string): boolean {
  return HOUSEHOLD_ROOTS.some(root => matchesPathPrefix(path, root));
}

export function isPlatformPath(path: string): boolean {
  return matchesPathPrefix(path, '/owner');
}

export function isPlatformApi(path: string): boolean {
  return matchesPathPrefix(path, '/api/owner') || matchesPathPrefix(path, '/api/embeddings');
}

export function isTenantPrivilegedPath(path: string): boolean {
  return matchesPathPrefix(path, '/members');
}

export function resolveLoginDestination(platform: boolean, role: TenantRole | undefined, next?: string | null): string {
  const fallback = platform ? '/owner' : '/app';
  const safe = getSafeRedirectPath(next);
  const path = new URL(safe, 'https://cocinacore.local').pathname;
  if (platform) return isPlatformPath(path) ? safe : fallback;
  if (!isHouseholdPath(path)) return fallback;
  if (isTenantPrivilegedPath(path) && !isPrivilegedRole(role)) return fallback;
  return matchesPathPrefix(path, '/dashboard') ? fallback : safe;
}
