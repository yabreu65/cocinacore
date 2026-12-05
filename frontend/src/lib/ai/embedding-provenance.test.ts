import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attestEmbedding, verifyEmbeddingAttestation, type EmbeddingScope } from './embedding-provenance';

describe('PDF vector provenance', () => {
  const scope: EmbeddingScope = { userId: 'u1', tenantId: 't1', library: 'private' };
  const model = 'text-embedding-3-small';
  const vector = [0.1, 0.2];
  beforeEach(() => vi.stubEnv('AUTH_SECRET', 'test-only-secret'));
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });
  it('binds the exact content and vector to a model and authenticated scope', () => {
    const proof = attestEmbedding(scope, model, 'Rice', vector);
    expect(verifyEmbeddingAttestation(scope, model, 'Rice', vector, proof)).toBe(true);
    expect(verifyEmbeddingAttestation(scope, model, 'Rice', [0.2, 0.1], proof)).toBe(false);
    expect(verifyEmbeddingAttestation(scope, model, 'Tomato', vector, proof)).toBe(false);
    expect(verifyEmbeddingAttestation(scope, 'gemini-embedding-001', 'Rice', vector, proof)).toBe(false);
    expect(verifyEmbeddingAttestation({ ...scope, tenantId: 't2' }, model, 'Rice', vector, proof)).toBe(false);
    expect(verifyEmbeddingAttestation({ ...scope, userId: 'u2' }, model, 'Rice', vector, proof)).toBe(false);
    expect(verifyEmbeddingAttestation({ ...scope, library: 'global' }, model, 'Rice', vector, proof)).toBe(false);
  });
  it('rejects expired and malformed proofs', () => {
    vi.useFakeTimers();
    const proof = attestEmbedding(scope, model, 'Rice', vector);
    vi.advanceTimersByTime(7200000);
    expect(verifyEmbeddingAttestation(scope, model, 'Rice', vector, proof)).toBe(false);
    expect(verifyEmbeddingAttestation(scope, model, 'Rice', vector, 'invalid')).toBe(false);
  });
  it('fails closed without a signing secret', () => {
    const proof = attestEmbedding(scope, model, 'Rice', vector);
    vi.stubEnv('AUTH_SECRET', '');
    expect(verifyEmbeddingAttestation(scope, model, 'Rice', vector, proof)).toBe(false);
    expect(() => attestEmbedding(scope, model, 'Rice', vector)).toThrow();
  });
});
