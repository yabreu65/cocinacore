import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserCulinaryProfileRow } from '@/lib/db/types';
import type { UserCulinaryProfileTermWithLabel } from './culinaryProfileRepository';
import { getMobileProfile, MobileProfileConflictError, saveMobileProfileSection } from './mobileProfileRepository';
import { emptyDraft } from '@/lib/profile/mobile/model';
import { mobileSectionUpdate } from '@/lib/profile/mobile/sections';

const mocks=vi.hoisted(()=>({query:vi.fn(),scope:vi.fn(),lock:vi.fn(),profile:vi.fn(),terms:vi.fn()}));
vi.mock('@/lib/db',()=>({scopedTransaction:async(scope:unknown,fn:(client:{query:typeof mocks.query})=>Promise<unknown>)=>{mocks.scope(scope);return fn({query:mocks.query});}}));
vi.mock('./culinaryProfileRepository',()=>({lockCulinaryProfileUpdateInTransaction:mocks.lock,findCulinaryProfileByUserIdInTransaction:mocks.profile,findCulinaryProfileTermsByUserIdInTransaction:mocks.terms,ProfileTenantMismatchError:class extends Error{}}));
const row:UserCulinaryProfileRow={user_id:'u',tenant_id:'t',level:null,available_time_minutes:null,disliked_ingredients:[],allergies:['Maní'],household_members:[],created_at:'2026-01-01',updated_at:'2026-01-01',mobile_sections:{}};
const legacyTerm:UserCulinaryProfileTermWithLabel={user_id:'u',term_id:'d',preference_type:'avoid',term_label:'Sin TACC',weight:1,created_at:'2026-01-01'};
describe('mobile profile locked persistence',()=>{
  beforeEach(()=>{vi.resetAllMocks();mocks.profile.mockResolvedValue(row);mocks.terms.mockResolvedValue([legacyTerm]);});
  it('loads old exclusions and stores only the edited section',async()=>{
    const snapshot=await getMobileProfile('u','t');
    expect(snapshot.draft.allergies).toEqual(['peanut']);
    expect(snapshot.draft.restrictions).toEqual(['gluten']);
    expect(mocks.scope).toHaveBeenCalledWith({userId:'u',tenantId:'t'});
    mocks.profile.mockResolvedValueOnce(row).mockResolvedValueOnce({...row,mobile_sections:{time:{timeMinutes:37}}});
    mocks.query.mockResolvedValueOnce({rows:[{mobile_sections:{time:{timeMinutes:37}}}]});
    const saved=await saveMobileProfileSection('u','t',{section:'time',value:{timeMinutes:37}},snapshot.revision);
    expect(saved.draft.timeMinutes).toBe(37);expect(saved.draft.allergies).toEqual(['peanut']);
    expect(mocks.query).toHaveBeenCalledTimes(1);
    expect(mocks.query).toHaveBeenCalledWith(expect.stringContaining('where user_culinary_profiles.tenant_id=excluded.tenant_id'),['u','t',JSON.stringify({time:{timeMinutes:37}})]);
    expect(mocks.lock.mock.invocationCallOrder[0]).toBeLessThan(mocks.profile.mock.invocationCallOrder[0]);
  });
  it('rejects stale saves before any mutation',async()=>{
    const snapshot=await getMobileProfile('u','t');
    mocks.profile.mockResolvedValue({...row,allergies:['Maní','Huevo']});
    await expect(saveMobileProfileSection('u','t',{section:'time',value:{timeMinutes:37}},snapshot.revision)).rejects.toBeInstanceOf(MobileProfileConflictError);
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it('only replaces legacy hard values on explicit safety save',async()=>{
    const snapshot=await getMobileProfile('u','t');
    const update=mobileSectionUpdate('safety',{...emptyDraft,allergies:['egg']});
    const mobile_sections={safety:update.value};
    mocks.profile.mockResolvedValueOnce(row).mockResolvedValueOnce({...row,allergies:[],mobile_sections});
    mocks.terms.mockResolvedValueOnce([legacyTerm]).mockResolvedValueOnce([]);
    mocks.query.mockResolvedValueOnce({rows:[{mobile_sections}]}).mockResolvedValue({rows:[]});
    const result=await saveMobileProfileSection('u','t',update,snapshot.revision);
    expect(result.draft.allergies).toEqual(['egg']);
    expect(mocks.query).toHaveBeenNthCalledWith(2,expect.stringContaining('set allergies=ARRAY[]::text[]'),['u','t']);
    expect(mocks.query).toHaveBeenNthCalledWith(3,expect.stringContaining("t.preference_type='avoid'"),['u','t']);
  });
  it('rejects malformed persisted state before any write',async()=>{
    mocks.profile.mockResolvedValue({...row,mobile_sections:{safety:{allergies:[]}}});
    await expect(getMobileProfile('u','t')).rejects.toBeInstanceOf(MobileProfileConflictError);
    expect(mocks.query).not.toHaveBeenCalled();
  });
});
