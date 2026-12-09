import { describe, expect, it } from 'vitest';
import { resolveLoginDestination } from './access-scope';

describe('login destination', () => {
  it.each([null, '', '/owner', '/owner/health', '//evil.test', '/\\evil.test', 'https://evil.test', '/api/owner/health', '/recipes/../owner', '/login', '/dashboard'])('uses the household home for %s', next => {
    expect(resolveLoginDestination(false, 'owner', next)).toBe('/app');
  });
  it.each([null, '', '/app', '/dashboard', '/recipes', '//evil.test', '/owner/../app', '/api/owner/health'])('uses platform home for %s', next => {
    expect(resolveLoginDestination(true, 'member', next)).toBe('/owner');
  });
  it('keeps legitimate same-scope paths and restricts household member management', () => {
    expect(resolveLoginDestination(false, 'member', '/recipes/search?source=books')).toBe('/recipes/search?source=books');
    expect(resolveLoginDestination(true, 'member', '/owner/global-pdfs?filter=ready')).toBe('/owner/global-pdfs?filter=ready');
    expect(resolveLoginDestination(false, 'member', '/members')).toBe('/app');
    expect(resolveLoginDestination(false, 'admin', '/members')).toBe('/members');
  });
});
