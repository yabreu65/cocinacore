import { beforeEach,describe,expect,it,vi } from 'vitest';
import { emptyDraft } from '@/lib/profile/mobile/model';
const mocks=vi.hoisted(()=>({user:vi.fn(),get:vi.fn(),save:vi.fn()}));
vi.mock('@/lib/auth/server',()=>({requireUser:mocks.user}));
vi.mock('@/lib/db/repositories/mobileProfileRepository',()=>({getMobileProfile:mocks.get,saveMobileProfileSection:mocks.save,MobileProfileConflictError:class extends Error{}}));
vi.mock('@/lib/db/repositories/culinaryProfileRepository',()=>({ProfileTenantMismatchError:class extends Error{}}));
const {GET,PATCH}=await import('./route');
const {MobileProfileConflictError}=await import('@/lib/db/repositories/mobileProfileRepository');
const snapshot={draft:emptyDraft,revision:'a'.repeat(64),configured:[]};
const request=(body:unknown)=>new Request('http://localhost/api/profile/mobile',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
describe('authenticated mobile profile API',()=>{
  beforeEach(()=>{vi.resetAllMocks();mocks.user.mockResolvedValue({id:'u',tenant:{tenantId:'t'},fullName:'Example',email:'example@example.invalid'});mocks.get.mockResolvedValue(snapshot);mocks.save.mockResolvedValue(snapshot);});
  it('returns no-store user-owned data',async()=>{
    const response=await GET();expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toBe('no-store');expect(mocks.get).toHaveBeenCalledWith('u','t');
  });
  it('rejects missing sessions and tenant context before reads or writes',async()=>{
    mocks.user.mockRejectedValueOnce(new Error());expect((await GET()).status).toBe(401);
    mocks.user.mockResolvedValueOnce({id:'u',tenant:null});expect((await PATCH(request({}))).status).toBe(400);
    expect(mocks.get).not.toHaveBeenCalled();expect(mocks.save).not.toHaveBeenCalled();
  });
  it('rejects forged identity and cross-section fields',async()=>{
    const update={section:'time',value:{timeMinutes:37}};
    expect((await PATCH(request({revision:snapshot.revision,update,tenantId:'other'}))).status).toBe(400);
    expect((await PATCH(request({revision:snapshot.revision,update:{...update,value:{timeMinutes:37,allergies:[]}}}))).status).toBe(400);
    expect(mocks.save).not.toHaveBeenCalled();
  });
  it('passes the session scope and exact revision to the writer',async()=>{
    const update={section:'time',value:{timeMinutes:37}};
    expect((await PATCH(request({revision:snapshot.revision,update}))).status).toBe(200);
    expect(mocks.save).toHaveBeenCalledWith('u','t',update,snapshot.revision);
    mocks.save.mockRejectedValueOnce(new MobileProfileConflictError());
    expect((await PATCH(request({revision:snapshot.revision,update}))).status).toBe(409);
  });
});
