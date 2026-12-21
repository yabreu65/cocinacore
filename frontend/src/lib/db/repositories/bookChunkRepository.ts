import { CatalogBookIdsSchema, LibraryScopeSchema, type LibraryScope, type SearchableBook } from '@/lib/recipes/library-scope';
import type { EmbeddingModel } from '@/lib/ai/embedding-provenance';
import { query, scopedTransaction, type DbOperationOptions } from '@/lib/db';
import { BookChunkRow } from '@/lib/db/types';

export interface SearchChunksInput {
  embedding: number[];
  embeddingModel?: EmbeddingModel;
  libraryScope?: LibraryScope;
  tenantId: string;
  userId: string;
  matchThreshold?: number;
  matchCount?: number;
  statementTimeoutMs: number;
  signal?: AbortSignal;
  deadlineAt?: number;
}

export interface MatchChunkResult {
  id: string;
  content: string;
  similarity: number;
  metadata: unknown;
  tenant_id: string | null;
  global_book_id: string | null;
  tenant_book_id: string | null;
  source_type: string;
}

export async function searchChunks(input: SearchChunksInput): Promise<MatchChunkResult[]> {
  const threshold = input.matchThreshold ?? 0.35;
  const count = input.matchCount ?? 5;

  if (!input.tenantId || !input.userId) throw new Error('Authenticated RAG scope required.');
  if (!Number.isSafeInteger(input.statementTimeoutMs) || input.statementTimeoutMs <= 0)
    throw new Error('Statement timeout must be a positive safe integer.');
  const modelFilter = input.embeddingModel ? "bc.metadata->>'embedding_model' = $5" : "coalesce(bc.metadata->>'embedding_model', 'gemini-embedding-001') = 'gemini-embedding-001'";
  const params: (string | number | string[])[] = [JSON.stringify(input.embedding), threshold, count, input.tenantId, ...(input.embeddingModel ? [input.embeddingModel] : [])];
  const scope = input.libraryScope === undefined ? undefined : LibraryScopeSchema.parse(input.libraryScope);
  let libraryFilter = '';
  if (scope?.kind === 'global' || (scope?.kind === 'book' && scope.library === 'global')) libraryFilter = " and bc.source_type = 'global_pdf'";
  if (scope?.kind === 'private' || (scope?.kind === 'book' && scope.library === 'private')) libraryFilter = " and bc.source_type = 'tenant_pdf'";
  if (scope?.kind === 'book') {
    params.push(scope.bookId);
    libraryFilter += ' and bc.' + (scope.library === 'global' ? 'global_book_id' : 'tenant_book_id') + ' = $' + params.length + '::uuid';
  }
  if (scope?.kind === 'catalog') {
    params.push(scope.bookIds);
    libraryFilter = " and bc.source_type = 'global_pdf' and bc.global_book_id = any($" + params.length + "::uuid[])"
      + " and exists (select 1 from public.global_pdf_library p where p.global_book_id = bc.global_book_id)";
  }
  const sql = `select bc.id, bc.content, 1 - (bc.embedding <=> $1::vector(1536)) as similarity,
       bc.metadata, bc.tenant_id, bc.global_book_id, bc.tenant_book_id, bc.source_type
     from public.book_chunks bc
     where (
       (bc.source_type = 'global_pdf' and bc.tenant_id is null and bc.global_book_id is not null
        and bc.tenant_book_id is null and exists (select 1 from public.global_books gb where gb.id = bc.global_book_id))
       or (bc.source_type = 'tenant_pdf' and bc.tenant_id = $4::uuid and bc.global_book_id is null
        and bc.tenant_book_id is not null and exists (select 1 from public.tenant_books tb where tb.id = bc.tenant_book_id and tb.tenant_id = $4::uuid))
     ) and ${modelFilter}${libraryFilter} and 1 - (bc.embedding <=> $1::vector(1536)) > $2
     order by bc.embedding <=> $1::vector(1536)
     limit $3`;
  const options = {
    signal: input.signal,
    deadlineAt: input.deadlineAt,
  } satisfies DbOperationOptions;
  const result = await scopedTransaction(
    { tenantId: input.tenantId, userId: input.userId },
    async (client) => {
      await client.query("select set_config('statement_timeout', $1, true)", [
        `${input.statementTimeoutMs}ms`,
      ]);
      await client.query("select set_config('lock_timeout', $1, true)", [
        `${input.statementTimeoutMs}ms`,
      ]);
      return client.query<MatchChunkResult>(sql, params);
    },
    options
  );

  return result.rows;
}

export interface CreateBookChunkInput {
  tenantId?: string | null;
  globalBookId?: string | null;
  tenantBookId?: string | null;
  sourceType: 'global_pdf' | 'tenant_pdf' | 'ai_generated';
  content: string;
  metadata?: unknown;
  embedding: number[];
}

export async function createBookChunk(input: CreateBookChunkInput): Promise<BookChunkRow> {
  const result = await query<BookChunkRow>(
    `insert into public.book_chunks
     (tenant_id, global_book_id, tenant_book_id, source_type, content, metadata, embedding)
     values ($1, $2, $3, $4, $5, $6, $7::vector(1536))
     returning *`,
    [
      input.tenantId ?? null,
      input.globalBookId ?? null,
      input.tenantBookId ?? null,
      input.sourceType,
      input.content,
      JSON.stringify(input.metadata ?? {}),
      JSON.stringify(input.embedding),
    ]
  );

  const chunk = result.rows[0] ?? null;
  if (!chunk) throw new Error('Failed to create book chunk');
  return chunk;
}

export async function createBookChunks(inputs: CreateBookChunkInput[]): Promise<BookChunkRow[]> {
  const chunks: BookChunkRow[] = [];
  for (const input of inputs) {
    chunks.push(await createBookChunk(input));
  }
  return chunks;
}

/** Minimal catalog of searchable books, using the same model and authorization predicates as retrieval. */
export async function listSearchableBooks(scope: {tenantId:string;userId:string}, embeddingModel?:EmbeddingModel):Promise<SearchableBook[]> {
  const params = [scope.tenantId, ...(embeddingModel ? [embeddingModel] : [])];
  const modelFilter = embeddingModel ? "bc.metadata->>'embedding_model' = $2" : "coalesce(bc.metadata->>'embedding_model','gemini-embedding-001') = 'gemini-embedding-001'";
  const result = await scopedTransaction(scope, client => client.query<SearchableBook>(
    `select gb.id,gb.title,'global'::text as library from public.global_books gb
      where exists (select 1 from public.book_chunks bc where bc.source_type='global_pdf' and bc.global_book_id=gb.id and bc.tenant_id is null and bc.tenant_book_id is null and ${modelFilter})
      union all
      select tb.id,tb.title,'private'::text as library from public.tenant_books tb
      where tb.tenant_id=$1::uuid and exists (select 1 from public.book_chunks bc where bc.source_type='tenant_pdf' and bc.tenant_book_id=tb.id and bc.tenant_id=$1::uuid and bc.global_book_id is null and ${modelFilter})
      order by library,title,id`, params
  ));
  return result.rows;
}

// Revalidate the exact global selection, under the same authenticated runtime role
// and embedding provenance as retrieval. No other book metadata is returned.
export async function listCatalogSelection(
  scope: {tenantId:string;userId:string},
  bookIds: readonly string[],
  embeddingModel?: EmbeddingModel,
  options: DbOperationOptions & {statementTimeoutMs?:number} = {}
): Promise<SearchableBook[]> {
  if (!scope.tenantId || !scope.userId) throw new Error('Authenticated RAG scope required.');
  const ids = CatalogBookIdsSchema.parse(bookIds);
  const params = [ids, ...(embeddingModel ? [embeddingModel] : [])];
  const modelFilter = embeddingModel ? "bc.metadata->>'embedding_model' = $2" : "coalesce(bc.metadata->>'embedding_model','gemini-embedding-001') = 'gemini-embedding-001'";
  const timeout = options.statementTimeoutMs ?? 10000;
  if (!Number.isSafeInteger(timeout) || timeout <= 0) throw new Error('Statement timeout must be a positive safe integer.');
  const result = await scopedTransaction(scope, async client => {
    await client.query("select set_config('statement_timeout', $1, true)", [timeout + 'ms']);
    await client.query("select set_config('lock_timeout', $1, true)", [timeout + 'ms']);
    return client.query<SearchableBook>(
      `select gb.id,gb.title,'global'::text as library from public.global_books gb
       where gb.id = any($1::uuid[])
       and exists (select 1 from public.global_pdf_library p where p.global_book_id=gb.id)
       and exists (select 1 from public.book_chunks bc where bc.source_type='global_pdf'
         and bc.global_book_id=gb.id and bc.tenant_id is null and bc.tenant_book_id is null and ${modelFilter})
       order by gb.title,gb.id`, params);
  }, {signal:options.signal,deadlineAt:options.deadlineAt});
  return result.rows;
}
