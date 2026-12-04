'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Package, Search, Plus, Check } from 'lucide-react';
import { safeFetch } from '@/lib/api';
import { normalizeInventoryName } from '@/lib/inventory/normalize-inventory';
import type { OverviewItem } from '@/lib/inventory/inventory-overview';
import { pantryChoices, togglePantryIngredient } from './pantry-selection';

export function PantryIngredientPicker({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<OverviewItem[] | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(8);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void safeFetch<{ items: OverviewItem[] }>('/api/inventory', {
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok && Array.isArray(result.data.items)) {
          setRows(result.data.items);
          setError(false);
        } else setError(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [open, attempt]);
  const lines = value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const selected = new Set(lines.map(normalizeInventoryName));
  const choices = rows ? pantryChoices(rows, new Date()) : [];
  const filtered = choices.filter((choice) => choice.key.includes(normalizeInventoryName(query)));
  function refresh() {
    setRows(null);
    setError(false);
    setAttempt((n) => n + 1);
  }
  return (
    <section className="rounded-xl border border-bistro-border bg-white p-3">
      <button
        type="button"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => {
          setOpen((v) => !v);
          if (!open) {
            setRows(null);
            setError(false);
            setQuery('');
            setLimit(8);
          }
        }}
        className="flex min-h-11 w-full items-center gap-2 text-left font-semibold text-bistro-action-primary"
      >
        <Package size={19} aria-hidden="true" />
        <span className="flex-1">Elegir de mi despensa</span>
        <span aria-hidden="true">{open ? '−' : '+'}</span>
      </button>
      {open && (
        <div className="grid gap-3 border-t border-bistro-border pt-3">
          <p className="text-xs text-bistro-text-secondary">
            Elegí ingredientes para orientar la receta. No se reserva ni descuenta stock. Revisá
            cantidades, fechas y restricciones antes de cocinar.
          </p>
          {error ? (
            <div role="alert" className="text-sm">
              <p>No pudimos consultar tu despensa.</p>
              <button
                type="button"
                disabled={disabled}
                onClick={refresh}
                className="min-h-11 font-semibold underline"
              >
                Reintentar
              </button>
            </div>
          ) : rows === null ? (
            <p role="status" className="text-sm">
              Consultando tu despensa…
            </p>
          ) : (
            <>
              <label className="grid gap-1 text-sm font-semibold">
                Buscar en mi despensa
                <span className="relative">
                  <Search size={17} aria-hidden="true" className="absolute left-3 top-3.5" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setLimit(8);
                    }}
                    disabled={disabled}
                    className="min-h-11 w-full rounded-lg border border-bistro-border pl-9 pr-2 text-base"
                  />
                </span>
              </label>
              <p role="status" className="text-xs text-bistro-text-secondary">
                {filtered.length} ingredientes · {lines.length} de 30 seleccionados o escritos
              </p>
              {filtered.length === 0 ? (
                <p className="text-sm">
                  {choices.length
                    ? 'No encontramos coincidencias.'
                    : 'No hay ingredientes registrados para sugerir.'}
                </p>
              ) : (
                <ul className="grid gap-1">
                  {filtered.slice(0, limit).map((choice) => (
                    <li key={choice.key}>
                      <button
                        type="button"
                        aria-label={choice.name}
                        aria-pressed={selected.has(choice.key)}
                        disabled={disabled || (!selected.has(choice.key) && lines.length >= 30)}
                        onClick={() => onChange(togglePantryIngredient(value, choice.name))}
                        className="flex min-h-12 w-full items-center gap-2 rounded-lg border border-bistro-border px-2 py-2 text-left disabled:opacity-50"
                      >
                        <span className="min-w-0 flex-1">
                          <strong className="block break-words text-sm">{choice.name}</strong>
                          <span className="block text-xs text-bistro-text-secondary">
                            {choice.quantity}
                            {choice.needsReview ? ' · Revisar cantidad o fecha' : ''}
                            {choice.soon ? ' · Próximo a vencer' : ''}
                          </span>
                        </span>
                        {selected.has(choice.key) ? (
                          <Check size={19} aria-hidden="true" />
                        ) : (
                          <Plus size={19} aria-hidden="true" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {filtered.length > limit && (
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setLimit((n) => n + 8)}
                  className="min-h-11 font-semibold text-bistro-action-primary"
                >
                  Ver más ingredientes
                </button>
              )}
            </>
          )}
          <Link
            href="/recipes/inventory"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-bistro-action-primary underline"
          >
            Gestionar mi despensa
          </Link>
        </div>
      )}
    </section>
  );
}
