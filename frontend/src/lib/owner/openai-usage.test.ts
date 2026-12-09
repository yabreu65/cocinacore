import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getOpenAIUsageSummary } from './openai-usage';

const now=new Date('2026-12-08T12:00:00Z');
const start=Date.parse('2026-12-01T00:00:00Z')/1000;
const project='proj_fixture';
const day=86400;
const cost=(value:number,label='generation',project_id=project,currency='usd')=>({project_id,line_item:label,amount:{value,currency}});
const usage=(input_tokens:number,num_model_requests:number,output_tokens?:number,project_id=project)=>({project_id,model:'test-model',input_tokens,num_model_requests,...(output_tokens===undefined?{}:{output_tokens})});
const page=(results:unknown[],offset=0,has_more=false,next_page:string|null=null)=>Response.json({
  data:[{start_time:start+offset*day,end_time:start+(offset+1)*day,results}],has_more,next_page,
});
const mockFetch=vi.fn<typeof fetch>();
function lane(input:RequestInfo|URL) {return new URL(String(input)).pathname.split('/').at(-1);}

describe('official OpenAI project reporting',()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    vi.stubEnv('OPENAI_ADMIN_KEY','sk-admin-test-only');
    vi.stubEnv('OPENAI_API_KEY','sk-proj-generation-only');
    vi.stubEnv('OPENAI_USAGE_PROJECT_ID',project);
    vi.stubEnv('OPENAI_MONTHLY_BUDGET_USD','5.00');
    vi.stubGlobal('fetch',mockFetch);
    mockFetch.mockImplementation(async input=>lane(input)==='costs'?page([cost(1.25)]):lane(input)==='completions'?page([usage(100,3,40)]):page([usage(80,2)]));
  });
  afterEach(()=>{vi.unstubAllGlobals();vi.unstubAllEnvs();});
  it('aggregates official costs and usage, with server-selected project and separate reporting key',async()=>{
    const result=await getOpenAIUsageSummary(now);
    expect(result).toEqual({
      status:'ok',from:'2026-12-01T00:00:00.000Z',through:'2026-12-08T12:00:00.000Z',
      costs:{totalUsd:1.25,items:[{label:'generation',usd:1.25}]},
      generation:[{model:'test-model',inputTokens:100,outputTokens:40,requests:3}],
      embeddings:[{model:'test-model',inputTokens:80,outputTokens:0,requests:2}],
      budgetUsd:5,remainingBudgetUsd:3.75,
    });
    expect(mockFetch).toHaveBeenCalledTimes(3);
    for(const [input,init] of mockFetch.mock.calls){
      const url=new URL(String(input));
      expect(url.origin).toBe('https://api.openai.com');
      expect(url.searchParams.getAll('project_ids')).toEqual([project]);
      expect(url.searchParams.getAll('group_by')).toEqual(['project_id',lane(input)==='costs'?'line_item':'model']);
      expect(url.searchParams.get('start_time')).toBe(String(start));
      expect(url.searchParams.get('end_time')).toBe(String(now.getTime()/1000));
      expect(init).toMatchObject({method:'GET',headers:{Authorization:'Bearer sk-admin-test-only'},redirect:'error',cache:'no-store'});
    }
    expect(JSON.stringify(result)).not.toContain('sk-admin');
    expect(JSON.stringify(result)).not.toContain(project);
  });
  it.each(['OPENAI_ADMIN_KEY','OPENAI_USAGE_PROJECT_ID'])('does not query or fabricate zero when %s is absent',async env=>{
    vi.stubEnv(env,'');
    expect(await getOpenAIUsageSummary(now)).toMatchObject({status:'not_configured',costs:null,remainingBudgetUsd:null});
    expect(mockFetch).not.toHaveBeenCalled();
  });
  it('never uses the generation key for administrative reporting',async()=>{
    vi.stubEnv('OPENAI_ADMIN_KEY','sk-proj-generation-only');
    expect((await getOpenAIUsageSummary(now)).status).toBe('not_configured');
    expect(mockFetch).not.toHaveBeenCalled();
  });
  it('keeps budget unconfigured when the optional value is invalid',async()=>{
    vi.stubEnv('OPENAI_MONTHLY_BUDGET_USD','-5');
    expect(await getOpenAIUsageSummary(now)).toMatchObject({status:'ok',budgetUsd:null,remainingBudgetUsd:null});
  });
  it('distinguishes verified zero consumption from unavailable data',async()=>{
    mockFetch.mockImplementation(async()=>Response.json({data:[],has_more:false,next_page:null}));
    expect(await getOpenAIUsageSummary(now)).toMatchObject({status:'ok',costs:{totalUsd:0,items:[]},generation:[],embeddings:[],remainingBudgetUsd:5});
  });
  it('follows pagination without broadening the project scope',async()=>{
    mockFetch.mockImplementation(async input=>{
      if(lane(input)!=='costs')return page([usage(80,2,10)]);
      const url=new URL(String(input));
      return url.searchParams.has('page')?page([cost(0.75),cost(0.5,'embeddings')],1):page([cost(1.25)],0,true,'next');
    });
    const result=await getOpenAIUsageSummary(now);
    expect(result.costs).toEqual({totalUsd:2.5,items:[{label:'generation',usd:2},{label:'embeddings',usd:0.5}]});
    expect(result.remainingBudgetUsd).toBe(2.5);
    expect(mockFetch.mock.calls.filter(([input])=>lane(input)==='costs')).toHaveLength(2);
  });
  it.each([
    cost(20,'bad','proj_foreign'),
    cost(20,'bad',project,'eur'),
    {project_id:project,line_item:'bad',amount:{value:'invalid',currency:'usd'}},
  ])('rejects the entire affected cost report rather than presenting a misleading partial total',async bad=>{
    mockFetch.mockImplementation(async input=>lane(input)==='costs'?page([cost(1),bad]):page([usage(10,1,5)]));
    expect(await getOpenAIUsageSummary(now)).toMatchObject({status:'partial',costs:null,remainingBudgetUsd:null,generation:[{requests:1}]});
  });
  it('retains verified cost data when a usage endpoint is unavailable',async()=>{
    mockFetch.mockImplementation(async input=>lane(input)==='costs'?page([cost(7)]):new Response('private upstream detail',{status:403}));
    const result=await getOpenAIUsageSummary(now);
    expect(result).toMatchObject({status:'partial',costs:{totalUsd:7},remainingBudgetUsd:-2,generation:null,embeddings:null});
    expect(JSON.stringify(result)).not.toContain('private upstream detail');
  });
  it('discards incomplete, repeated or invalid paginated data',async()=>{
    mockFetch.mockImplementation(async input=>lane(input)==='costs'?page([cost(1)],0,true,'same'):page([usage(10,1,5)]));
    expect(await getOpenAIUsageSummary(now)).toMatchObject({status:'partial',costs:null,remainingBudgetUsd:null});
    expect(mockFetch.mock.calls.filter(([input])=>lane(input)==='costs')).toHaveLength(2);
  });
  it('returns unavailable, not free, when all official calls fail',async()=>{
    mockFetch.mockRejectedValue(new Error('sensitive upstream error'));
    expect(await getOpenAIUsageSummary(now)).toMatchObject({status:'unavailable',costs:null,generation:null,embeddings:null,remainingBudgetUsd:null});
  });
});
