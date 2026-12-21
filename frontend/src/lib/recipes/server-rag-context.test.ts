import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  MatchChunkResult,
  SearchChunksInput,
} from '@/lib/db/repositories/bookChunkRepository';

const generateEmbeddingMock = vi.fn();
const catalogSelectionMock = vi.fn();
const searchChunksMock = vi.fn<(input: SearchChunksInput) => Promise<MatchChunkResult[]>>();

vi.mock('@/services/gemini', () => ({
  GeminiEmbeddingService: class {
    generateEmbedding = generateEmbeddingMock;
    generateEmbeddings = vi.fn();
  },
}));

vi.mock('@/lib/db/repositories/bookChunkRepository', () => ({
  searchChunks: searchChunksMock,
  listCatalogSelection: catalogSelectionMock,
}));

const { retrieveServerRagContext } = await import('./server-rag-context');

function matchRow(overrides: Record<string, unknown>) {
  return {
    id: 'chunk-1',
    content: 'Chunk content',
    similarity: 0.8,
    metadata: {},
    tenant_id: null,
    global_book_id: null,
    tenant_book_id: null,
    source_type: 'unknown',
    ...overrides,
  };
}

describe('retrieveServerRagContext', () => {
  beforeEach(() => {
    generateEmbeddingMock.mockReset();
    searchChunksMock.mockReset();
    generateEmbeddingMock.mockResolvedValue([0.1, 0.2, 0.3]);
  });

  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
  it('uses only OpenAI vectors and explicit model filter when selected', async () => {
    vi.stubEnv('EMBEDDING_PROVIDER', 'openai');
    vi.stubEnv('OPENAI_API_KEY', 'test-key');
    const embedding = Array<number>(1536).fill(0.1);
    const fetchMock = vi.fn().mockResolvedValue(Response.json({model:'text-embedding-3-small',data:[{index:0,embedding}]}));
    vi.stubGlobal('fetch',fetchMock);
    searchChunksMock.mockResolvedValue([]);
    await retrieveServerRagContext({apiKey:'unused',tenantId:'tenant-1',userId:'user-1',ingredients:['tomate'],restrictions:{allergies:[],dietaryRules:[]}});
    expect(generateEmbeddingMock).not.toHaveBeenCalled();
    expect(searchChunksMock).toHaveBeenCalledWith(expect.objectContaining({embedding,embeddingModel:'text-embedding-3-small',tenantId:'tenant-1',userId:'user-1'}));
  });
  it('uses the authenticated tenant for the shared retrieval and returns only authorized cookbook sources', async () => {
    searchChunksMock.mockResolvedValue([
      matchRow({
        id: 'global-chunk',
        content: 'G'.repeat(4_100),
        source_type: 'global_pdf',
        global_book_id: 'global-book-1',
        metadata: { book_title: 'Global Cookbook', page_number: 12 },
      }),
      matchRow({
        id: 'tenant-chunk',
        content: 'T'.repeat(9_000),
        source_type: 'tenant_pdf',
        tenant_id: 'tenant-1',
        tenant_book_id: 'tenant-book-1',
        metadata: { book_title: 'Private Cookbook', page_number: 4 },
      }),
      matchRow({
        id: 'other-tenant-chunk',
        content: 'Must not appear',
        source_type: 'tenant_pdf',
        tenant_id: 'tenant-2',
        tenant_book_id: 'tenant-book-2',
      }),
      matchRow({
        id: 'ai-chunk',
        content: 'Must not appear',
        source_type: 'ai_generated',
        tenant_id: 'tenant-1',
        tenant_book_id: 'tenant-book-1',
      }),
    ]);

    const result = await retrieveServerRagContext({
      apiKey: 'test-api-key',
      tenantId: 'tenant-1',
      userId: 'user-1',
      ingredients: ['tomate'],
      recipeName: 'Sopa de tomate',
      mealType: 'Cena',
      day: 'Lunes',
      restrictions: { allergies: ['maní'], dietaryRules: ['sin gluten'] },
    });

    expect(generateEmbeddingMock).toHaveBeenCalledTimes(1);
    expect(generateEmbeddingMock.mock.calls[0]?.[0]).toEqual(
      expect.stringContaining('Requested recipe: Sopa de tomate.')
    );
    expect(searchChunksMock).toHaveBeenCalledWith({
      embedding: [0.1, 0.2, 0.3],
      tenantId: 'tenant-1',
      userId: 'user-1',
      matchThreshold: 0.35,
      matchCount: 6,
      statementTimeoutMs: 10_000,
    });
    expect(result.ragContextUsed).toBe(true);
    expect(result.context).toContain('Libro: Global Cookbook · Página: 12');
    expect(result.context).toContain('Libro: Private Cookbook · Página: 4');
    expect(result.context).toContain('G'.repeat(4_000));
    expect(result.context).toContain('T'.repeat(4_000));
    expect(result.context).not.toContain('Must not appear');
    expect(result.citations).toEqual([
      {
        sourceType: 'global_pdf',
        globalBookId: 'global-book-1',
        title: 'Global Cookbook',
        pageNumber: 12,
        chunkId: 'global-chunk',
      },
      {
        sourceType: 'tenant_pdf',
        tenantBookId: 'tenant-book-1',
        tenantId: 'tenant-1',
        title: 'Private Cookbook',
        pageNumber: 4,
        chunkId: 'tenant-chunk',
      },
    ]);
  });

  it('rejects missing identity before embedding or database work', async () => {
    await expect(
      retrieveServerRagContext({
        apiKey: 'test-api-key',
        tenantId: 'tenant-1',
        userId: '',
        ingredients: ['tomato'],
        restrictions: { allergies: [], dietaryRules: [] },
      })
    ).rejects.toThrow('Authenticated RAG scope required');
    expect(generateEmbeddingMock).not.toHaveBeenCalled();
    expect(searchChunksMock).not.toHaveBeenCalled();
  });

  it('rejects ambiguous source relationships even if a database adapter returns them', async () => {
    searchChunksMock.mockResolvedValue([
      matchRow({ source_type: 'global_pdf', global_book_id: 'global', tenant_book_id: 'private' }),
      matchRow({
        source_type: 'tenant_pdf',
        tenant_id: 'tenant-1',
        tenant_book_id: 'private',
        global_book_id: 'global',
      }),
      matchRow({ source_type: 'ai_generated', tenant_id: null }),
    ]);
    const result = await retrieveServerRagContext({
      apiKey: 'test-api-key',
      tenantId: 'tenant-1',
      userId: 'user-1',
      ingredients: ['tomato'],
      restrictions: { allergies: [], dietaryRules: [] },
    });
    expect(result.ragContextUsed).toBe(false);
    expect(result.citations).toEqual([]);
  });

  it('forwards the shared deadline signal and bounds the database statement timeout', async () => {
    const signalController = new AbortController();
    const deadlineAt = Date.now() + 12_000;
    searchChunksMock.mockResolvedValue([]);

    await retrieveServerRagContext({
      apiKey: 'test-api-key',
      tenantId: 'tenant-1',
      userId: 'user-1',
      ingredients: ['tomate'],
      restrictions: { allergies: [], dietaryRules: [] },
      signal: signalController.signal,
      deadlineAt,
    });

    expect(generateEmbeddingMock).toHaveBeenCalledWith(expect.any(String), signalController.signal);
    expect(searchChunksMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tenantId: 'tenant-1',
        statementTimeoutMs: expect.any(Number) as unknown as number,
      })
    );
    const firstSearchInput = searchChunksMock.mock.calls[0]?.[0];
    expect(firstSearchInput?.signal).toBe(signalController.signal);
    expect(firstSearchInput?.deadlineAt).toBe(deadlineAt);
    expect(firstSearchInput?.statementTimeoutMs).toBeLessThanOrEqual(10_000);
  });

  it('stops before retrieval when the request deadline has expired', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      retrieveServerRagContext({
        apiKey: 'test-api-key',
        tenantId: 'tenant-1',
        userId: 'user-1',
        ingredients: ['tomate'],
        restrictions: { allergies: [], dietaryRules: [] },
        signal: controller.signal,
        deadlineAt: Date.now() + 10_000,
      })
    ).rejects.toThrow('time budget exceeded');
    expect(generateEmbeddingMock).not.toHaveBeenCalled();
    expect(searchChunksMock).not.toHaveBeenCalled();
  });

  it('bounds formatted context including headers while retaining citations for included chunks', async () => {
    searchChunksMock.mockResolvedValue(
      ['A', 'B', 'C'].map((content, index) =>
        matchRow({
          id: `global-chunk-${index + 1}`,
          content: content.repeat(4_000),
          source_type: 'global_pdf',
          global_book_id: `global-book-${index + 1}`,
          metadata: { book_title: `Cookbook ${index + 1}`, page_number: index + 1 },
        })
      )
    );

    const result = await retrieveServerRagContext({
      apiKey: 'test-api-key',
      tenantId: 'tenant-1',
      userId: 'user-1',
      ingredients: ['tomate'],
      restrictions: { allergies: [], dietaryRules: [] },
    });

    expect(result.context.length).toBeLessThanOrEqual(12_000);
    expect(result.context).toContain('Libro: Cookbook 1 · Página: 1');
    expect(result.context).toContain('Libro: Cookbook 3 · Página: 3');
    expect(result.citations).toEqual([
      {
        sourceType: 'global_pdf',
        globalBookId: 'global-book-1',
        title: 'Cookbook 1',
        pageNumber: 1,
        chunkId: 'global-chunk-1',
      },
      {
        sourceType: 'global_pdf',
        globalBookId: 'global-book-2',
        title: 'Cookbook 2',
        pageNumber: 2,
        chunkId: 'global-chunk-2',
      },
      {
        sourceType: 'global_pdf',
        globalBookId: 'global-book-3',
        title: 'Cookbook 3',
        pageNumber: 3,
        chunkId: 'global-chunk-3',
      },
    ]);
  });
});

it('excludes out-of-selection chunks even if the repository adapter returned them',async()=>{
  generateEmbeddingMock.mockResolvedValue([0.1,0.2,0.3]);
  const bookId='00000000-0000-4000-8000-000000000001';
  searchChunksMock.mockResolvedValue([
    matchRow({id:'g',source_type:'global_pdf',global_book_id:bookId,content:'GLOBAL'}) as MatchChunkResult,
    matchRow({id:'p',source_type:'tenant_pdf',tenant_id:'tenant-1',tenant_book_id:bookId,content:'OWN PRIVATE'}) as MatchChunkResult,
    matchRow({id:'other',source_type:'tenant_pdf',tenant_id:'tenant-2',tenant_book_id:bookId,content:'FOREIGN'}) as MatchChunkResult,
    matchRow({id:'otherbook',source_type:'tenant_pdf',tenant_id:'tenant-1',tenant_book_id:'different',content:'OTHER BOOK'}) as MatchChunkResult,
  ]);
  const result=await retrieveServerRagContext({apiKey:'test',tenantId:'tenant-1',userId:'user-1',ingredients:['tomate'],restrictions:{allergies:[],dietaryRules:[]},libraryScope:{kind:'book',library:'private',bookId}});
  expect(result.context).toContain('OWN PRIVATE');
  expect(result.context).not.toContain('GLOBAL');
  expect(result.context).not.toContain('FOREIGN');
  expect(result.context).not.toContain('OTHER BOOK');
  expect(result.citations).toHaveLength(1);
  expect(searchChunksMock).toHaveBeenLastCalledWith(expect.objectContaining({libraryScope:{kind:'book',library:'private',bookId}}));
});

describe('explicit global selection RAG',()=>{
  const ids=['00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000002'];
  const input={apiKey:'test',tenantId:'tenant-1',userId:'user-1',ingredients:['tomate'],restrictions:{allergies:[],dietaryRules:[]},libraryScope:{kind:'catalog' as const,bookIds:ids}};
  beforeEach(()=>{
    vi.stubEnv('EMBEDDING_PROVIDER',undefined);
    catalogSelectionMock.mockReset();
    searchChunksMock.mockReset();
    generateEmbeddingMock.mockReset();
    generateEmbeddingMock.mockResolvedValue([0.1,0.2,0.3]);
  });
  afterEach(()=>vi.unstubAllEnvs());
  it('rejects a partially available selection before embedding and vector search',async()=>{
    catalogSelectionMock.mockResolvedValue([{id:ids[0],title:'A',library:'global'}]);
    expect(await retrieveServerRagContext(input)).toEqual({context:'',citations:[],ragContextUsed:false});
    expect(generateEmbeddingMock).not.toHaveBeenCalled();
    expect(searchChunksMock).not.toHaveBeenCalled();
  });
  it('restricts context and citations to the exact two global books even if adapter returns extra rows',async()=>{
    catalogSelectionMock.mockResolvedValue(ids.map(id=>({id,title:id,library:'global'})));
    searchChunksMock.mockResolvedValue([
      matchRow({id:'a',source_type:'global_pdf',global_book_id:ids[0],metadata:{book_title:'STALE TITLE',page_number:2.5},content:'ALLOWED A'}),
      matchRow({id:'b',source_type:'global_pdf',global_book_id:ids[1],content:'ALLOWED B'}),
      matchRow({id:'c',source_type:'global_pdf',global_book_id:'other',content:'FORBIDDEN GLOBAL'}),
      matchRow({id:'d',source_type:'tenant_pdf',tenant_id:'tenant-1',tenant_book_id:ids[0],content:'FORBIDDEN PRIVATE'}),
    ] as MatchChunkResult[]);
    const result=await retrieveServerRagContext(input);
    expect(result.context).toContain('ALLOWED A');
    expect(result.context).toContain('ALLOWED B');
    expect(result.context).not.toContain('FORBIDDEN');
    expect(result.context).not.toContain('STALE TITLE');
    expect(result.citations[0]).toMatchObject({title:ids[0]});
    expect(result.citations[0]?.pageNumber).toBeUndefined();
    expect(result.citations.map(c=>c.sourceType==='global_pdf'?c.globalBookId:null)).toEqual(ids);
    expect(searchChunksMock).toHaveBeenCalledWith(expect.objectContaining({libraryScope:input.libraryScope}));
  });
});
