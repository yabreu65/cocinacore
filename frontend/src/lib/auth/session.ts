import type { PoolClient } from 'pg';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { type NextRequest, type NextResponse } from 'next/server';
import {
  createSession as createSessionRow,
  findSessionByTokenHash,
  hashSessionToken,
  deleteSessionByTokenHash,
  touchSessionLastSeen,
  deleteExpiredSessions,
} from '@/lib/db/repositories/sessionRepository';
import { findUserByIdForAuth } from '@/lib/db/repositories/userRepository';
import { findTenantByIdForAuth } from '@/lib/db/repositories/tenantRepository';
import { AuthUser, AuthSession, TenantContext } from './types';
import { serverLogger } from '@/lib/serverLogger';
import type { DbOperationOptions } from '@/lib/db';

const DEFAULT_SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const LEGACY_COOKIE_NAME = process.env.AUTH_COOKIE_NAME?.trim() || 'cocinacore_session';
const HOST_COOKIE_NAME = '__Host-cocinacore_session';

/**
 * PC04.2 cookie transition: when AUTH_COOKIE_HOST_PREFIX_ENABLED=true, read the
 * hardened __Host- cookie first, falling back to the legacy name (existing
 * sessions keep working), and write both names so migrated browsers keep the
 * hardened cookie. The legacy write is dropped once rollout completes (set
 * AUTH_COOKIE_LEGACY_WRITE=false). __Host- requires Secure, no Domain attribute
 * and Path=/ — enforced by the options below.
 */
function isHostPrefixEnabled(): boolean {
  return process.env.AUTH_COOKIE_HOST_PREFIX_ENABLED === 'true';
}

function isLegacyWriteEnabled(): boolean {
  return process.env.AUTH_COOKIE_LEGACY_WRITE !== 'false';
}

interface CookieReader {
  get(name: string): { value: string } | undefined;
}

function readCookie(reader: CookieReader): string | undefined {
  if (isHostPrefixEnabled()) {
    const hardened = reader.get(HOST_COOKIE_NAME)?.value;
    if (hardened) return hardened;
  }
  return reader.get(LEGACY_COOKIE_NAME)?.value;
}

function getSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.trim() === '' || secret === 'CHANGE_ME') {
    throw new Error('AUTH_SECRET environment variable is required and must be changed.');
  }
  return new TextEncoder().encode(secret);
}

function getSessionTtlSeconds(): number {
  const configuredTtl = process.env.AUTH_SESSION_TTL_SECONDS;
  if (configuredTtl) {
    const parsed = Number.parseInt(configuredTtl, 10);
    return Number.isNaN(parsed) || parsed <= 0 ? DEFAULT_SESSION_TTL_SECONDS : parsed;
  }

  const legacyDays = process.env.SESSION_DAYS;
  if (legacyDays) {
    const parsedDays = Number.parseInt(legacyDays, 10);
    if (!Number.isNaN(parsedDays) && parsedDays > 0) return parsedDays * 24 * 60 * 60;
  }

  return DEFAULT_SESSION_TTL_SECONDS;
}

interface SessionCookieOptions {
  httpOnly: true;
  secure: boolean;
  sameSite: 'lax';
  path: string;
  maxAge: number;
}

function buildCookieOptions(): SessionCookieOptions {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: getSessionTtlSeconds(),
  };
}

export interface VerifiedTokenPayload {
  userId: string;
  email: string;
  fullName: string | null;
  tenantId: string | null;
  role: 'owner' | 'admin' | 'member';
  tenantType: 'home' | 'professional';
  onboardingCompleted: boolean;
  expiresAt: Date;
}

function isTenantRole(value: unknown): value is 'owner' | 'admin' | 'member' {
  return value === 'owner' || value === 'admin' || value === 'member';
}

function isTenantType(value: unknown): value is 'home' | 'professional' {
  return value === 'home' || value === 'professional';
}

export async function verifySessionToken(token: string): Promise<VerifiedTokenPayload | null> {
  try {
    const secret = getSecret();
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ['HS256'],
    });

    const userId = payload.sub;
    const exp = payload.exp;
    const email = payload.email;
    if (!userId || !exp || typeof email !== 'string') return null;

    const role = payload.role;
    const tenantType = payload.tenantType;
    if (!isTenantRole(role) || !isTenantType(tenantType)) return null;

    return {
      userId,
      email,
      fullName: typeof payload.fullName === 'string' ? payload.fullName : null,
      tenantId: typeof payload.tenantId === 'string' ? payload.tenantId : null,
      role,
      tenantType,
      onboardingCompleted: payload.onboardingCompleted === true,
      expiresAt: new Date(exp * 1000),
    };
  } catch (error) {
    serverLogger.warn('auth.session.verify_failed', {
      error: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}

export async function createSession(userId: string, client?: PoolClient): Promise<AuthSession> {
  const secret = getSecret();
  const ttlSeconds = getSessionTtlSeconds();
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);

  const user = await findUserByIdForAuth(userId, undefined, client);
  if (!user) {
    throw new Error('User not found during session creation');
  }

  const tenantRow = user.tenant_id
    ? await findTenantByIdForAuth(user.tenant_id, undefined, client)
    : null;
  const tenantType = tenantRow?.tenant_type ?? 'home';

  const token = await new SignJWT({
    sub: userId,
    email: user.email,
    fullName: user.full_name,
    tenantId: user.tenant_id,
    role: user.role,
    tenantType,
    onboardingCompleted: user.onboarding_completed,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setJti(crypto.randomUUID())
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(secret);

  const tokenHash = await hashSessionToken(token);
  if (client) await createSessionRow(userId, tokenHash, expiresAt, client);
  else await createSessionRow(userId, tokenHash, expiresAt);

  return {
    token,
    expiresAt,
    user: await buildAuthUser(user, {}, client),
  };
}

export async function buildAuthUser(
  user: NonNullable<Awaited<ReturnType<typeof findUserByIdForAuth>>>,
  options: DbOperationOptions = {},
  client?: PoolClient
): Promise<AuthUser> {
  let tenant: TenantContext | null = null;
  if (user.tenant_id) {
    const tenantRow = await findTenantByIdForAuth(user.tenant_id, options, client);
    if (tenantRow) {
      tenant = {
        tenantId: tenantRow.id,
        role: user.role,
        tenantType: tenantRow.tenant_type,
        onboardingCompleted: user.onboarding_completed,
      };
    }
  }

  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    tenant,
    termsAcceptedAt: user.terms_accepted_at,
    termsVersion: user.terms_version,
    onboardingCompleted: user.onboarding_completed,
  };
}

export async function resolveSessionToken(
  token: string,
  options?: DbOperationOptions
): Promise<AuthSession | null> {
  const verified = await verifySessionToken(token);
  if (!verified) return null;

  const tokenHash = await hashSessionToken(token);
  const sessionRow = await findSessionByTokenHash(tokenHash, options);
  if (!sessionRow) return null;

  const user = await findUserByIdForAuth(verified.userId, options);
  if (!user) return null;

  await touchSessionLastSeen(tokenHash, options);
  // PC04.2: opportunistic expired-session cleanup (best-effort, bounded by a
  // statement timeout, never blocks the login path on failure).
  void (async () => {
    try {
      await deleteExpiredSessions();
    } catch { /* cleanup is opportunistic */ }
  })();

  return {
    token,
    expiresAt: verified.expiresAt,
    user: await buildAuthUser(user, options),
  };
}

export async function getSessionFromRequest(
  request: NextRequest,
  options?: DbOperationOptions
): Promise<AuthSession | null> {
  const cookieValue = readCookie(request.cookies);
  if (!cookieValue) return null;
  return resolveSessionToken(cookieValue, options);
}

export async function getSessionFromCookies(): Promise<AuthSession | null> {
  const cookieStore = await cookies();
  const cookieValue = readCookie(cookieStore);
  if (!cookieValue) return null;
  return resolveSessionToken(cookieValue);
}

export async function setSessionCookie(
  response: NextResponse,
  session: AuthSession
): Promise<void> {
  response.cookies.set(HOST_COOKIE_NAME, session.token, {
    ...buildCookieOptions(),
    secure: true,
  });
  if (!isHostPrefixEnabled() || isLegacyWriteEnabled()) {
    response.cookies.set(LEGACY_COOKIE_NAME, session.token, buildCookieOptions());
  }
}

export async function clearSessionCookie(response: NextResponse): Promise<void> {
  response.cookies.set(HOST_COOKIE_NAME, '', {
    ...buildCookieOptions(),
    secure: true,
    maxAge: 0,
  });
  response.cookies.set(LEGACY_COOKIE_NAME, '', {
    ...buildCookieOptions(),
    maxAge: 0,
  });
}

export async function revokeSession(request: NextRequest, response: NextResponse): Promise<void> {
  const token = readCookie(request.cookies);
  if (token) {
    await deleteSessionByTokenHash(await hashSessionToken(token));
  }
  await clearSessionCookie(response);
}

export function generateSessionTokenForTesting(userId: string): string {
  // Not exported from barrel; only for tests if needed.
  return `${userId}-${Date.now()}`;
}
