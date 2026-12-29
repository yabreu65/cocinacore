import { type NextRequest, NextResponse } from 'next/server';
import { buildLoginRedirect, isPrivilegedRole } from '@/lib/auth/guards';
import { isHouseholdPath, isPlatformPath, isPlatformApi, isTenantPrivilegedPath, matchesPathPrefix, resolveLoginDestination } from '@/lib/auth/access-scope';
import { getSessionFromRequest } from '@/lib/auth/session';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import { billingEnforcementEnabled } from '@/lib/billing/access';

const PUBLIC_PATHS = new Set(['/', '/login', '/signup', '/invite', '/mfa']);
const PUBLIC_PREFIXES = ['/api/health', '/_next', '/favicon', '/api/auth'];

function isPublicPath(path: string): boolean {
  return PUBLIC_PATHS.has(path) || PUBLIC_PREFIXES.some(root => matchesPathPrefix(path, root));
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const api = pathname.startsWith('/api/');
  const household = isHouseholdPath(pathname);
  const platformPage = isPlatformPath(pathname);
  if (isPublicPath(pathname) && pathname !== '/login') return NextResponse.next();
  if (!household && !platformPage && !api && pathname !== '/login') return NextResponse.next();

  try {
    const session = await getSessionFromRequest(request);
    if (!session?.user) {
      if (pathname === '/login') return NextResponse.next();
      if (api) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      return NextResponse.redirect(buildLoginRedirect(request.url, pathname, search));
    }

    const platform = await isPlatformOwner(session.user);
    const role = session.user.tenant?.role;
    if (pathname === '/login') {
      const destination = resolveLoginDestination(platform, role, request.nextUrl.searchParams.get('next'));
      return NextResponse.redirect(new URL(destination, request.url));
    }
    const platformApi = isPlatformApi(pathname);
    if (api && platform !== platformApi) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }
    if (platformPage && !platform) return NextResponse.redirect(new URL('/app', request.url));
    if (household && platform) return NextResponse.redirect(new URL('/owner', request.url));
    if (isTenantPrivilegedPath(pathname) && (!session.user.tenant || !isPrivilegedRole(role))) {
      return NextResponse.redirect(new URL('/app', request.url));
    }
    // The billing area remains reachable so an expired account can renew.
    if (!platform && session.user.tenant && billingEnforcementEnabled() &&
        (household || api) && !matchesPathPrefix(pathname, '/billing') &&
        !matchesPathPrefix(pathname, '/api/billing')) {
      const { getBillingAccess } = await import('@/lib/billing/repository');
      const state = await getBillingAccess(session.user);
      if (state === 'expired') {
        return api
          ? NextResponse.json({ error: 'Tu plan venció. Revisá Mi plan para renovar.', code: 'BILLING_EXPIRED' }, { status: 402, headers: { 'Cache-Control': 'no-store' } })
          : NextResponse.redirect(new URL('/billing', request.url));
      }
    }
    return NextResponse.next({ request });
  } catch {
    // Never interpret a failed authority lookup as a normal household account.
    return api
      ? NextResponse.json({ error: 'Servicio de autenticación temporalmente no disponible.' }, { status: 503 })
      : new NextResponse('Servicio de autenticación temporalmente no disponible. Volvé a intentar.', { status: 503 });
  }
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
