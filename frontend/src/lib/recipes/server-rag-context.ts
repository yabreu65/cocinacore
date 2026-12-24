import { exactCatalogSelection, LibraryScopeSchema, matchesLibraryScope, type LibraryScope } from '@/lib/recipes/library-scope';
import { getSelectedEmbeddingModel } from '@/lib/ai/embedding-config';
import { OpenAIEmbeddingService } from '@/services/openai-embeddings';
import { listCatalogSelection, searchChunks, type MatchChunkResult } from '@/lib/db/repositories/bookChunkRepository';
import { GeminiEmbeddingService } from '@/services/gemini';
import {
  RAG_MAX_CONTEXT_CONTENT_CHARS,
  retrieveRecipeContext,
  toCitation,
} from '@/services/ragEngine';
import type {
  Citation,
  EmbeddingService,
  RecipeBookChunk,
  RecipeSearchInput,
  RestrictionProfile,
} from '@/services/types';
import { assertCookingTeacherBudget } from '@/lib/cooking-teacher-budget';

const RAG_SQL_STATEMENT_TIMEOUT_MS = 10_000;

export interface ServerRagContextInput {
  apiKey: string;
  tenantId: string;
  userId: string;
  ingredients: string[];
  libraryScope?: LibraryScope;
  recipeName?: string;
  mealType?: string;
  day?: string;
  restrictions: RestrictionProfile;
  signal?: AbortSignal;
  deadlineAt?: number;
  /**
   * PC04.1 spend scope for paid OpenAI embeddings. Only threaded into the
   * OpenAI embedder; the Gemini provider path is unaffected.
   */
  embeddingSpend?: { tenantId: string; userId: string };
}

export interface ServerRagContext {
  context: string;
  citations: Citation[];
  ragContextUsed: boolean;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function readMetadata(row: MatchChunkResult): { bookTitle?: string; pageNumber?: number } {
  if (!row.metadata || typeof row.metadata !== 'object' || Array.isArray(row.metadata)) {
    return {};
  }

  const metadata = row.metadata as Record<string, unknown>;
  return {
    bookTitle: isNonEmptyString(metadata.book_title) ? metadata.book_title : undefined,
    pageNumber:
      typeof metadata.page_number === 'number' &&
      Number.isSafeInteger(metadata.page_number) &&
      metadata.page_number >= 1
        ? metadata.page_number
        : undefined,
  };
}

function adaptMatchChunk(row: MatchChunkResult, tenantId: string, catalogTitles?: ReadonlyMap<string, string>): RecipeBookChunk | null {
  if (!isNonEmptyString(row.id) || !isNonEmptyString(row.content)) {
    return null;
  }

  const { bookTitle, pageNumber } = readMetadata(row);

  if (
    row.source_type === 'global_pdf' &&
    row.tenant_id === null &&
    isNonEmptyString(row.global_book_id) &&
    row.tenant_book_id === null
  ) {
    const title = catalogTitles ? catalogTitles.get(row.global_book_id) : bookTitle;
    return {
      id: row.id,
      book_id: row.global_book_id,
      content: row.content,
      sourceType: 'global_pdf',
      metadata: {
        source_type: 'global_pdf',
        global_book_id: row.global_book_id,
        tenant_id: null,
        ...(isNonEmptyString(title) ? { book_title: title } : {}),
        ...(pageNumber ? { page_number: pageNumber } : {}),
      },
      similarity: row.similarity,
    };
  }

  if (
    row.source_type === 'tenant_pdf' &&
    row.tenant_id === tenantId &&
    isNonEmptyString(row.tenant_book_id) &&
    row.global_book_id === null
  ) {
    return {
      id: row.id,
      book_id: row.tenant_book_id,
      content: row.content,
      sourceType: 'tenant_pdf',
      metadata: {
        source_type: 'tenant_pdf',
        tenant_id: tenantId,
        tenant_book_id: row.tenant_book_id,
        ...(bookTitle ? { book_title: bookTitle } : {}),
        ...(pageNumber ? { page_number: pageNumber } : {}),
      },
      similarity: row.similarity,
    };
  }

  return null;
}

function formatCookbookContext(chunks: RecipeBookChunk[]): {
  context: string;
  includedChunks: RecipeBookChunk[];
} {
  let remainingChars = RAG_MAX_CONTEXT_CONTENT_CHARS;
  let context = '';
  const includedChunks: RecipeBookChunk[] = [];

  for (const [index, chunk] of chunks.entries()) {
    const title = chunk.metadata.book_title;
    const pageNumber = chunk.metadata.page_number;
    const source = [title ? `Libro: ${title}` : '', pageNumber ? `Página: ${pageNumber}` : '']
      .filter(Boolean)
      .join(' · ');
    const prefix = `${context ? '\n\n' : ''}--- CONTEXTO DE RECETARIO CONFIABLE ${index + 1}${source ? ` (${source})` : ''} ---\n`;

    if (prefix.length >= remainingChars) {
      continue;
    }

    const content = chunk.content.slice(0, remainingChars - prefix.length);
    if (!content) {
      break;
    }

    context += `${prefix}${content}`;
    remainingChars -= prefix.length + content.length;
    includedChunks.push(chunk);
  }

  return { context, includedChunks };
}

export async function retrieveServerRagContext(
  input: ServerRagContextInput
): Promise<ServerRagContext> {
  if (!isNonEmptyString(input.tenantId) || !isNonEmptyString(input.userId))
    throw new Error('Authenticated RAG scope required.');
  assertCookingTeacherBudget(input.deadlineAt, input.signal);
  const searchInput: RecipeSearchInput = {
    ingredients: input.ingredients,
    recipeName: input.recipeName,
    mealType: input.mealType,
    day: input.day,
    restrictionProfile: input.restrictions,
  };
  const explicitSelection = process.env.EMBEDDING_PROVIDER !== undefined;
  const embeddingModel = explicitSelection ? getSelectedEmbeddingModel() : null;
  if (explicitSelection && !embeddingModel) throw new Error('Embedding provider unavailable');
  // Validate explicit catalog IDs before any paid embedding call. Invalid/stale
  // selections cannot degrade into broader document or free generation.
  const libraryScope = input.libraryScope === undefined ? undefined : LibraryScopeSchema.parse(input.libraryScope);
  let catalogTitles: ReadonlyMap<string,string> | undefined;
  if (libraryScope?.kind === 'catalog') {
    const available = await listCatalogSelection(
      {tenantId:input.tenantId,userId:input.userId}, libraryScope.bookIds, embeddingModel ?? undefined,
      {statementTimeoutMs:Math.min(RAG_SQL_STATEMENT_TIMEOUT_MS,assertCookingTeacherBudget(input.deadlineAt,input.signal)),signal:input.signal,deadlineAt:input.deadlineAt}
    );
    if (!exactCatalogSelection(libraryScope.bookIds,available))
      return {context:'',citations:[],ragContextUsed:false};
    catalogTitles = new Map(available.map(book=>[book.id,book.title]));
    assertCookingTeacherBudget(input.deadlineAt,input.signal);
  }
  const openAIEmbedder = embeddingModel === 'text-embedding-3-small'
    ? new OpenAIEmbeddingService() : null;
  const embedder: EmbeddingService = openAIEmbedder ?? new GeminiEmbeddingService(input.apiKey);
  const cancellableEmbedder: EmbeddingService = {
    generateEmbedding: (text) =>
      input.signal === undefined
        ? embedder.generateEmbedding(text)
        : embedder.generateEmbedding(text, input.signal),
    generateEmbeddings: (texts, signal) =>
      openAIEmbedder && input.embeddingSpend
        ? openAIEmbedder.generateEmbeddings(texts, signal, input.embeddingSpend)
        : embedder.generateEmbeddings(texts, signal),
  };
  const retrievedContext = await retrieveRecipeContext(
    searchInput,
    {
      embedder: cancellableEmbedder,
      dbAdapter: {
        async searchChunks(embedding, options) {
          const statementTimeoutMs = Math.min(
            RAG_SQL_STATEMENT_TIMEOUT_MS,
            assertCookingTeacherBudget(input.deadlineAt, input.signal)
          );
          const rows = await searchChunks({
            embedding,
            ...(libraryScope ? {libraryScope} : {}),
            ...(embeddingModel ? { embeddingModel } : {}),
            tenantId: input.tenantId,
            userId: input.userId,
            matchThreshold: options?.matchThreshold,
            matchCount: options?.matchCount,
            statementTimeoutMs,
            signal: input.signal,
            deadlineAt: input.deadlineAt,
          });
          return rows
            .map((row) => adaptMatchChunk(row, input.tenantId, catalogTitles))
            .filter((chunk): chunk is RecipeBookChunk => chunk !== null)
            .filter(chunk => matchesLibraryScope(libraryScope,{sourceType:chunk.sourceType ?? "",bookId:chunk.book_id}));
        },
      },
    },
    { signal: input.signal }
  );

  assertCookingTeacherBudget(input.deadlineAt, input.signal);

  const formattedContext = formatCookbookContext(retrievedContext.chunks);

  return {
    context: formattedContext.context,
    citations: formattedContext.includedChunks.map(toCitation),
    ragContextUsed: formattedContext.includedChunks.length > 0,
  };
}
