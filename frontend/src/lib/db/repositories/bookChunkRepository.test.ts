import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ query: vi.fn(), scoped: vi.fn(), clientQuery: vi.fn() }));
vi.mock('@/lib/db', () => ({ query: mocks.query, scopedTransaction: mocks.scoped }));
const { searchChunks, listSearchableBooks } = await import('./bookChunkRepository');

describe('scoped semantic search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.clientQuery.mockResolvedValue({ rows: [] });
    mocks.scoped.mockImplementation(
      async (
        _scope: unknown,
        callback: (client: { query: typeof mocks.clientQuery }) => Promise<unknown>
      ) => callback({ query: mocks.clientQuery })
    );
  });
  it('uses one client for scope, both timeouts and vector query with safe source filters before limit', async () => {
    const options = {
      embedding: [0.1, 0.2],
      tenantId: 'tenant-1',
      userId: 'user-1',
      matchThreshold: 0.35,
      matchCount: 6,
      statementTimeoutMs: 1000,
      signal: new AbortController().signal,
      deadlineAt: Date.now() + 2000,
    };
    await searchChunks(options);
    expect(mocks.scoped).toHaveBeenCalledWith(
      { tenantId: 'tenant-1', userId: 'user-1' },
      expect.any(Function),
      { signal: options.signal, deadlineAt: options.deadlineAt }
    );
    expect(mocks.clientQuery.mock.calls.slice(0, 2)).toEqual([
      ["select set_config('statement_timeout', $1, true)", ['1000ms']],
      ["select set_config('lock_timeout', $1, true)", ['1000ms']],
    ]);
    const [sql, params] = mocks.clientQuery.mock.calls[2] as [string, unknown[]];
    expect(sql).toContain("bc.source_type = 'global_pdf'");
    expect(sql).toContain("bc.source_type = 'tenant_pdf'");
    expect(sql).toContain('tb.tenant_id = $4::uuid');
    expect(sql).not.toContain('ai_generated');
    expect(sql).toContain("coalesce(bc.metadata->>'embedding_model', 'gemini-embedding-001') = 'gemini-embedding-001'");
    expect(sql).toContain('order by bc.embedding <=> $1::vector(1536)');
    expect(sql).toContain('limit $3');
    expect(params).toEqual(['[0.1,0.2]', 0.35, 6, 'tenant-1']);
    expect(mocks.query).not.toHaveBeenCalled();
  });
  it('filters explicitly by model before the similarity order and limit', async () => {
    await searchChunks({ embedding: [0.1, 0.2], embeddingModel: 'text-embedding-3-small', tenantId: 'tenant-1', userId: 'user-1', statementTimeoutMs: 1000 });
    const [sql, params] = mocks.clientQuery.mock.calls[2] as [string, unknown[]];
    expect(sql).toContain("bc.metadata->>'embedding_model' = $5");
    expect(sql).not.toContain('coalesce');
    expect(sql.indexOf("bc.metadata->>'embedding_model' = $5")).toBeLessThan(sql.indexOf('order by'));
    expect(params).toEqual(['[0.1,0.2]', 0.35, 5, 'tenant-1', 'text-embedding-3-small']);
  });
  it.each(['global','private'] as const)('restricts %s source before vector ranking',async(kind)=>{
    await searchChunks({embedding:[0.1],tenantId:'tenant-1',userId:'user-1',statementTimeoutMs:1000,libraryScope:{kind}});
    const [sql,params]=mocks.clientQuery.mock.calls[2] as [string,unknown[]];
    expect(sql.indexOf("and bc.source_type = '"+(kind==='global'?'global_pdf':'tenant_pdf')+"'")).toBeLessThan(sql.indexOf('order by'));
    expect(params).toEqual(['[0.1]',0.35,5,'tenant-1']);
  });
  it.each([undefined,'text-embedding-3-small'] as const)('binds the requested book separately from model and tenant (%s)',async(embeddingModel)=>{
    const bookId='00000000-0000-4000-8000-000000000001';
    await searchChunks({embedding:[0.1],embeddingModel,tenantId:'tenant-1',userId:'user-1',statementTimeoutMs:1000,libraryScope:{kind:'book',library:'private',bookId}});
    const [sql,params]=mocks.clientQuery.mock.calls[2] as [string,unknown[]];
    expect(sql).toContain('and bc.tenant_book_id = $'+(embeddingModel?6:5)+'::uuid');
    expect(sql).toContain('bc.tenant_id = $4::uuid');
    expect(params.at(-1)).toBe(bookId);
  });
  it('lists only searchable book identifiers and titles under runtime scope',async()=>{
    await listSearchableBooks({tenantId:'tenant-1',userId:'user-1'},'text-embedding-3-small');
    const [sql,params]=mocks.clientQuery.mock.calls[0] as [string,unknown[]];
    expect(sql).toContain('tb.tenant_id=$1::uuid');
    expect(sql).toContain("bc.metadata->>'embedding_model' = $2");
    expect(sql).not.toContain('storage_path');
    expect(params).toEqual(['tenant-1','text-embedding-3-small']);
  });
  it('rejects missing context and invalid timeouts before opening a connection', async () => {
    await expect(
      searchChunks({ embedding: [], tenantId: '', userId: 'user-1', statementTimeoutMs: 1000 })
    ).rejects.toThrow('scope required');
    await expect(
      searchChunks({ embedding: [], tenantId: 'tenant-1', userId: '', statementTimeoutMs: 1000 })
    ).rejects.toThrow('scope required');
    await expect(
      searchChunks({ embedding: [], tenantId: 'tenant-1', userId: 'user-1', statementTimeoutMs: 0 })
    ).rejects.toThrow('Statement timeout');
    expect(mocks.scoped).not.toHaveBeenCalled();
  });
});
