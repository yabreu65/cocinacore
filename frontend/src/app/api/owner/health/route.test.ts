import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ auth: vi.fn(), owner: vi.fn(), query: vi.fn() }));
vi.mock('@/lib/auth/server', () => ({ requireUser: mocks.auth }));
vi.mock('@/lib/db/repositories/platformOwnerRepository', () => ({ isPlatformOwner: mocks.owner }));
vi.mock('@/lib/db', () => ({ query: mocks.query }));
vi.mock('ioredis', () => ({ default: class { async connect() {} async ping() { return 'PONG'; } disconnect() {} } }));
import { GET } from './route';
const request = () => new NextRequest('http://localhost/api/owner/health');
describe('owner active-provider health', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({ id: 'owner' });
    mocks.owner.mockResolvedValue(true);
    mocks.query.mockResolvedValue({});
    vi.stubEnv('DATABASE_URL', 'postgresql://test');
    vi.stubEnv('REDIS_URL', 'redis://test');
    vi.stubEnv('AI_PROVIDER', 'openai');
    vi.stubEnv('EMBEDDING_PROVIDER', 'openai');
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    vi.stubEnv('OPENAI_MODEL', 'gpt-6-luna');
    vi.stubEnv('OPENAI_EMBEDDING_MODEL', 'text-embedding-3-small');
    vi.stubEnv('GEMINI_API_KEY', 'unused-gemini-key');
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it('checks both selected OpenAI models without generation calls', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal('fetch', fetchMock);
    const response = await GET(request());
    expect(await response.json()).toMatchObject({ status: 'ok', providers: {generation: 'gpt-6-luna', embeddings: 'text-embedding-3-small'}, checks: {generation: {status: 'ok'}, embeddings: {status: 'ok'}} });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock).toHaveBeenCalledWith('https://api.openai.com/v1/models/gpt-6-luna', expect.objectContaining({ headers: {Authorization: 'Bearer test-key'} }));
    expect(fetchMock).toHaveBeenCalledWith('https://api.openai.com/v1/models/text-embedding-3-small', expect.any(Object));
  });
  it('reports missing or failing OpenAI without falling back to Gemini', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('private upstream detail', {status:403}));
    vi.stubGlobal('fetch', fetchMock);
    const result = await GET(request());
    const body = await result.text();
    expect(JSON.parse(body)).toMatchObject({status:'degraded', checks:{generation:{status:'fail'}, embeddings:{status:'fail'}}});
    expect(body).not.toContain('private upstream detail');
    vi.stubEnv('OPENAI_API_KEY', '');
    fetchMock.mockClear();
    expect(await (await GET(request())).json()).toMatchObject({status:'degraded', checks:{generation:{status:'not_configured'}}});
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects non-owners before any provider probe', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    mocks.owner.mockResolvedValue(false);
    expect((await GET(request())).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
