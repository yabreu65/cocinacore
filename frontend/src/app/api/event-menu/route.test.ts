import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({
  user: vi.fn(),
  limit: vi.fn(),
  context: vi.fn(),
  generate: vi.fn(),
  key: vi.fn(),
  model: vi.fn(),
}));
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
  it('rejects a conflicting newly persisted restriction and malformed model response', async () => {
    mocks.context
      .mockResolvedValueOnce(context)
      .mockResolvedValueOnce({ ...context, profile: { allergies: ['pollo'] } });
    expect((await POST(req())).status).toBe(422);
    mocks.generate.mockResolvedValueOnce({ text: 'bad JSON' });
    expect((await POST(req())).status).toBe(422);
  });
});
