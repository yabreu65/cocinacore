import { verifyEmbeddingAttestation } from '@/lib/ai/embedding-provenance';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getGeminiApiKey: vi.fn(),
  getGeminiEmbeddingModel: vi.fn(),
  checkRateLimit: vi.fn(),
  requireUser: vi.fn(),
  isPlatformOwner: vi.fn(),
}));

vi.mock('@/lib/ai/gemini-config', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/ai/gemini-config')>(),
  getGeminiApiKey: mocks.getGeminiApiKey,
  getGeminiEmbeddingModel: mocks.getGeminiEmbeddingModel,
}));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/auth/server', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/db/repositories/platformOwnerRepository', () => ({
  isPlatformOwner: mocks.isPlatformOwner,
}));

// PC04.1: allow-list the spend gate in tests without changing any expectation.
// Keeps the real AiSpendDeniedError, estimateMicroUsd and the rest of the module.
vi.mock('@/lib/ai/spend-control', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ai/spend-control')>()),
  requestAiSpendReservation: async () => ({
    allowed: true as const,
    reservationId: 'test-reservation',
    periodMonth: '2026-01-01',
  }),
  settleAiSpendReservation: async () => {},
  releaseAiSpendReservation: async () => {},
  sweepAbandonedAiSpendReservations: async () => 0,
}));

import { POST } from './route';

function request(): NextRequest {
  return new NextRequest('http://localhost/api/embeddings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ texts: ['cebolla'] }),
  });
}

describe('POST /api/embeddings error boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getGeminiApiKey.mockReturnValue('test-key');
    mocks.getGeminiEmbeddingModel.mockReturnValue('test-model');
    mocks.requireUser.mockResolvedValue({
      id: 'owner-1',
      tenant: { tenantId: 'tenant-1', role: 'owner', tenantType: 'home' },
    });
    mocks.isPlatformOwner.mockResolvedValue(true);
    mocks.checkRateLimit.mockResolvedValue({
      success: true,
      limit: 10,
      remaining: 9,
      resetAt: Math.floor(Date.now() / 1000) + 60,
      storage: 'redis',
    });
  });

  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it('returns OpenAI vectors signed for the authenticated owner only', async () => {
    vi.stubEnv('EMBEDDING_PROVIDER', 'openai');
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    vi.stubEnv('AUTH_SECRET', 'test-only-secret');
    const embedding = Array<number>(1536).fill(0.1);
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ model: 'text-embedding-3-small', data: [{index:0,embedding}] }));
    vi.stubGlobal('fetch',fetchMock);
    const response = await POST(request());
    expect(response.status).toBe(200);
    const result = await response.json() as {modelUsed:string;embeddings:number[][];proofs:string[]};
    expect(result.modelUsed).toBe('text-embedding-3-small');
    expect(verifyEmbeddingAttestation({userId:'owner-1',tenantId:null,library:'global'}, 'text-embedding-3-small','cebolla',result.embeddings[0],result.proofs[0])).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith('https://api.openai.com/v1/embeddings',expect.any(Object));
  });
  it('returns a generic response when the server key is unavailable', async () => {
    mocks.getGeminiApiKey.mockReturnValue('');

    const response = await POST(request());

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      error: 'El servicio de embeddings no está disponible temporalmente.',
    });
  });

  it('requires an authenticated platform owner before consuming provider quota', async () => {
    mocks.requireUser.mockRejectedValueOnce(new Error('Unauthorized'));

    const response = await POST(request());

    expect(response.status).toBe(401);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
  });

  it('rejects authenticated users without platform-owner authorization', async () => {
    mocks.isPlatformOwner.mockResolvedValueOnce(false);

    const response = await POST(request());

    expect(response.status).toBe(403);
    expect(mocks.checkRateLimit).not.toHaveBeenCalled();
  });

  it('does not expose an upstream body or private payload on malformed provider output', async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ secret: 'private provider details' }), { status: 200 })
      );
    try {
      const response = await POST(request());
      const body = (await response.json()) as { error: string };

      expect(response.status).toBe(502);
      expect(body.error).toBe('No se pudieron generar embeddings temporalmente.');
      expect(body.error).not.toContain('private provider details');
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it.each([
    null,
    { embeddings: [null] },
    { embeddings: [{ values: [] }] },
    { embeddings: [{ values: [1, '2'] }] },
    { embeddings: [{ values: [1, null] }] },
    { embeddings: [{ values: [1] }, { values: [2] }] },
    { embeddings: [{ values: [0.25, 0.5] }] },
    { embeddings: [{ values: Array(1536).fill(0) }] },
    { embeddings: [{ values: Array(3072).fill(1) }] },
  ])('rejects malformed embedding payload %#', async (payload) => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() => Promise.resolve(new Response(JSON.stringify(payload))));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const response = await POST(request());
      expect(response.status).toBe(502);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('preserves provider 429 and the longest explicit retry delay without exposing upstream details', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({
      error: { message: 'private upstream detail', details: [{
        '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '61.25s',
      }] },
    }, { status: 429, headers: { 'Retry-After': '40' } }));
    vi.stubGlobal('fetch', fetchMock);
    try {
      const response = await POST(request());
      expect(response.status).toBe(429);
      expect(response.headers.get('Retry-After')).toBe('62');
      expect(await response.json()).toEqual({
        error: 'Gemini ha alcanzado un límite de uso. Revisá la cuota del proyecto.',
        retryAfter: 62,
      });
      expect(fetchMock).toHaveBeenCalledOnce();
    } finally { vi.unstubAllGlobals(); }
  });

  it('does not invent a retry delay for quota rejection without RetryInfo', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      error: { message: 'private quota detail', details: [{ retryDelay: '1s' }] },
    }, { status: 429 })));
    try {
      const response = await POST(request());
      expect(response.status).toBe(429);
      expect(response.headers.has('Retry-After')).toBe(false);
      expect(await response.json()).toEqual({
        error: 'Gemini ha alcanzado un límite de uso. Revisá la cuota del proyecto.',
        retryAfter: null,
      });
    } finally { vi.unstubAllGlobals(); }
  });

  it('requests and accepts only the configured model and exact dimensions', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ embeddings: [{ embedding: { values: Array.from({ length: 1536 }, (_, i) => i === 0 ? 0.25 : 0.5) } }] }))
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const response = await POST(request());
      const body = (await response.json()) as { embeddings: number[][] };
      expect(response.status).toBe(200);
      expect(body.embeddings[0]).toHaveLength(1536);
      expect(body.embeddings[0].slice(0, 3)).toEqual([0.25, 0.5, 0.5]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, options] = fetchMock.mock.calls[0];
      expect(String(url)).toContain('/models/test-model:batchEmbedContents');
      expect(options?.body).toEqual(expect.stringContaining('"outputDimensionality":1536'));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
