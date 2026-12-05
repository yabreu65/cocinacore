import { createHmac, timingSafeEqual } from 'node:crypto';

export type EmbeddingModel = 'gemini-embedding-001' | 'text-embedding-3-small';
export type EmbeddingScope = { userId: string; tenantId: string | null; library: 'global' | 'private' };

const TTL_MS = 2 * 60 * 60 * 1000;
function signature(scope: EmbeddingScope, model: EmbeddingModel, content: string, vector: number[], expires: number): Buffer {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret || secret === 'CHANGE_ME') throw new Error('Embedding attestation unavailable');
  return createHmac('sha256', secret).update(JSON.stringify([
    'cocinacore:pdf-embedding:v1', scope.userId, scope.tenantId, scope.library,
    model, content, vector, expires,
  ])).digest();
}

export function attestEmbedding(scope: EmbeddingScope, model: EmbeddingModel, content: string, vector: number[]): string {
  const expires = Date.now() + TTL_MS;
  return `${expires}.${signature(scope, model, content, vector, expires).toString('hex')}`;
}

export function verifyEmbeddingAttestation(scope: EmbeddingScope, model: EmbeddingModel, content: string, vector: number[], proof: unknown): boolean {
  if (typeof proof !== 'string' || !/^\d{13}\.[a-f0-9]{64}$/.test(proof)) return false;
  const [rawExpires, digest] = proof.split('.');
  const expires = Number(rawExpires);
  if (expires <= Date.now() || expires > Date.now() + TTL_MS) return false;
  try {
    return timingSafeEqual(Buffer.from(digest, 'hex'), signature(scope, model, content, vector, expires));
  } catch { return false; }
}
