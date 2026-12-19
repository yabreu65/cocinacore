import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  limit: vi.fn(),
  context: vi.fn(),
  generate: vi.fn(),
  key: vi.fn(),
  model: vi.fn(),
  embeddingKey: vi.fn(),
  rag: vi.fn(),
}));
vi.mock('@/lib/ai/embedding-config', () => ({ getEmbeddingApiKey: mocks.embeddingKey }));
vi.mock('@/lib/recipes/server-rag-context', () => ({ retrieveServerRagContext: mocks.rag }));
vi.mock('@/lib/auth/server', () => ({ requireUser: mocks.user }));
vi.mock('@/lib/rate-limit', () => ({ checkRateLimit: mocks.limit }));
vi.mock('@/lib/recipes/persisted-context', () => ({ loadPersistedRecipeContext: mocks.context }));
vi.mock('@/lib/ai/openai-generation', () => ({ generateOpenAIResponse: mocks.generate }));
vi.mock('@/lib/ai/openai-config', () => ({
  getOpenAIApiKey: mocks.key,
  getOpenAIModel: mocks.model,
}));
vi.mock('@/lib/serverLogger', () => ({ serverLogger: { info: vi.fn(), warn: vi.fn() } }));
import { POST } from './route';
const payload = { occasion: 'meal', guests: 8, restrictions: ['maní'] };
const req = (data: unknown = payload) =>
  new NextRequest('http://localhost/api/event-menu', {
    method: 'POST',
    body: JSON.stringify(data),
  });
const context = { profile: null, profileContext: '', inventoryLines: [], quickLots: [] };
const dish = (name: string) => ({
  outcome: 'recipe',
  title: name,
  servings: 8,
  ingredients: [{ name, quantity: '1', unit: 'kg', quantityNote: null }],
  steps: ['Cocina ' + name + '.'],
});
const result = JSON.stringify({
  outcome: 'menu',
  dishes: [dish('tomate'), dish('pollo'), dish('manzana')],
});
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv('AI_PROVIDER', 'openai');
  mocks.user.mockResolvedValue({ id: 'user-1', tenant: { tenantId: 'tenant-1' } });
  mocks.limit.mockResolvedValue({ success: true });
  mocks.context.mockResolvedValue(context);
  mocks.generate.mockResolvedValue({ text: result });
  mocks.key.mockReturnValue('fixture');
  mocks.model.mockReturnValue('fixture');
  mocks.embeddingKey.mockReturnValue('fixture-embedding');
});
afterEach(() => vi.unstubAllEnvs());
describe('C05 event menu boundary', () => {
  it('blocks unauthenticated and invalid input before provider access', async () => {
    mocks.user.mockRejectedValueOnce(Error('unauthorized'));
    expect((await POST(req())).status).toBe(401);
    expect((await POST(req({ ...payload, guests: 51 }))).status).toBe(400);
    expect(mocks.generate).not.toHaveBeenCalled();
    expect(mocks.context).not.toHaveBeenCalled();
  });
  it('fails closed if shared limiter unavailable or exceeded', async () => {
    mocks.limit.mockResolvedValueOnce({ success: false, storage: 'unavailable' });
    expect((await POST(req())).status).toBe(503);
    mocks.limit.mockResolvedValueOnce({ success: false, storage: 'redis' });
    expect((await POST(req())).status).toBe(429);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it('uses authenticated tenant and latest inventory, never caches the response', async () => {
    mocks.context
      .mockResolvedValueOnce(context)
      .mockResolvedValueOnce({
        ...context,
        quickLots: [
          { ingredient_name: 'tomate', quantity: '500', unit: 'g', expiration_date: null },
        ],
      });
    const res = await POST(req());
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    expect(await res.json()).toMatchObject({
      menu: {
        guests: 8,
        shopping: expect.arrayContaining([
          { name: 'tomate', required: '1 kg', status: 'short', missing: '500 g' },
        ]) as unknown,
      },
    });
    expect(mocks.context).toHaveBeenCalledTimes(2);
    expect(mocks.context).toHaveBeenCalledWith('user-1', 'tenant-1', true);
    expect(mocks.generate).toHaveBeenCalledTimes(1);
    expect(mocks.limit).toHaveBeenCalledWith(
      'event-menu-tenant',
      'tenant-1',
      undefined,
      expect.objectContaining({ requireSharedStore: true })
    );
  });
  it('uses only the selected source and labels the retrieved fragments as consulted', async () => {
    const libraryScope = { kind: 'book', library: 'private', bookId: '00000000-0000-4000-8000-000000000001' };
    mocks.rag.mockResolvedValue({ ragContextUsed: true, context: 'Información del libro', citations: [
      { sourceType: 'tenant_pdf', tenantBookId: libraryScope.bookId, tenantId: 'tenant-1', title: 'Mi libro', pageNumber: 7 },
    ] });
    const response = await POST(req({ ...payload, libraryScope }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ sources: [{ title: 'Mi libro', pageNumber: 7 }] });
    expect(mocks.rag).toHaveBeenCalledWith(expect.objectContaining({ tenantId: 'tenant-1', userId: 'user-1', libraryScope }));
    expect(mocks.generate).toHaveBeenCalledWith(expect.objectContaining({ prompt: expect.stringContaining('Información del libro') as unknown }));
  });
  it('does not generate or switch source when no matching document is found', async () => {
    mocks.rag.mockResolvedValue({ ragContextUsed: false, context: '', citations: [] });
    const response = await POST(req({ ...payload, libraryScope: { kind: 'private' } }));
    expect(response.status).toBe(422);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it('does not fall back to a generic menu if document search is unavailable', async () => {
    mocks.embeddingKey.mockReturnValueOnce(null);
    expect((await POST(req({ ...payload, libraryScope: { kind: 'all' } }))).status).toBe(503);
    expect(mocks.rag).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
    mocks.rag.mockRejectedValueOnce(new Error('offline'));
    expect((await POST(req({ ...payload, libraryScope: { kind: 'all' } }))).status).toBe(503);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it('rejects a forged source shape before generation', async () => {
    const response = await POST(req({ ...payload, libraryScope: { kind: 'private', tenantId: 'other' } }));
    expect(response.status).toBe(400);
    expect(mocks.rag).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it('rejects a conflicting newly persisted restriction and malformed model response', async () => {
    mocks.context
      .mockResolvedValueOnce(context)
      .mockResolvedValueOnce({ ...context, profile: { allergies: ['pollo'] } });
    expect((await POST(req())).status).toBe(422);
    mocks.generate.mockResolvedValueOnce({ text: 'bad JSON' });
    expect((await POST(req())).status).toBe(422);
  });
});
