import { type AuthUser } from '@/lib/auth/types';

/**
 * PC04.1 — build the spend-gate context for an OpenAI call from the resolved
 * user (cookie session OR warmup capability actor). Returns undefined when the
 * caller is unauthenticated (public paths never reach OpenAI anyway) so the
 * gate can be wired uniformly.
 */
export function buildAiSpendContext(
  user: AuthUser | null,
  feature: string,
  requestedModel: string,
  maxOutputTokens: number,
  maxInputTokens?: number,
) {
  if (!user?.tenant) return undefined;
  return {
    tenantId: user.tenant.tenantId,
    userId: user.id,
    feature,
    requestedModel,
    maxOutputTokens,
    maxInputTokens,
  };
}

/** Map a spend denial to the user-facing 503 the approved UX specifies. */
export function aiSpendDeniedResponse(reason: 'disabled' | 'platform_budget_exhausted' | 'household_budget_exhausted' | 'unavailable') {
  return {
    error: 'Esta función de CocinaCore no está disponible temporalmente. Puedes continuar utilizando las demás funciones de la aplicación.',
    reason,
  };
}
