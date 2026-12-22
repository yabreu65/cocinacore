'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  LibraryBig,
  Globe,
  LockKeyhole,
  Plus,
  Search,
  ChevronDown,
  Sparkles,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  X,
} from 'lucide-react';
import {
  REGIONS,
  SPECIALTIES,
  regionLabel,
  specialtyLabel,
  type RegionId,
  type SpecialtyId,
} from '@/lib/library-taxonomy';
import { CatalogDiscovery } from './CatalogDiscovery';
import { catalogFacetCounts } from './catalog-discovery';
import { CATALOG_SELECTION_MAX, catalogSelectionQuery } from '@/lib/recipes/library-scope';
import { DeletePrivateBookButton } from './DeletePrivateBookButton';
import {
  BOOK_PAGE_SIZE,
  filterPrivateBooks,
  type PrivateBook,
  type CatalogBook,
  type BookStateFilter,
} from './library-view';

const states = [
  { value: 'all', label: 'Todos' },
  { value: 'ready', label: 'Disponibles' },
  { value: 'processing', label: 'En preparación' },
  { value: 'failed', label: 'Por revisar' },
] as const;
const status = {
  ready: { label: 'Disponible para recetas', Icon: CheckCircle2, style: 'text-bistro-success' },
  processing: { label: 'En preparación', Icon: Clock3, style: 'text-bistro-warning' },
  failed: { label: 'No se pudo procesar', Icon: AlertTriangle, style: 'text-bistro-danger' },
};
const inputClass =
  'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 text-base';
const outline =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-bistro-border px-3 py-2 text-sm font-semibold text-bistro-action-primary';
function Cover({ catalog = false }: { catalog?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={
        'flex h-16 w-12 shrink-0 flex-col items-center justify-center gap-1 rounded-r-lg rounded-l-sm border-l-4 border-bistro-champagne text-bistro-cream ' +
        (catalog ? 'bg-bistro-action-primary' : 'bg-bistro-inverse')
      }
    >
      <BookOpen size={22} />
      <span className="text-[10px] font-semibold">PDF</span>
    </span>
  );
}
function BooksLink({ label = 'Buscar recetas en los libros' }: { label?: string }) {
  return (
    <Link href="/recipes/search?source=books" className={outline}>
      <Sparkles size={17} aria-hidden="true" />
      {label}
    </Link>
  );
}

export function LibraryClient({
  privateBooks,
  catalog,
  total,
  quota,
  professional,
}: {
  privateBooks: PrivateBook[];
  catalog: CatalogBook[];
  total: number;
  quota: number;
  professional: boolean;
}) {
  const [tab, setTab] = useState<'mine' | 'catalog'>('mine');
  const [query, setQuery] = useState('');
  const [state, setState] = useState<BookStateFilter>('all');
  const [region, setRegion] = useState<RegionId | ''>('');
  const [country, setCountry] = useState('');
  const [specialty, setSpecialty] = useState<SpecialtyId | ''>('');
  const [limit, setLimit] = useState(BOOK_PAGE_SIZE);
  const filtersRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const privateMatches = filterPrivateBooks(privateBooks, query, state);
  const facets = catalogFacetCounts(catalog, { query, region, country, specialty });
  const catalogMatches = facets.matches;
  const selectionQuery = catalogSelectionQuery(catalogMatches.map((book) => book.id));
  const canUpload = total < quota;
  const activeFilters = [
    ...(query.trim() ? [{ label: 'Búsqueda: ' + query.trim(), remove: () => setQuery('') }] : []),
    ...(region ? [{ label: 'Región: ' + regionLabel(region), remove: () => setRegion('') }] : []),
    ...(country
      ? [
          {
            label:
              'País: ' +
              (facets.countries.find((option) => option.id === country)?.label ?? country),
            remove: () => setCountry(''),
          },
        ]
      : []),
    ...(specialty
      ? [{ label: 'Especialidad: ' + specialtyLabel(specialty), remove: () => setSpecialty('') }]
      : []),
  ];
  function selectRegion(next: RegionId | '') {
    setRegion(next);
    setLimit(BOOK_PAGE_SIZE);
  }
  function selectSpecialty(next: SpecialtyId | '') {
    setSpecialty(next);
    setLimit(BOOK_PAGE_SIZE);
  }
  function goToResults() {
    requestAnimationFrame(() => {
      resultsRef.current?.focus({ preventScroll: true });
      resultsRef.current?.scrollIntoView({ block: 'start', behavior: 'auto' });
    });
  }
  function clear() {
    setQuery('');
    setRegion('');
    setCountry('');
    setSpecialty('');
    setState('all');
    setLimit(BOOK_PAGE_SIZE);
  }
  function selectTab(next: typeof tab) {
    setTab(next);
    setAdvancedFiltersOpen(false);
    clear();
  }
  const current = tab === 'mine' ? privateMatches : catalogMatches;
  return (
    <main className="texture-paper min-h-screen bg-bistro-page px-3 py-3 text-bistro-text-primary sm:px-4 sm:py-4 md:px-6">
      <section className="mx-auto w-full max-w-5xl space-y-3 sm:space-y-4">
        <header className="rounded-2xl bg-bistro-inverse p-3 text-white shadow-sm sm:rounded-3xl sm:p-7">
          <p className="hidden items-center gap-2 text-xs font-bold uppercase tracking-wider text-bistro-champagne sm:flex">
            <LibraryBig size={18} aria-hidden="true" /> Fuentes de inspiración
          </p>
          <h1 className="font-bistro-heading text-2xl font-semibold sm:mt-2 sm:text-4xl">
            Biblioteca de cocina
          </h1>
          <p className="mt-2 hidden text-sm leading-relaxed text-bistro-cream sm:block">
            Usá tus libros de cocina como inspiración para preparar nuevas recetas.
          </p>
          <Link
            href="/recipes/search?source=books"
            className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-bistro-champagne px-3 py-2 text-sm font-bold text-bistro-text-primary sm:mt-4 sm:min-h-12 sm:w-auto"
          >
            <Sparkles size={19} aria-hidden="true" /> Buscar recetas en los libros
          </Link>
        </header>
        <div role="group" aria-label="Origen de los libros" className="grid grid-cols-2 gap-2">
          {(
            [
              { value: 'mine', label: 'Mis libros', Icon: LockKeyhole, count: total },
              {
                value: 'catalog',
                label: 'Catálogo CocinaCore',
                Icon: Globe,
                count: catalog.length,
              },
            ] as const
          ).map(({ value, label, Icon, count }) => (
            <button
              key={value}
              type="button"
              aria-pressed={tab === value}
              onClick={() => selectTab(value)}
              className={
                'flex min-h-12 min-w-0 flex-wrap items-center justify-center gap-1 rounded-xl border p-2 text-xs font-semibold sm:min-h-14 sm:text-sm ' +
                (tab === value
                  ? 'border-bistro-action-secondary bg-bistro-surface-warm text-bistro-action-secondary'
                  : 'border-bistro-border bg-white text-bistro-text-primary')
              }
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
              <span className="text-xs">({count})</span>
            </button>
          ))}
        </div>
        <div hidden={tab !== 'mine'}>
          <section className="rounded-2xl border border-bistro-border bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bistro-heading text-xl font-semibold">Mi biblioteca privada</h2>
                <p className="text-sm text-bistro-text-secondary">
                  Plan {professional ? 'Professional' : 'Home'}
                </p>
              </div>
              <p className="font-semibold text-bistro-action-primary">
                {total} de {quota} libros
              </p>
            </div>
            <progress
              aria-label="Capacidad de mi biblioteca"
              value={Math.min(total, quota)}
              max={quota}
              className="mt-3 h-2 w-full accent-bistro-action-primary"
            />
            <p className="mt-2 flex items-start gap-2 text-sm text-bistro-text-secondary">
              <LockKeyhole size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> Los PDF son
              fuentes privadas de tu hogar, separadas del catálogo global.
            </p>
            {canUpload ? (
              <Link
                href="/library/upload"
                className="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-bistro-action-primary px-3 py-2 text-sm font-semibold text-white"
              >
                <Plus size={18} aria-hidden="true" /> Agregar libro PDF
              </Link>
            ) : (
              <>
                <p className="mt-3 font-semibold">Biblioteca completa</p>
                <p className="text-sm text-bistro-text-secondary">
                  Eliminá un libro que ya no necesites, si tenés permiso para hacerlo.
                </p>
              </>
            )}
            {total > privateBooks.length && (
              <p className="mt-2 text-sm text-bistro-text-secondary">
                Mostrando los {privateBooks.length} documentos más recientes de {total}.
              </p>
            )}
          </section>
        </div>
        {tab === 'catalog' && (
          <p className="flex items-start gap-2 px-1 text-xs text-bistro-text-secondary sm:rounded-xl sm:border sm:border-bistro-border sm:bg-white sm:p-3 sm:text-sm">
            <Globe size={16} className="shrink-0" aria-hidden="true" /> El catálogo no ocupa espacio
            en tu biblioteca privada.
          </p>
        )}
        <section
          ref={filtersRef}
          tabIndex={-1}
          aria-label="Filtros de libros"
          className="scroll-mt-[calc(4.5rem+env(safe-area-inset-top))] space-y-3 rounded-2xl border border-bistro-border bg-white p-3 sm:p-4 md:scroll-mt-4"
        >
          <label className="grid gap-1 text-sm font-semibold">
            Buscar libro
            <span className="relative">
              <Search
                size={18}
                aria-hidden="true"
                className="absolute left-3 top-3 text-bistro-text-secondary"
              />
              <input
                type="search"
                value={query}
                placeholder={
                  tab === 'mine' ? 'Título o autor…' : 'Título, autor, país, región o especialidad…'
                }
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(BOOK_PAGE_SIZE);
                }}
                className={inputClass + ' pl-9'}
              />
            </span>
          </label>
          {tab === 'mine' ? (
            <div role="group" aria-label="Estado de los libros" className="flex flex-wrap gap-2">
              {states.map((s) => (
                <button
                  type="button"
                  key={s.value}
                  aria-pressed={state === s.value}
                  onClick={() => {
                    setState(s.value);
                    setLimit(BOOK_PAGE_SIZE);
                  }}
                  className={
                    'min-h-11 rounded-xl border px-3 text-sm font-semibold ' +
                    (state === s.value
                      ? 'border-bistro-action-secondary bg-bistro-surface-warm'
                      : 'border-bistro-border bg-white')
                  }
                >
                  {s.label} · {filterPrivateBooks(privateBooks, query, s.value).length}
                </button>
              ))}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2 sm:hidden">
                <button
                  type="button"
                  aria-expanded={advancedFiltersOpen}
                  aria-controls="catalog-advanced-filters"
                  onClick={() => setAdvancedFiltersOpen((open) => !open)}
                  className={outline + ' flex-1'}
                >
                  {advancedFiltersOpen ? 'Ocultar filtros' : 'Mostrar filtros'}
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className={advancedFiltersOpen ? 'rotate-180' : ''}
                  />
                </button>
                <button type="button" onClick={goToResults} className={outline + ' flex-1'}>
                  Ver resultados ({catalogMatches.length})
                </button>
              </div>
              <div
                id="catalog-advanced-filters"
                className={
                  (advancedFiltersOpen ? 'grid' : 'hidden sm:grid') + ' gap-3 sm:grid-cols-2'
                }
              >
                <label className="grid gap-1 text-sm font-semibold sm:col-span-2">
                  Región culinaria
                  <select
                    value={region}
                    onChange={(e) => {
                      const next = REGIONS.find((option) => option.id === e.target.value)?.id ?? '';
                      selectRegion(next);
                    }}
                    className={inputClass}
                  >
                    <option value="">Todas las regiones ({facets.allRegions})</option>
                    {facets.regions.map((option) => (
                      <option key={option.id} value={option.id}>
                        {option.label} ({option.count})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  País
                  <select
                    value={country}
                    onChange={(e) => {
                      setCountry(e.target.value);
                      setLimit(BOOK_PAGE_SIZE);
                    }}
                    className={inputClass}
                    disabled={!country && !facets.countries.some((option) => option.count > 0)}
                  >
                    <option value="">Todos los países ({facets.allCountries})</option>
                    {facets.countries.map(({ id, label, count }) => (
                      <option key={id} value={id} disabled={count === 0 && id !== country}>
                        {label} ({count})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1 text-sm font-semibold">
                  Especialidad
                  <select
                    value={specialty}
                    onChange={(e) => {
                      selectSpecialty(
                        SPECIALTIES.find((option) => option.id === e.target.value)?.id ?? ''
                      );
                    }}
                    className={inputClass}
                    disabled={!specialty && !facets.specialties.some((option) => option.count > 0)}
                  >
                    <option value="">Todas las especialidades ({facets.allSpecialties})</option>
                    {facets.specialties.map((option) => (
                      <option
                        key={option.id}
                        value={option.id}
                        disabled={option.count === 0 && option.id !== specialty}
                      >
                        {option.label} ({option.count})
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </>
          )}
          {tab === 'catalog' && activeFilters.length > 0 && (
            <div role="group" aria-label="Filtros activos" className="flex flex-wrap gap-2">
              {activeFilters.map(({ label, remove }) => (
                <button
                  type="button"
                  key={label}
                  aria-label={'Quitar ' + label}
                  onClick={() => {
                    remove();
                    setLimit(BOOK_PAGE_SIZE);
                    filtersRef.current?.focus({ preventScroll: true });
                  }}
                  className="inline-flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-xl border border-bistro-border bg-bistro-surface-warm px-3 py-2 text-left text-sm font-semibold text-bistro-action-primary"
                >
                  <span className="min-w-0 break-words">{label}</span>
                  <X size={16} className="shrink-0" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          {(query || state !== 'all' || region || country || specialty) && (
            <button
              type="button"
              onClick={clear}
              className="min-h-11 text-sm font-semibold text-bistro-action-primary underline"
            >
              Limpiar filtros
            </button>
          )}
        </section>
        {tab === 'catalog' && (
          <CatalogDiscovery
            counts={facets}
            region={region}
            specialty={specialty}
            onRegionChange={(next) => {
              selectRegion(next);
              goToResults();
            }}
            onSpecialtyChange={(next) => {
              selectSpecialty(next);
              goToResults();
            }}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            ref={resultsRef}
            tabIndex={-1}
            className="scroll-mt-[calc(4.5rem+env(safe-area-inset-top))] font-bistro-heading text-xl font-semibold md:scroll-mt-4"
          >
            {tab === 'mine' ? 'Mis libros' : 'Catálogo CocinaCore'}
          </h2>
          <p role="status" className="text-sm text-bistro-text-secondary">
            {current.length} de {tab === 'mine' ? privateBooks.length : catalog.length} libros
          </p>
        </div>
        {tab === 'catalog' && catalogMatches.length > 0 && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-bistro-border bg-bistro-surface-warm p-4">
            <div className="min-w-0">
              <h3 className="font-semibold">Cocinar con esta selección</h3>
              <p className="mt-1 text-sm text-bistro-text-secondary">
                {catalogMatches.length > CATALOG_SELECTION_MAX
                  ? 'Afiná los filtros para consultar hasta ' + CATALOG_SELECTION_MAX + ' libros.'
                  : 'El asistente consultará únicamente los libros que coinciden con los filtros.'}
              </p>
            </div>
            {selectionQuery && (
              <Link
                href={'/recipes/search?' + selectionQuery}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-bistro-action-primary px-3 py-2 text-sm font-semibold text-white sm:w-auto"
              >
                <Sparkles size={17} aria-hidden="true" />
                {catalogMatches.length === 1
                  ? 'Consultar este libro'
                  : 'Consultar ' + catalogMatches.length + ' libros'}
              </Link>
            )}
          </section>
        )}
        <div hidden={tab !== 'mine'}>
          {privateMatches.length === 0 ? (
            <section className="rounded-2xl border border-bistro-border bg-white p-5 text-center">
              <BookOpen
                size={34}
                className="mx-auto text-bistro-action-secondary"
                aria-hidden="true"
              />
              <h3 className="mt-2 font-semibold">
                {privateBooks.length
                  ? 'No encontramos coincidencias'
                  : 'Todavía no tenés libros propios'}
              </h3>
              <p className="mt-2 text-sm text-bistro-text-secondary">
                {privateBooks.length
                  ? 'Probá otro título, autor o estado.'
                  : 'Agregá un PDF para usarlo como inspiración en el asistente.'}
              </p>
              {privateBooks.length ? (
                <button type="button" onClick={clear} className={outline + ' mt-3'}>
                  Ver todos
                </button>
              ) : (
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  {canUpload && (
                    <Link href="/library/upload" className={outline}>
                      Agregar mi primer libro
                    </Link>
                  )}
                  <button type="button" onClick={() => selectTab('catalog')} className={outline}>
                    Explorar catálogo
                  </button>
                </div>
              )}
            </section>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {privateMatches.slice(0, limit).map((book) => {
                const info = status[book.state] ?? {
                  label: 'Estado no disponible',
                  Icon: AlertTriangle,
                  style: 'text-bistro-warning',
                };
                return (
                  <li
                    key={book.id}
                    className="min-w-0 rounded-xl border border-bistro-border bg-white"
                  >
                    <details className="group">
                      <summary className="flex min-h-24 cursor-pointer list-none items-center gap-3 rounded-xl p-3 [&::-webkit-details-marker]:hidden">
                        <Cover />
                        <span className="min-w-0 flex-1">
                          <strong className="block break-words text-base">{book.title}</strong>
                          {book.author && (
                            <span className="block break-words text-sm text-bistro-text-secondary">
                              {book.author}
                            </span>
                          )}
                          <span
                            className={
                              'mt-1 flex items-start gap-1 text-xs font-semibold ' + info.style
                            }
                          >
                            <info.Icon size={15} className="shrink-0" aria-hidden="true" />
                            {info.label}
                          </span>
                          <span className="mt-1 block text-xs text-bistro-text-secondary">
                            {book.pages !== null ? book.pages + ' páginas · ' : ''}
                            {book.date}
                          </span>
                        </span>
                        <ChevronDown
                          size={18}
                          aria-hidden="true"
                          className="shrink-0 group-open:rotate-180"
                        />
                      </summary>
                      <div className="space-y-3 border-t border-bistro-border p-3 text-sm">
                        {book.state === 'ready' ? (
                          <>
                            <p className="text-bistro-text-secondary">
                              El asistente consulta las fuentes disponibles de la biblioteca. No
                              limita la búsqueda a este libro.
                            </p>
                            <BooksLink />
                          </>
                        ) : (
                          <p className="text-bistro-text-secondary">
                            Este libro todavía no está disponible para preparar recetas.
                          </p>
                        )}
                        {book.canDelete && (
                          <DeletePrivateBookButton id={book.id} title={book.title} />
                        )}
                      </div>
                    </details>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <div hidden={tab !== 'catalog'}>
          {catalogMatches.length === 0 ? (
            <section className="rounded-2xl border border-bistro-border bg-white p-5 text-center">
              <p>
                {catalog.length
                  ? 'No encontramos coincidencias. Probá quitar un filtro o ver todos los libros.'
                  : 'No hay libros globales disponibles.'}
              </p>
              {catalog.length > 0 && (
                <button type="button" onClick={clear} className={outline + ' mt-3'}>
                  Ver todos
                </button>
              )}
            </section>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {catalogMatches.slice(0, limit).map((book) => (
                <li
                  key={book.id}
                  className="min-w-0 rounded-xl border border-bistro-border bg-white"
                >
                  <details className="group">
                    <summary className="flex min-h-24 cursor-pointer list-none items-center gap-3 rounded-xl p-3 [&::-webkit-details-marker]:hidden">
                      <Cover catalog />
                      <span className="min-w-0 flex-1">
                        <strong className="block break-words">{book.title}</strong>
                        <span className="block break-words text-sm text-bistro-text-secondary">
                          {book.author ?? 'Autor no especificado'}
                        </span>
                        <span className="mt-1 block break-words text-xs text-bistro-text-secondary">
                          {book.classification.regions.map(regionLabel).join(' · ')}
                          {book.classification.country ? ' · ' + book.classification.country : ''}
                        </span>
                        {book.classification.specialties.length > 0 && (
                          <span className="mt-1 block break-words text-xs text-bistro-text-secondary">
                            {book.classification.specialties.map(specialtyLabel).join(' · ')}
                          </span>
                        )}
                      </span>
                      <ChevronDown
                        size={18}
                        aria-hidden="true"
                        className="shrink-0 group-open:rotate-180"
                      />
                    </summary>
                    <div className="space-y-3 border-t border-bistro-border p-3 text-sm">
                      <p className="break-words">
                        {book.description ?? 'Descripción no disponible.'}
                      </p>
                      {catalogSelectionQuery([book.id]) && (
                        <Link
                          href={'/recipes/search?' + catalogSelectionQuery([book.id])}
                          className={outline}
                        >
                          <Sparkles size={17} aria-hidden="true" />
                          Consultar solo este libro
                        </Link>
                      )}
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          )}
        </div>
        {current.length > limit && (
          <button
            type="button"
            onClick={() => setLimit((n) => n + BOOK_PAGE_SIZE)}
            className={outline + ' w-full'}
          >
            Ver más libros ({limit} de {current.length})
          </button>
        )}
        <Link href="/app" className={outline}>
          Volver a Inicio
        </Link>
      </section>
    </main>
  );
}
