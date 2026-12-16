import { createHmac, timingSafeEqual, createHash } from 'node:crypto';
import { z } from 'zod';
import type { SubstitutionProposal } from './substitution';
const payloadSchema = z
  .object({
    userId: z.string().uuid(),
    tenantId: z.string().uuid(),
    recipeId: z.string().uuid(),
    versionId: z.string().uuid(),
    index: z.number().int().min(0).max(99),
    digest: z.string().length(64),
    profile: z.string().length(64),
    expires: z.number().int(),
  })
  .strict();
type Payload = z.infer<typeof payloadSchema>;
const digest = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
function sign(value: string) {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret || secret === 'CHANGE_ME') throw new Error('Signing unavailable');
  return createHmac('sha256', secret)
    .update('cocinacore:substitution:v1:' + value)
    .digest('base64url');
}
export function issueSubstitutionToken(
  scope: Omit<Payload, 'digest' | 'profile' | 'expires'>,
  proposal: SubstitutionProposal,
  restrictions: readonly string[],
  now = Date.now()
) {
  const payload: Payload = {
    ...scope,
    digest: digest(proposal),
    profile: digest(restrictions),
    expires: now + 15 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return encoded + '.' + sign(encoded);
}
export function verifySubstitutionToken(
  token: string,
  scope: Omit<Payload, 'digest' | 'profile' | 'expires'>,
  proposal: SubstitutionProposal,
  restrictions: readonly string[],
  now = Date.now()
) {
  try {
    if (token.length > 2048) return false;
    const [encoded, signature, ...rest] = token.split('.');
    if (!encoded || !signature || rest.length || signature.length !== 43) return false;
    if (!timingSafeEqual(Buffer.from(signature), Buffer.from(sign(encoded)))) return false;
    const p = payloadSchema.parse(JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')));
    return (
      p.expires > now &&
      p.expires <= now + 15 * 60 * 1000 &&
      p.userId === scope.userId &&
      p.tenantId === scope.tenantId &&
      p.recipeId === scope.recipeId &&
      p.versionId === scope.versionId &&
      p.index === scope.index &&
      p.digest === digest(proposal) &&
      p.profile === digest(restrictions)
    );
  } catch {
    return false;
  }
}
