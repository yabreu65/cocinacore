'use client';

import Link from 'next/link';
import GenerationWaiting from '@/components/loading/GenerationWaiting';
import { safeFetch } from '@/lib/api';
import type { LibraryScope, SearchableBook } from '@/lib/recipes/library-scope';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Clipboard,
  Minus,
  Plus,
  Users,
  Utensils,
  CakeSlice,
  PartyPopper,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  EVENT_OPTIONS,
  eventMenuText,
  type EventMenu,
  type EventMenuRequest,
} from '@/lib/recipes/event-menu';

const icons = { meal: Utensils, buffet: PartyPopper, snack: CakeSlice };
const panel = 'rounded-2xl border border-bistro-border bg-white p-4 sm:p-6';
const primary =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-bistro-inverse px-4 py-3 text-sm font-bold text-white disabled:opacity-60';

export default function EventMenuPage() {
  const [occasion, setOccasion] = useState<EventMenuRequest['occasion']>('meal');
  const [guests, setGuests] = useState(8);
  const [restrictions, setRestrictions] = useState('');
  const [source, setSource] = useState<'none' | 'all' | 'global' | 'private' | 'book'>('none');
  const [books, setBooks] = useState<SearchableBook[]>([]);
  const [bookKey, setBookKey] = useState('');
  const [booksLoading, setBooksLoading] = useState(false);
  const [booksError, setBooksError] = useState('');
  const [booksRevision, setBooksRevision] = useState(0);
  const [sources, setSources] = useState<{ title: string; pageNumber?: number }[]>([]);
  useEffect(() => {
    if (source !== 'book') return;
    const controller = new AbortController();
    setBooksLoading(true); setBooksError(''); setBooks([]); setBookKey('');
    void safeFetch<{ books: SearchableBook[] }>('/api/library/searchable-books', { credentials: 'same-origin', signal: controller.signal })
      .then((response) => { if (!controller.signal.aborted) { if (response.ok) setBooks(response.data.books); else setBooksError('No se pudo cargar la biblioteca.'); } })
      .catch(() => { if (!controller.signal.aborted) setBooksError('No se pudo cargar la biblioteca.'); })
      .finally(() => { if (!controller.signal.aborted) setBooksLoading(false); });
    return () => controller.abort();
  }, [source, booksRevision]);
  const [menu, setMenu] = useState<EventMenu | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const busy = useRef(false);
  const resultRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (menu && !loading) {
      const heading = resultRef.current?.querySelector('h2');
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }, [menu, loading]);
  function clearResult() {
    setMenu(null);
    setError('');
    setCopyStatus('idle');
    setSources([]);
  }
  function changeGuests(value: number) {
    clearResult();
    setGuests(Math.max(2, Math.min(50, value)));
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy.current) return;
    clearResult();
    const items = restrictions
      .split(/[,;\n]+/u)
      .map((s) => s.trim())
      .filter(Boolean);
    if (items.length > 10 || items.some((s) => s.length > 100)) {
      setError('Incluye hasta 10 restricciones breves, separadas por comas.');
      return;
    }
    let libraryScope: LibraryScope | undefined;
    if (source === 'book') {
      const selected = books.find((book) => `${book.library}:${book.id}` === bookKey);
      if (!selected || booksLoading || booksError) { setError('Elegí un libro disponible para continuar.'); return; }
      libraryScope = { kind: 'book', library: selected.library, bookId: selected.id };
    } else if (source !== 'none') libraryScope = { kind: source };
    busy.current = true;
    setLoading(true);
    try {
      const res = await fetch('/api/event-menu', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ occasion, guests, restrictions: items, ...(libraryScope ? { libraryScope } : {}) }),
        cache: 'no-store',
      });
      const data = (await res.json()) as { menu?: EventMenu; sources?: { title: string; pageNumber?: number }[]; error?: string };
      if (!res.ok || !data.menu) throw new Error(data.error || 'No pudimos preparar el menú.');
      setSources(data.sources ?? []);
      setMenu(data.menu);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pudimos preparar el menú.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }
  async function copyMenu() {
    if (!menu) return;
    try {
      await navigator.clipboard.writeText(eventMenuText(menu));
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
    }
  }
  const covered = menu?.shopping.filter((i) => i.status === 'covered') ?? [];
  const pending = menu?.shopping.filter((i) => i.status !== 'covered') ?? [];
  return (
    <main className="min-w-0 flex-1 bg-bistro-page px-4 py-3 text-bistro-text-primary md:px-6">
      <div className="mx-auto max-w-3xl space-y-3">
        <Link
          href="/app"
          className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-bistro-action-primary"
        >
          <ArrowLeft size={18} aria-hidden /> Inicio
        </Link>
        <header className="rounded-2xl bg-bistro-inverse p-4 text-white sm:p-6">
          <div className="flex items-center gap-2">
            <PartyPopper size={24} className="shrink-0" aria-hidden />
            <h1 className="font-bistro-heading text-2xl font-semibold sm:text-3xl">
              Menú para reuniones
            </h1>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-bistro-cream">
            Organizá tres platos para tus invitados y una sola lista de compras.
          </p>
        </header>
        <form onSubmit={submit} className={panel + ' space-y-4'}>
          <fieldset disabled={loading} className="space-y-2">
            <legend className="mb-2 text-base font-bold">¿Qué vas a celebrar?</legend>
            {EVENT_OPTIONS.map((option) => {
              const Icon = icons[option.id];
              return (
                <label
                  key={option.id}
                  className={
                    'flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border p-3 ' +
                    (occasion === option.id
                      ? 'border-bistro-action-primary bg-bistro-surface-warm'
                      : 'border-bistro-border')
                  }
                >
                  <Icon size={23} className="shrink-0 text-bistro-action-primary" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-bold">{option.label}</span>
                    <span className="block text-xs text-bistro-text-secondary">
                      {option.subtitle}
                    </span>
                  </span>
                  <input
                    type="radio"
                    name="occasion"
                    value={option.id}
                    checked={occasion === option.id}
                    onChange={() => {
                      clearResult();
                      setOccasion(option.id);
                    }}
                    className="size-5 shrink-0 accent-bistro-action-primary"
                  />
                </label>
              );
            })}
          </fieldset>
          <fieldset disabled={loading}>
            <legend className="mb-2 text-base font-bold">¿Cuántas personas?</legend>
            <div className="flex items-center justify-between rounded-xl border border-bistro-border px-3 py-2">
              <Users size={22} className="text-bistro-action-primary" aria-hidden />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  aria-label="Menos invitados"
                  disabled={guests <= 2}
                  onClick={() => changeGuests(guests - 1)}
                  className="grid size-11 place-items-center rounded-xl border border-bistro-border disabled:opacity-40"
                >
                  <Minus size={20} />
                </button>
                <input
                  type="number"
                  aria-label="Invitados"
                  min={2}
                  max={50}
                  required
                  value={guests || ''}
                  onChange={(e) => {
                    clearResult();
                    setGuests(Number(e.target.value));
                  }}
                  onFocus={(e) => e.target.select()}
                  className="w-16 rounded-lg border border-bistro-border py-2 text-center text-xl font-bold tabular-nums"
                />
                <button
                  type="button"
                  aria-label="Más invitados"
                  disabled={guests >= 50}
                  onClick={() => changeGuests(guests + 1)}
                  className="grid size-11 place-items-center rounded-xl border border-bistro-border disabled:opacity-40"
                >
                  <Plus size={20} />
                </button>
              </div>
            </div>
            <p className="mt-1 text-xs text-bistro-text-secondary">De 2 a 50 invitados.</p>
          </fieldset>
          <div>
            <label htmlFor="guest-restrictions" className="block text-base font-bold">
              Restricciones de invitados{' '}
              <span className="text-xs font-normal text-bistro-text-secondary">(opcional)</span>
            </label>
            <textarea
              id="guest-restrictions"
              disabled={loading}
              value={restrictions}
              maxLength={1000}
              rows={1}
              onChange={(e) => {
                clearResult();
                setRestrictions(e.target.value);
              }}
              placeholder="Ej. maní, leche, vegetariana"
              className="mt-2 w-full rounded-xl border border-bistro-border p-3 text-sm"
            />
            <p className="mt-1 text-xs text-bistro-text-secondary">
              Se suman a las restricciones de tu perfil.
            </p>
          </div>
          <div className="grid gap-2">
            <label htmlFor="event-source" className="text-base font-bold">¿De dónde tomamos ideas?</label>
            <select id="event-source" value={source} disabled={loading}
              onChange={(event) => { clearResult(); setSource(event.target.value as typeof source); }}
              className="min-h-12 w-full rounded-xl border border-bistro-border bg-white px-3 text-base">
              <option value="none">Sugerencias de CocinaCore</option>
              <option value="all">Todos los libros disponibles</option>
              <option value="private">Mis libros</option>
              <option value="global">Biblioteca general</option>
              <option value="book">Elegir un libro</option>
            </select>
            {source === 'book' && <>
              {booksLoading ? <p role="status" className="text-sm">Cargando libros…</p> : booksError ?
                <p role="alert" className="text-sm">{booksError} <button type="button" onClick={() => setBooksRevision((n) => n + 1)} className="min-h-11 underline">Reintentar</button></p> :
                books.length ? <label className="grid gap-1 text-sm font-semibold">Libro
                  <select value={bookKey} onChange={(event) => { clearResult(); setBookKey(event.target.value); }} disabled={loading}
                    className="min-h-12 w-full rounded-xl border border-bistro-border bg-white px-3 text-base">
                    <option value="">Seleccioná un libro</option>
                    {(['private', 'global'] as const).map((kind) => books.some((book) => book.library === kind) &&
                      <optgroup key={kind} label={kind === 'private' ? 'Mis libros' : 'Biblioteca general'}>
                        {books.filter((book) => book.library === kind).map((book) => <option key={book.id} value={`${kind}:${book.id}`}>{book.title}</option>)}
                      </optgroup>)}
                  </select>
                </label> : <p className="text-sm">No hay libros disponibles para consultar.</p>}
            </>}
            {source !== 'none' && <>
              <p className="text-xs text-bistro-text-secondary">Consultaremos fragmentos de la fuente elegida para inspirar el menú. No cambiaremos a otra fuente automáticamente.</p>
              <Link href="/library" className="min-h-11 text-sm font-semibold text-bistro-action-primary underline">Ir a mis libros</Link>
            </>}
          </div>
          <button type="submit" className={primary} disabled={loading}>
            {loading ? 'Preparando tu menú…' : 'Preparar mi menú'}
          </button>
          {loading && (
            <GenerationWaiting title="Preparando tu menú"
              description="Estamos preparando los platos y calculando las cantidades."
              labels={['Platos', 'Ingredientes', 'Preparación']} />
          )}
          {error && (
            <p
              role="alert"
              className="rounded-xl bg-bistro-danger/10 p-3 text-sm text-bistro-danger"
            >
              {error}
            </p>
          )}
        </form>
        {menu && (
          <section
            aria-label="Menú generado"
            tabIndex={-1}
            ref={resultRef}
            className="space-y-4 scroll-mt-20 outline-none"
          >
            <div className={panel}>
              <h2 tabIndex={-1} className="font-bistro-heading text-2xl font-semibold">
                Tu menú para {menu.guests} personas
              </h2>
              <p className="mb-4 mt-1 text-sm text-bistro-text-secondary">
                Tocá cada plato para ver las cantidades y los pasos.
              </p>
              {sources.length > 0 && <div className="mb-4 rounded-xl bg-bistro-surface-warm p-3 text-sm">
                <p className="font-semibold">Fragmentos consultados</p>
                <p>Estas fuentes orientaron la propuesta; los platos pueden ser adaptaciones.</p>
                <ul>{sources.map((item, index) => <li key={index}>{item.title}{item.pageNumber ? ` · pág. ${item.pageNumber}` : ''}</li>)}</ul>
              </div>}
              <div className="space-y-2">
                {menu.dishes.map((dish) => (
                  <details
                    key={dish.course}
                    className="group rounded-xl border border-bistro-border"
                  >
                    <summary className="flex cursor-pointer list-none items-center gap-3 p-3 [&::-webkit-details-marker]:hidden">
                      <div className="grid size-11 shrink-0 place-items-center rounded-lg bg-bistro-surface-warm text-bistro-action-primary">
                        <Utensils size={21} aria-hidden />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-bold text-bistro-action-primary">
                          {dish.course}
                        </p>
                        <h3 className="break-words font-semibold">{dish.title}</h3>
                      </div>
                      <ChevronDown
                        aria-hidden
                        size={20}
                        className="shrink-0 group-open:rotate-180"
                      />
                    </summary>
                    <div className="space-y-3 border-t border-bistro-border p-3">
                      <h4 className="text-sm font-bold">Ingredientes para {menu.guests}</h4>
                      <ul className="space-y-2 text-sm">
                        {dish.ingredients.map((i, index) => (
                          <li key={index} className="flex justify-between gap-3">
                            <span className="capitalize">{i.name}</span>
                            <span className="text-right text-bistro-text-secondary">
                              {i.amount}
                            </span>
                          </li>
                        ))}
                      </ul>
                      <h4 className="text-sm font-bold">Preparación</h4>
                      <p className="whitespace-pre-line text-sm leading-relaxed">
                        {dish.preparation}
                      </p>
                    </div>
                  </details>
                ))}
              </div>
            </div>
            <div className={panel}>
              <h2 className="font-bistro-heading text-2xl font-semibold">Lista de compras</h2>
              <p className="mt-1 text-sm text-bistro-text-secondary">
                Las cantidades de los tres platos, descontando las existencias compatibles
                registradas en tu despensa.
              </p>
              <h3 className="mb-2 mt-4 text-sm font-bold">
                Por conseguir o revisar ({pending.length})
              </h3>
              {pending.length === 0 && (
                <p className="text-sm text-bistro-action-primary">Sin faltantes registrados.</p>
              )}
              <ul className="divide-y divide-bistro-border">
                {pending.map((item) => (
                  <li key={item.name} className="py-3 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <span className="font-semibold capitalize">{item.name}</span>
                      <span className="shrink-0 text-right font-bold">
                        {item.missing ?? item.required}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-bistro-text-secondary">
                      {item.status === 'short'
                        ? 'Por comprar · Total necesario: ' + item.required
                        : 'Revisar · ' + item.note}
                    </p>
                  </li>
                ))}
              </ul>
              {covered.length > 0 && (
                <details className="group mt-3 rounded-xl bg-bistro-surface-warm p-3">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold text-bistro-action-primary [&::-webkit-details-marker]:hidden">
                    <Check size={18} aria-hidden /> En despensa ({covered.length}){' '}
                    <ChevronDown size={18} className="ml-auto group-open:rotate-180" aria-hidden />
                  </summary>
                  <ul className="mt-2 space-y-2 text-sm">
                    {covered.map((item) => (
                      <li key={item.name} className="flex justify-between gap-3">
                        <span className="capitalize">{item.name}</span>
                        <span>{item.required}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </div>
            <p className="px-1 text-xs leading-relaxed text-bistro-text-secondary">
              Confirmá cantidades y restricciones de tus invitados antes de cocinar. El menú no se
              guarda al salir ni modifica tu despensa.
            </p>
            <button className={primary} onClick={copyMenu}>
              <Clipboard size={18} aria-hidden /> Copiar menú y lista
            </button>
            {copyStatus === 'copied' && (
              <p role="status" className="text-center text-sm text-bistro-action-primary">
                Menú y lista copiados.
              </p>
            )}
            {copyStatus === 'manual' && (
              <label className="block text-sm font-semibold">
                Seleccioná el texto para copiarlo:
                <textarea
                  className="mt-2 w-full rounded-xl border border-bistro-border p-3 text-sm"
                  readOnly
                  rows={7}
                  value={eventMenuText(menu)}
                  onFocus={(e) => e.target.select()}
                />
              </label>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
