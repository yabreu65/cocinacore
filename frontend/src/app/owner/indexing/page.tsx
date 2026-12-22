import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Database, Upload, Library } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth/server';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import {
  indexingStatus, indexingSummary, readGlobalIndexing, resolveIndexingModel,
  type GlobalIndexingRow,
} from '@/lib/owner/indexing';

export const dynamic = 'force-dynamic';

type Params = { q?: string | string[]; estado?: string | string[] };
const statuses = ['Disponible', 'Sin documento', 'Sin indexar', 'Modelo no configurado', 'Modelo incompatible'];
const fieldClass = 'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base text-bistro-text-primary';

export default async function OwnerIndexingPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!user.tenant || !(await isPlatformOwner(user))) redirect('/app');
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 120) : '';
  const estado = typeof params.estado === 'string' && statuses.includes(params.estado) ? params.estado : '';
  const selection = resolveIndexingModel();
  let rows: GlobalIndexingRow[] | null = null;
  try {
    rows = await readGlobalIndexing({ tenantId: user.tenant.tenantId, userId: user.id }, selection);
  } catch {
    // Never show database diagnostics or substitute zero for unavailable counts.
  }
  const summary = rows && indexingSummary(rows, selection);
  const filtered = rows?.filter((row) =>
    row.title.toLocaleLowerCase('es').includes(q.toLocaleLowerCase('es')) &&
    (!estado || indexingStatus(row, selection) === estado)
  );

  return (
    <section className="space-y-5">
      <header className="rounded-2xl bg-bistro-inverse p-5 text-white shadow-sm sm:rounded-[26px] sm:p-8">
        <h2 className="flex items-center gap-3 font-bistro-heading text-2xl font-semibold sm:text-4xl">
          <Database className="shrink-0 text-bistro-champagne" aria-hidden="true" /> Indexación global
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-bistro-cream">
          Consultá qué libros aportan fragmentos compatibles a la búsqueda culinaria. Este panel es de solo lectura y no consume créditos de IA.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/owner/global-pdfs/upload" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-bistro-champagne px-4 py-2 text-sm font-semibold text-bistro-inverse">
            <Upload size={16} aria-hidden="true" /> Cargar PDF
          </Link>
          <Link href="/owner/global-books" className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/30 px-4 py-2 text-sm font-semibold text-white">
            <Library size={16} aria-hidden="true" /> Biblioteca global
          </Link>
        </div>
      </header>
      <section aria-label="Modelo de embeddings" className="rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-5">
        <p className="text-sm font-semibold text-bistro-text-secondary">Modelo de búsqueda configurado</p>
        <p className="mt-1 break-words font-semibold">{selection.model ?? 'No configurado o no compatible'}</p>
        {selection.legacy && <p className="mt-1 text-xs text-bistro-text-secondary">Compatibilidad heredada: los fragmentos sin modelo registrado se consideran Gemini.</p>}
      </section>
      {rows && summary && filtered ? (
        <>
          <section aria-label="Resumen de indexación" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ['Libros globales', summary.books],
              ['Disponibles para búsqueda', summary.available],
              ['Requieren revisión', summary.review],
              ['Fragmentos globales', summary.fragments],
            ].map(([label, value]) => (
              <article key={label} className="min-w-0 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm">
                <p className="text-sm text-bistro-text-secondary">{label}</p>
                <p className="mt-3 font-bistro-heading text-3xl font-bold tabular-nums">{value}</p>
              </article>
            ))}
          </section>
          <form action="/owner/indexing" method="get" className="grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
            <label className="grid gap-1 text-sm font-semibold">
              Buscar por título
              <input type="search" name="q" defaultValue={q} maxLength={120} placeholder="Título del libro" className={fieldClass} />
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Estado de indexación
              <select name="estado" defaultValue={estado} className={fieldClass}>
                <option value="">Todos los estados</option>
                {statuses.map((status) => <option key={status}>{status}</option>)}
              </select>
            </label>
            <div className="flex gap-2">
              <button className="min-h-11 flex-1 rounded-xl bg-bistro-action-primary px-4 text-sm font-semibold text-white" type="submit">Filtrar</button>
              <Link href="/owner/indexing" className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-4 text-sm font-semibold">Limpiar</Link>
            </div>
          </form>
          <section aria-label="Estado por libro" className="overflow-hidden rounded-2xl border border-bistro-border bg-white shadow-sm">
            <div className="border-b border-bistro-border p-4 sm:p-5">
              <h3 className="font-bistro-heading text-xl font-semibold">Estado por libro</h3>
              <p className="mt-1 text-sm text-bistro-text-secondary">{filtered.length} de {rows.length} libros</p>
            </div>
            {!filtered.length && <p className="p-5 text-sm text-bistro-text-secondary">{rows.length ? 'No hay libros que coincidan con los filtros.' : 'Todavía no hay libros globales registrados.'}</p>}
            <ul className="divide-y divide-bistro-border">
              {filtered.map((row) => {
                const status = indexingStatus(row, selection);
                const mixed = row.compatible_count > 0 && row.compatible_count < row.fragment_count;
                return (
                  <li key={row.id} className="space-y-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h4 className="min-w-0 break-words font-semibold">{row.title}</h4>
                      <span className={'rounded-lg px-2.5 py-1 text-xs font-semibold ' + (status === 'Disponible' ? 'bg-bistro-inverse text-white' : 'bg-bistro-surface-warm text-bistro-text-primary')}>{status}</span>
                    </div>
                    <dl className="grid grid-cols-2 gap-3 rounded-xl bg-bistro-page p-3 sm:grid-cols-4">
                      {[
                        ['Documentos PDF', row.pdf_count],
                        ['Fragmentos', row.fragment_count],
                        ['Compatibles', row.compatible_count],
                        ['Páginas verificables', row.page_total === null ? String(row.matched_pages) : row.matched_pages + ' / ' + row.page_total],
                      ].map(([label, value]) => (
                        <div key={label} className="min-w-0"><dt className="text-xs text-bistro-text-secondary">{label}</dt><dd className="mt-1 text-lg font-semibold tabular-nums">{value}</dd></div>
                      ))}
                    </dl>
                    <p className="break-words text-xs text-bistro-text-secondary">Modelos registrados: {row.models.join(', ') || 'Sin fragmentos'}{row.page_total === null && row.pdf_count > 0 ? ' · Total de páginas desconocido' : ''}</p>
                    {mixed && <p className="text-sm font-medium text-bistro-action-primary">Revisar: {row.fragment_count - row.compatible_count} fragmentos no compatibles.</p>}
                  </li>
                );
              })}
            </ul>
          </section>
          <p className="text-xs leading-relaxed text-bistro-text-secondary">Disponible indica que hay un PDF y al menos un fragmento compatible. Las páginas verificables cuentan únicamente fragmentos compatibles asociados a un documento y página válidos; no certifican la extracción completa del PDF. La revisión puede incluir libros disponibles con fragmentos incompatibles.</p>
        </>
      ) : (
        <div role="alert" className="rounded-2xl border border-bistro-border bg-white p-5">
          <p className="font-semibold">Estado de indexación temporalmente no disponible.</p>
          <Link href="/owner/indexing" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-bistro-action-primary px-4 font-semibold text-white">Reintentar</Link>
        </div>
      )}
    </section>
  );
}
