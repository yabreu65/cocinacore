import { describe, it, expect, vi, beforeEach } from 'vitest';
const mocks=vi.hoisted(()=>{
  const query=vi.fn<(sql: string, params: unknown[]) => Promise<{ rows: unknown[] }>>();
  const transaction=vi.fn<(scope: { tenantId: string; userId: string }, callback: (client: { query: typeof query }) => unknown) => unknown>();
  return { query, transaction };
});
vi.mock('@/lib/db',()=>({scopedTransaction:mocks.transaction}));
const { readPremiumReports }=await import('./premium-reports');
const scope={tenantId:'tenant',userId:'owner'};
const empty={allowed:true,total:0,open:0,reviewing:0,resolved:0,dismissed:0,matching:0,page:1,reports:[]};
describe('premium report reading',()=>{
  beforeEach(()=>{vi.resetAllMocks();mocks.transaction.mockImplementation((_scope,callback)=>callback({query:mocks.query}));mocks.query.mockResolvedValue({rows:[empty]});});
  it('requires an owner identity inside the scoped read and uses bounded parameters',async()=>{
    await expect(readPremiumReports(scope,'reviewing',4)).resolves.toMatchObject({total:0,pages:1});
    expect(mocks.transaction).toHaveBeenCalledWith(scope,expect.any(Function));
    const [sql,params]=mocks.query.mock.calls[0];
    expect(params).toEqual(['owner','reviewing',4,20]);
    expect(sql).toContain('requires_manual_review=false');
    expect(sql).toContain('runtime_identity_probe');
    expect(sql).not.toContain('reporter_user_id');
    expect(sql).not.toContain('recipe_ai_history');
  });
  it('does not return zero for an unauthorized, missing or inconsistent result',async()=>{
    for(const rows of [[{...empty,allowed:false}],[],[{...empty,total:1}]]) {
      mocks.query.mockResolvedValueOnce({rows});
      await expect(readPremiumReports(scope,'',1)).rejects.toThrow('Premium reports unavailable');
    }
  });
  it('rejects invalid runtime filters and page before accessing the database',async()=>{
    await expect(readPremiumReports(scope,'unknown' as never,1)).rejects.toThrow();
    await expect(readPremiumReports(scope,'',0)).rejects.toThrow();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
});
