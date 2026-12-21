import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks = vi.hoisted(() => ({ requireUser: vi.fn(), isOwner: vi.fn(), save: vi.fn() }));
vi.mock('@/lib/auth/server', () => ({ requireUser: mocks.requireUser }));
vi.mock('@/lib/db/repositories/platformOwnerRepository', () => ({
  isPlatformOwner: mocks.isOwner,
}));
vi.mock('@/lib/db/repositories/editorialClassificationRepository', () => ({
  saveEditorialClassification: mocks.save,
}));
import { POST } from './route';

const edit = {
  bookId: '03600000-0000-4000-8000-000000000021',
  expectedRevision: 0,
  regions: ['asia'],
  country: null,
  specialties: ['bread'],
};
function req(
  body: unknown = edit,
  headers: Record<string, string> = { 'content-type': 'application/json' }
) {
  return new NextRequest('http://localhost/api/owner/global-books/classification', {
    method: 'POST',
    body: JSON.stringify(body),
    headers,
  });
}
describe('owner editorial API', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireUser.mockResolvedValue({ id: 'session-owner' });
    mocks.isOwner.mockResolvedValue(true);
    mocks.save.mockResolvedValue({ status: 'saved', revision: 1 });
  });
  it('denies unauthenticated and non-platform-owner requests', async () => {
    mocks.requireUser.mockRejectedValueOnce(new Error('unauthorized'));
    expect((await POST(req())).status).toBe(401);
    mocks.isOwner.mockResolvedValueOnce(false);
    expect((await POST(req())).status).toBe(403);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it('rejects cross-site, non-JSON, oversized and injected inputs', async () => {
    expect(
      (
        await POST(
          req(edit, { 'content-type': 'application/json', 'sec-fetch-site': 'cross-site' })
        )
      ).status
    ).toBe(400);
    expect((await POST(req(edit, { 'content-type': 'text/plain' }))).status).toBe(400);
    expect((await POST(req({ ...edit, country: 'x'.repeat(5000) }))).status).toBe(400);
    expect((await POST(req({ ...edit, tenantId: 'forged' }))).status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it('saves only with the actual authenticated user', async () => {
    const response = await POST(req());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ revision: 1 });
    expect(mocks.save).toHaveBeenCalledWith({ id: 'session-owner' }, edit);
  });
  it.each([
    ['conflict', 409],
    ['missing', 404],
    ['forbidden', 403],
  ])('maps %s to %s', async (status, code) => {
    mocks.save.mockResolvedValueOnce({ status });
    expect((await POST(req())).status).toBe(code);
  });
  it('does not expose database details on failure', async () => {
    mocks.save.mockRejectedValueOnce(new Error('secret connection string'));
    const response = await POST(req());
    expect(response.status).toBe(500);
    expect(await response.text()).not.toContain('secret connection');
  });
});
