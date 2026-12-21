import { postgresTimestampDisplayDate } from '@/lib/db/postgres-timestamp';
import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/server';
import { scopedTransaction } from '@/lib/db';
import type { PdfProcessingStatus } from '@/lib/db/types';
import { LibraryClient } from './LibraryClient';
import { effectiveClassification, type EditorialColumns } from '@/lib/library-editorial';

export const dynamic = 'force-dynamic';

type PdfRow = {
  id: string;
  tenant_book_id: string | null;
  total_count: string;
  created_at: string;
  processing_status: PdfProcessingStatus;
  page_count: number | null;
  uploaded_by: string | null;
};

type BookRow = {
  id: string;
  title: string;
  author: string | null;
};

type GlobalBookRow = BookRow &
  EditorialColumns & {
    description: string | null;
    cuisine_region: string;
    cuisine_country: string | null;
    cuisine_style: string | null;
    tags: string[] | null;
  };

export default async function LibraryPage() {
  const user = await getCurrentUser();

  if (!user?.tenant) {
    return (
      <main className="texture-paper min-h-screen bg-bistro-page px-4 py-6 text-bistro-text-primary md:px-6">
        <section className="mx-auto w-full max-w-4xl rounded-3xl border border-bistro-border bg-white/80 p-5 premium-shadow">
          <p className="text-xs font-bold uppercase tracking-wider text-bistro-champagne">
            Fuentes de inspiración
          </p>
          <h1 className="mt-2 font-bistro-heading text-3xl font-semibold sm:text-4xl">
            Biblioteca
          </h1>
          <p className="mt-2 text-bistro-text-secondary">
            Necesitás iniciar sesión para ver tu biblioteca.
          </p>
          <Link
            href="/login"
            className="mt-4 inline-flex rounded-xl bg-bistro-action-primary px-4 py-2 font-semibold text-white"
          >
            Ir a login
          </Link>
        </section>
      </main>
    );
  }

  const tenantId = user.tenant.tenantId;
  const { result, globalResult } = await scopedTransaction(
    { tenantId, userId: user.id },
    async (client) => {
      const result = await client.query<
        PdfRow & {
          book_id: string | null;
          book_title: string | null;
          book_author: string | null;
        }
      >(
        `with visible_pdfs as (
         select id, tenant_id, tenant_book_id, created_at, processing_status, page_count, uploaded_by,
                count(*) over () as total_count
         from public.tenant_pdf_library
         where tenant_id = $1
         order by created_at desc, id desc
         limit 50
       )
       select p.*, b.id as book_id, b.title as book_title, b.author as book_author
       from visible_pdfs p
       left join public.tenant_books b on b.id = p.tenant_book_id and b.tenant_id = $1
       order by p.created_at desc, p.id desc`,
        [tenantId]
      );
      const globalResult = await client.query<GlobalBookRow>(
        `select b.id, b.title, b.author, b.description, b.cuisine_region, b.cuisine_country, b.cuisine_style, b.tags,
       e.regions as editorial_regions, e.country as editorial_country, e.specialties as editorial_specialties, e.revision as editorial_revision
       from public.global_books b left join public.global_book_editorial_classifications e on e.book_id = b.id
       where exists (select 1 from public.global_pdf_library p where p.global_book_id = b.id)
       order by b.title, b.id`
      );
      return { result, globalResult };
    }
  );
  const pdfs = result.rows;
  const quota = user.tenant.tenantType === 'professional' ? 15 : 5;
  const total = Number(pdfs[0]?.total_count ?? 0);
  const canManage = user.tenant.role === 'owner' || user.tenant.role === 'admin';

  // Explicit presentation DTOs: don't serialize storage paths, tenant IDs or uploader IDs.
  const privateBooks = pdfs.map((pdf) => {
    const date = postgresTimestampDisplayDate(pdf.created_at);
    return {
      id: pdf.id,
      title: pdf.book_title?.trim() || 'Libro sin título',
      author: pdf.book_author,
      state: pdf.processing_status,
      pages: pdf.page_count,
      date: Number.isFinite(date.getTime())
        ? date.toLocaleDateString('es-AR')
        : 'Fecha no disponible',
      canDelete: canManage || pdf.uploaded_by === user.id,
    };
  });
  const catalog = globalResult.rows.map((book) => ({
    id: book.id,
    title: book.title,
    author: book.author,
    description: book.description,
    classification: effectiveClassification(book),
  }));
  return (
    <LibraryClient
      privateBooks={privateBooks}
      catalog={catalog}
      total={total}
      quota={quota}
      professional={user.tenant.tenantType === 'professional'}
    />
  );
}
