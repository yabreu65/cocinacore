import { EditClassification } from './EditClassification';
import { BookOpenText, Globe2, Tag, Library } from 'lucide-react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/server';
import { query } from '@/lib/db';
import { REGIONS, SPECIALTIES, regionLabel, specialtyLabel } from '@/lib/library-taxonomy';
import {
  buildOwnerLibraryView,
  ownerLibraryHref,
  parseOwnerBookFilters,
  type GlobalBookRow,
  type OwnerBookSearchParams,
} from './owner-library-view';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';

export const dynamic = 'force-dynamic';

export default async function OwnerGlobalBooksPage({
  searchParams,
}: {
  searchParams: Promise<OwnerBookSearchParams>;
}) {
  const user = await getCurrentUser();
  if (!user) {
    redirect('/login');
  }

  if (!(await isPlatformOwner(user))) {
    redirect('/app');
  }

  const filters = parseOwnerBookFilters(await searchParams);
  const result = await query<GlobalBookRow>(
    `select b.id, b.title, b.author, b.cuisine_region, b.cuisine_country, b.cuisine_style, b.tags,
       e.regions as editorial_regions, e.country as editorial_country, e.specialties as editorial_specialties, e.revision as editorial_revision
     from public.global_books b left join public.global_book_editorial_classifications e on e.book_id = b.id
     order by b.created_at desc, b.id desc`
  );
  const view = buildOwnerLibraryView(result.rows, filters);
  const { rows } = view;
  const fieldClass =
    'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base text-bistro-text-primary';

  return (
    <section className="space-y-5">
      <header className="grid gap-3 rounded-2xl bg-bistro-inverse px-4 py-4 text-white shadow-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-5 sm:rounded-[26px] sm:px-8 sm:py-7">
        <div>
          <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-bistro-champagne">
            <BookOpenText size={16} aria-hidden="true" /> Colección compartida
          </p>
          <h2 className="mt-1 font-bistro-heading text-2xl font-semibold sm:mt-3 sm:text-4xl">
            Biblioteca global
          </h2>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-bistro-cream">
            Consultá libros de cocina, sus autores y la clasificación culinaria disponible.
          </p>
        </div>
        <div
          className="hidden size-20 items-center justify-center rounded-3xl bg-white/10 text-bistro-champagne sm:flex"
          aria-hidden="true"
        >
          <Library size={38} />
        </div>
      </header>

      <section
        aria-label="Resumen de toda la biblioteca"
        className="grid grid-cols-3 divide-x divide-bistro-border rounded-2xl border border-bistro-border bg-white py-4 shadow-sm"
      >
        {[
          { label: 'Libros registrados', value: view.total },
          { label: 'Regiones representadas', value: view.regionCount },
          { label: 'Por clasificar', value: view.unclassified },
        ].map((item) => (
          <div key={item.label} className="min-w-0 px-3 text-center sm:px-5">
            <p className="font-bistro-heading text-2xl font-semibold text-bistro-text-primary sm:text-3xl">
              {item.value}
            </p>
            <p className="mt-1 text-[11px] font-medium text-bistro-text-secondary sm:text-xs">
              {item.label}
            </p>
          </div>
        ))}
      </section>

      <form
        key={JSON.stringify([filters.q, filters.region, filters.country, filters.specialty])}
        action="/owner/global-books"
        method="get"
        className="rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-5"
      >
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="grid gap-1 text-sm font-semibold sm:col-span-2 lg:col-span-4">
            Buscar libros
            <input
              name="q"
              type="search"
              maxLength={120}
              defaultValue={filters.q}
              placeholder="Título, autor o clasificación…"
              className={fieldClass}
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Región culinaria
            <select name="region" defaultValue={filters.region} className={fieldClass}>
              <option value="">Todas las regiones</option>
              {REGIONS.map((region) => (
                <option key={region.id} value={region.id}>
                  {region.label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            País
            <select name="country" defaultValue={filters.country} className={fieldClass}>
              <option value="">Todos los países</option>
              {filters.country && !view.countries.some(([id]) => id === filters.country) && (
                <option value={filters.country}>{filters.country} (sin coincidencias)</option>
              )}
              {view.countries.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 text-sm font-semibold">
            Especialidad
            <select name="specialty" defaultValue={filters.specialty} className={fieldClass}>
              <option value="">Todas las especialidades</option>
              {SPECIALTIES.map((specialty) => (
                <option key={specialty.id} value={specialty.id}>
                  {specialty.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap items-end gap-2">
            <button
              type="submit"
              className="min-h-11 flex-1 rounded-xl bg-bistro-action-primary px-4 py-2 text-sm font-semibold text-white"
            >
              Filtrar
            </button>
            <Link
              href="/owner/global-books"
              className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-3 py-2 text-sm font-semibold text-bistro-action-primary"
            >
              Limpiar
            </Link>
          </div>
        </div>
      </form>

      <section
        aria-labelledby="owner-books-list"
        className="overflow-hidden rounded-[24px] border border-bistro-border bg-white shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bistro-border p-5">
          <div>
            <h3 id="owner-books-list" className="font-bistro-heading text-xl font-semibold">
              Libros registrados
            </h3>
            <p className="mt-1 text-xs text-bistro-text-secondary">
              {view.matched
                ? `Mostrando ${view.from}–${view.to} de ${view.matched}`
                : 'Sin resultados'}
            </p>
          </div>
          <span className="rounded-full bg-bistro-page px-3 py-1 text-xs font-semibold text-bistro-action-secondary">
            {view.matched} de {view.total} libros
          </span>
        </div>
        <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] gap-4 border-b border-bistro-border bg-bistro-page/70 px-6 py-3 text-xs font-bold uppercase tracking-wider text-bistro-text-secondary md:grid">
          <span>Libro</span>
          <span>Regiones, país y estilo</span>
          <span>Especialidades y etiquetas</span>
        </div>
        {rows.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <BookOpenText
              size={32}
              className="mx-auto text-bistro-action-secondary"
              aria-hidden="true"
            />
            <p className="mt-4 font-semibold">
              {view.total
                ? 'No encontramos libros con esos filtros.'
                : 'Todavía no hay libros en la biblioteca global.'}
            </p>
            <p className="mt-2 text-sm text-bistro-text-secondary">
              {view.total
                ? 'Probá con otra búsqueda o limpiá los filtros.'
                : 'Los libros aparecerán aquí cuando estén disponibles.'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-bistro-border">
            {rows.map((row) => (
              <li
                key={row.id}
                className="grid min-w-0 gap-3 px-5 py-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-4 md:px-6"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-bistro-page text-bistro-action-secondary"
                    aria-hidden="true"
                  >
                    <BookOpenText size={19} />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold text-bistro-text-primary">{row.title}</p>
                    <p className="mt-1 text-xs text-bistro-text-secondary">
                      Autor: {row.author ?? 'No especificado'}
                    </p>
                  </div>
                </div>
                <div className="text-xs text-bistro-text-secondary">
                  <p className="flex items-center gap-1.5">
                    <Globe2 size={13} className="shrink-0" aria-hidden="true" />{' '}
                    {row.classification.regions.map(regionLabel).join(' · ')}
                  </p>
                  <p className="mt-1.5">País: {row.classification.country ?? 'No definido'}</p>
                  <p className="mt-1.5">Estilo: {row.cuisine_style ?? 'General'}</p>
                  <p className="mt-1.5 break-words">
                    Región original: {row.cuisine_region || 'No definida'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <p className="w-full text-xs font-semibold text-bistro-text-primary">
                    {row.classification.specialties.length
                      ? row.classification.specialties.map(specialtyLabel).join(' · ')
                      : 'Sin especialidad asignada'}
                  </p>
                  {(row.tags ?? []).length ? (
                    (row.tags ?? []).map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-lg bg-bistro-page px-2.5 py-1.5 text-xs text-bistro-text-secondary"
                      >
                        <Tag size={12} aria-hidden="true" />
                        {tag}
                      </span>
                    ))
                  ) : (
                    <span className="text-xs text-bistro-text-secondary">Sin etiquetas</span>
                  )}
                </div>
                <EditClassification
                  key={row.editorial_revision ?? 0}
                  id={row.id}
                  initial={row.classification}
                  revision={row.editorial_revision ?? 0}
                />
              </li>
            ))}
          </ul>
        )}
        {view.pageCount > 1 && (
          <nav
            aria-label="Paginación de libros"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-bistro-border px-4 py-4"
          >
            {view.page > 1 ? (
              <Link
                href={ownerLibraryHref(filters, view.page - 1)}
                className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-4 text-sm font-semibold text-bistro-action-primary"
              >
                Anterior
              </Link>
            ) : (
              <span className="px-4 text-sm text-bistro-text-secondary">Primera página</span>
            )}
            <span className="text-sm font-semibold">
              Página {view.page} de {view.pageCount}
            </span>
            {view.page < view.pageCount ? (
              <Link
                href={ownerLibraryHref(filters, view.page + 1)}
                className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-4 text-sm font-semibold text-bistro-action-primary"
              >
                Siguiente
              </Link>
            ) : (
              <span className="px-4 text-sm text-bistro-text-secondary">Última página</span>
            )}
          </nav>
        )}
      </section>
    </section>
  );
}
