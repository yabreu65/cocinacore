import { beforeEach,describe,expect,it,vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks=vi.hoisted(()=>({user:vi.fn(),owner:vi.fn(),rate:vi.fn(),summary:vi.fn()}));
vi.mock('@/lib/auth/server',()=>({requireUser:mocks.user}));
vi.mock('@/lib/db/repositories/platformOwnerRepository',()=>({isPlatformOwner:mocks.owner}));
vi.mock('@/lib/db',()=>({scopedTransaction:async (_scope:unknown,fn:(client:unknown)=>unknown)=>fn({})}));
vi.mock('@/lib/ai/spend-console',()=>({getAiSpendConsole:async()=>({monthlyBudgetUsd:10})}));
vi.mock('@/lib/rate-limit',()=>({checkRateLimit:mocks.rate}));
vi.mock('@/lib/owner/openai-usage',()=>({getOpenAIUsageSummary:mocks.summary}));
import {GET} from './route';
const request=new NextRequest('http://localhost/api/owner/openai-usage?project_id=proj_foreign');
describe('platform-only OpenAI usage reporting',()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({id:'owner',tenant:{tenantId:'tenant'}});
    mocks.owner.mockResolvedValue(true);
    mocks.rate.mockResolvedValue({success:true,storage:'redis'});
    mocks.summary.mockResolvedValue({status:'not_configured',costs:null});
  });
  it('denies anonymous requests before any upstream action',async()=>{
    mocks.user.mockRejectedValue(new Error('not authenticated'));
    expect((await GET(request)).status).toBe(401);
    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.rate).not.toHaveBeenCalled();
  });
  it('denies family accounts even when they are household owners',async()=>{
    mocks.user.mockResolvedValue({id:'family',tenant:{role:'owner'}});
    mocks.owner.mockResolvedValue(false);
    expect((await GET(request)).status).toBe(403);
    expect(mocks.summary).not.toHaveBeenCalled();
    expect(mocks.rate).not.toHaveBeenCalled();
  });
  it('returns only server-selected report with private no-store headers',async()=>{
    const response=await GET(request);
    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(mocks.summary).toHaveBeenCalledWith();
    expect(await response.json()).toMatchObject({budgetUsd:10});
    expect(mocks.rate).toHaveBeenCalledWith('owner-openai-usage','platform',undefined,{requireSharedStore:true});
  });
  it.each([{success:false,storage:'redis',status:429},{success:false,storage:'unavailable',status:503}])('fails closed on rate restriction or unavailable shared storage',async limit=>{
    mocks.rate.mockResolvedValue(limit);
    expect((await GET(request)).status).toBe(limit.status);
    expect(mocks.summary).not.toHaveBeenCalled();
  });
});
