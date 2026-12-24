import { getSelectedEmbeddingModel } from '@/lib/ai/embedding-config';
import type { EmbeddingModel } from '@/lib/ai/embedding-provenance';
import { scopedTransaction } from '@/lib/db';

export type IndexingModel = { model: EmbeddingModel | null; legacy: boolean };

export function resolveIndexingModel(): IndexingModel {
  return process.env.EMBEDDING_PROVIDER === undefined
    ? { model: 'gemini-embedding-001', legacy: true }
    : { model: getSelectedEmbeddingModel(), legacy: false };
}

export type GlobalIndexingRow = {
  id: string;
  title: string;
  pdf_count: number;
  page_total: number | null;
  fragment_count: number;
  compatible_count: number;
  models: string[];
  matched_pages: number;
};

// Exact global scope and model compatibility of listCatalogSelection.
// Coverage only includes attributable, in-range pages of unambiguous documents.
// No content, storage paths, private book/tenant identifiers or vectors are returned.
export async function readGlobalIndexing(
  scope: { tenantId: string; userId: string },
  selection: IndexingModel
): Promise<GlobalIndexingRow[]> {
  const result = await scopedTransaction(scope, (client) => client.query<GlobalIndexingRow>(
    `with pdf_counts as (
       select global_book_id, count(*)::int as pdf_count,
         case when count(*) filter (where page_count is null or page_count <= 0) = 0
           then sum(page_count)::int end as page_total
       from public.global_pdf_library group by global_book_id
     ), unique_pdfs as (
       select global_book_id, storage_path, min(page_count) as page_count
       from public.global_pdf_library group by global_book_id, storage_path having count(*) = 1
     ), global_chunks as (
       select global_book_id, metadata->>'storage_path' as storage_path,
         case when metadata->>'page_number' ~ '^[1-9][0-9]{0,8}$'
           then (metadata->>'page_number')::int end as page_number,
         metadata->>'embedding_model' as model,
         ($1::text is not null and
           (case when $2::boolean then coalesce(metadata->>'embedding_model', 'gemini-embedding-001')
             else metadata->>'embedding_model' end) = $1) as compatible
       from public.book_chunks
       where source_type = 'global_pdf' and global_book_id is not null
         and tenant_id is null and tenant_book_id is null
     ), chunk_stats as (
       select global_book_id, count(*)::int as fragment_count,
         count(*) filter (where compatible)::int as compatible_count,
         array_agg(distinct case
           when model is null then 'Sin registrar'
           when model in ('gemini-embedding-001', 'text-embedding-3-small') then model
           else 'Otro modelo' end) as models
       from global_chunks group by global_book_id
     ), coverage as (
       select c.global_book_id, count(distinct (p.storage_path, c.page_number))::int as matched_pages
       from global_chunks c
       join unique_pdfs p on p.global_book_id = c.global_book_id and p.storage_path = c.storage_path
       where c.compatible and c.page_number between 1 and p.page_count
       group by c.global_book_id
     )
     select b.id, b.title, coalesce(p.pdf_count, 0) as pdf_count, p.page_total,
       coalesce(s.fragment_count, 0) as fragment_count,
       coalesce(s.compatible_count, 0) as compatible_count,
       coalesce(s.models, array[]::text[]) as models,
       coalesce(c.matched_pages, 0) as matched_pages
     from public.global_books b
     left join pdf_counts p on p.global_book_id = b.id
     left join chunk_stats s on s.global_book_id = b.id
     left join coverage c on c.global_book_id = b.id
     order by b.title, b.id`,
    [selection.model, selection.legacy]
  ));
  return result.rows;
}

export function indexingStatus(row: GlobalIndexingRow, selection: IndexingModel) {
  if (row.pdf_count === 0) return 'Sin documento';
  if (row.fragment_count === 0) return 'Sin indexar';
  if (!selection.model) return 'Modelo no configurado';
  if (row.compatible_count === 0) return 'Modelo incompatible';
  return 'Disponible';
}

export function indexingSummary(rows: GlobalIndexingRow[], selection: IndexingModel) {
  const available = rows.filter((row) => indexingStatus(row, selection) === 'Disponible').length;
  return {
    books: rows.length,
    available,
    review: rows.filter(
      (row) => indexingStatus(row, selection) !== 'Disponible' || row.compatible_count < row.fragment_count
    ).length,
    fragments: rows.reduce((total, row) => total + row.fragment_count, 0),
  };
}
