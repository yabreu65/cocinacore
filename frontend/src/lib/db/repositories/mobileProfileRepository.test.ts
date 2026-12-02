import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ProfileTenantMismatchError } from './culinaryProfileRepository';
import { saveMobileProfileSection } from './mobileProfileRepository';
import { emptyDraft } from '@/lib/profile/mobile/model';
import { mobileSectionUpdate } from '@/lib/profile/mobile/sections';

const mocks = vi.hoisted(() => ({
  query: vi.fn(),
  scoped: vi.fn(async (_scope: unknown, fn: (client: {query: ReturnType<typeof vi.fn>}) => Promise<unknown>) => fn({query:mocks.query})),
  lock: vi.fn(),
}));
vi.mock('@/lib/db', () => ({scopedTransaction:mocks.scoped}));
vi.mock('./culinaryProfileRepository', () => ({
  lockCulinaryProfileUpdateInTransaction:mocks.lock,
  ProfileTenantMismatchError:class ProfileTenantMismatchError extends Error {},
}));
describe('saveMobileProfileSection',()=>{
  beforeEach(()=>{vi.clearAllMocks();mocks.query.mockReset();mocks.lock.mockResolvedValue(undefined);});
  it('locks the authenticated household and preserves all other sections',async()=>{
    const safety=mobileSectionUpdate('safety',{...emptyDraft,allergies:['peanut']}).value;
    const saved={safety,time:{timeMinutes:37}};
    mocks.query.mockResolvedValueOnce({rows:[{mobile_sections:{safety}}]}).mockResolvedValueOnce({rows:[{mobile_sections:saved}]});
    await expect(saveMobileProfileSection('user-1','tenant-1',{section:'time',value:{timeMinutes:37}})).resolves.toEqual(saved);
    expect(mocks.scoped).toHaveBeenCalledWith({userId:'user-1',tenantId:'tenant-1'},expect.any(Function));
    expect(mocks.lock).toHaveBeenCalledWith(expect.anything(),'user-1','tenant-1');
    expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.query.mock.invocationCallOrder[0]);
    expect(mocks.query).toHaveBeenNthCalledWith(1,expect.stringContaining('where user_id=$1 and tenant_id=$2'),['user-1','tenant-1']);
    expect(mocks.query).toHaveBeenNthCalledWith(2,expect.stringContaining('where user_culinary_profiles.tenant_id=excluded.tenant_id'),['user-1','tenant-1',JSON.stringify(saved)]);
  });
  it('never overwrites a malformed stored profile',async()=>{
    mocks.query.mockResolvedValueOnce({rows:[{mobile_sections:{safety:{allergies:['peanut']}}}]});
    await expect(saveMobileProfileSection('u','t',{section:'time',value:{timeMinutes:37}})).rejects.toThrow('Invalid persisted mobile profile');
    expect(mocks.query).toHaveBeenCalledTimes(1);
  });
  it('rejects a conflicting tenant row instead of returning success',async()=>{
    mocks.query.mockResolvedValueOnce({rows:[]}).mockResolvedValueOnce({rows:[]});
    await expect(saveMobileProfileSection('u','t',{section:'time',value:{timeMinutes:37}})).rejects.toBeInstanceOf(ProfileTenantMismatchError);
  });
  it('validates before any database operation',async()=>{
    await expect(saveMobileProfileSection('u','t',{section:'time',value:{timeMinutes:241}})).rejects.toThrow();
    expect(mocks.scoped).not.toHaveBeenCalled();
  });
});
