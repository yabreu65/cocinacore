'use client';
import { useEffect, useRef, useState } from 'react';
import { Apple, Carrot, Check, ChevronRight, Sprout } from 'lucide-react';
import { safeFetch } from '@/lib/api';
import type { SeasonalGuide as Guide } from '@/lib/inventory/seasonal';
import { ingredientIdentity } from '@/lib/inventory/normalize-inventory';
import type { ShoppingItem } from './ShoppingTransferControls';

export default function SeasonalGuide({
  items,
  disabled,
  onChoose,
}: {
  items: ShoppingItem[];
  disabled: boolean;
  onChoose: (name: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [failed, setFailed] = useState(false);
  const [selection, setSelection] = useState<number | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const r = await safeFetch<Guide>('/api/shopping-list/seasonal', {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
        });
        if (!r.ok) throw new Error();
        if (!controller.signal.aborted) setGuide(r.data);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    if (guide) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: 'start' });
    }
  }, [guide]);

  if (failed)
    return (
      <div role="alert">
        No pudimos consultar tu perfil y despensa.{' '}
        <button
          type="button"
          className="min-h-11 font-semibold underline"
          onClick={() => {
            setFailed(false);
            setAttempt((n) => n + 1);
          }}
        >
          Reintentar
        </button>
      </div>
    );
  if (!guide) return <p role="status">Consultando tu perfil y despensa…</p>;
  const index = selection ?? guide.current;
  const season = guide.seasons[index];
  const listed = new Set(
    items.filter((i) => i.status === 'pending').map((i) => ingredientIdentity(i.ingredient_name))
  );
  const groups = [
    { title: 'Verduras', icon: Carrot, rows: season.vegetables },
    { title: 'Frutas', icon: Apple, rows: season.fruits },
  ];
  const rows = [...season.vegetables, ...season.fruits];
  return (
    <div className="grid min-w-0 gap-4">
      <div className="rounded-2xl border border-bistro-border bg-bistro-surface-warm p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-bistro-action-primary">
          <Sprout aria-hidden="true" size={20} /> Argentina · {season.months}
        </div>
        <h2
          ref={heading}
          tabIndex={-1}
          className="mt-1 scroll-mt-40 outline-none font-bistro-heading text-2xl font-semibold"
        >
          Alimentos de temporada
        </h2>
        <label className="mt-3 flex flex-wrap items-center gap-3 text-sm font-semibold">
          Estación
          <select
            className="min-h-11 min-w-0 flex-1 rounded-xl border border-bistro-border bg-white px-2 text-base"
            value={index}
            onChange={(e) => setSelection(Number(e.target.value))}
          >
            {guide.seasons.map((s, i) => (
              <option key={s.title} value={i}>
                {s.title}
                {i === guide.current ? ' · Actual' : ''}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-3 text-sm text-bistro-text-secondary">
          Elegí un alimento. Podés indicar la cantidad antes de agregarlo.
        </p>
      </div>
      {rows.some((row) => row.review) && (
        <p className="text-sm font-medium" role="note">
          Revisá tus restricciones antes de elegir. La guía no puede comprobarlas todas.
        </p>
      )}
      {!rows.length && (
        <p role="status">
          No hay sugerencias para esta estación con tu perfil. Probá otra estación.
        </p>
      )}
      <div className="grid items-start gap-4 md:grid-cols-2">
        {groups.map(
          ({ title, icon: Icon, rows }) =>
            rows.length > 0 && (
              <section
                key={title}
                aria-label={title}
                className="min-w-0 rounded-2xl border border-bistro-border bg-white px-4 shadow-sm"
              >
                <h3 className="flex items-center gap-2 py-3 text-lg font-semibold">
                  <Icon size={20} aria-hidden="true" className="text-bistro-action-primary" />
                  {title}
                </h3>
                <ul>
                  {rows.map((row, i) => {
                    const description = 'seasonal-' + title + '-' + i;
                    const pending = row.identities.some((id) => listed.has(id));
                    return (
                      <li key={row.name} className="border-t border-bistro-border">
                        <button
                          type="button"
                          aria-label={
                            pending ? row.name + ' · Ya en la lista' : 'Elegir ' + row.name
                          }
                          aria-describedby={
                            row.inPantry ? description + ' ' + description + '-stock' : description
                          }
                          disabled={disabled || pending}
                          onClick={() => onChoose(row.name)}
                          className="flex min-h-14 w-full items-center gap-2 py-3 text-left enabled:hover:bg-bistro-surface-warm focus-visible:outline-bistro-action-primary"
                        >
                          <span className="min-w-0 flex-1">
                            <strong className="block font-semibold">{row.name}</strong>
                            <span
                              id={description}
                              className="block text-sm text-bistro-text-secondary"
                            >
                              {row.tip}
                            </span>
                            {row.inPantry && (
                              <span
                                id={description + '-stock'}
                                className="mt-1 inline-block rounded-full bg-bistro-surface-warm px-2 py-1 text-xs font-semibold text-bistro-action-primary"
                              >
                                En tu despensa
                              </span>
                            )}
                            {pending && (
                              <span className="mt-1 flex items-center gap-1 text-sm font-semibold text-bistro-action-primary">
                                <Check size={16} aria-hidden="true" />
                                Ya en la lista
                              </span>
                            )}
                          </span>
                          {!pending && (
                            <ChevronRight
                              size={20}
                              className="shrink-0 text-bistro-action-primary"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )
        )}
      </div>
      <p className="text-xs text-bistro-text-secondary">
        Selección de la guía{' '}
        <a
          className="underline"
          href="https://www.argentina.gob.ar/produccion/cuatroestaciones/epoca-del-ano"
          target="_blank"
          rel="noopener noreferrer"
        >
          Cuatro Estaciones
        </a>
        . La disponibilidad y los precios varían según la zona.
      </p>
    </div>
  );
}
