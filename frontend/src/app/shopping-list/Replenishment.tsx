'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import Link from 'next/link';
import { safeFetch } from '@/lib/api';
import type { ReplenishmentSuggestion } from '@/lib/inventory/replenishment';
import type { ShoppingItem } from './ShoppingTransferControls';

export default function Replenishment({
  onAdded,
  disabled,
  onBusyChange,
  timeZone,
}: {
  onAdded: (item: ShoppingItem) => void;
  onBusyChange: (busy: boolean) => void;
  timeZone?: string;
  disabled: boolean;
}) {
  const [items, setItems] = useState<ReplenishmentSuggestion[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const endpoint = () =>
    '/api/shopping-list/replenishment?' +
    new URLSearchParams({ timeZone: timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone });
  async function load() {
    if (lock.current || disabled) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    setItems(null);
    try {
      const result = await safeFetch<{ items: ReplenishmentSuggestion[] }>(endpoint(), {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!result.ok) throw new Error(result.error);
      setItems(result.data.items);
    } catch {
      setError('No se pudo consultar la reposición.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function add(candidate: ReplenishmentSuggestion) {
    if (lock.current || disabled || candidate.status !== 'buy') return;
    lock.current = true;
    onBusyChange(true);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await safeFetch<{ item: ShoppingItem }>(endpoint(), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          key: candidate.key,
          quantity: candidate.quantity,
          unit: candidate.unit,
        }),
      });
      if (!result.ok) throw new Error(result.error);
      onAdded(result.data.item);
      setItems(
        (current) =>
          current?.map((row) =>
            row.key === candidate.key
              ? { ...row, status: 'listed', reason: 'Agregado a tu lista de compras.' }
              : row
          ) ?? null
      );
      setMessage(candidate.name + ' agregado a la lista.');
    } catch {
      setItems(null);
      setError('No se pudo confirmar. Volvé a consultar la reposición antes de reintentar.');
    } finally {
      lock.current = false;
      onBusyChange(false);
      setBusy(false);
    }
  }
  const initialLoad = useEffectEvent(() => { void load(); });
  useEffect(() => {
    const timer = window.setTimeout(() => initialLoad(), 0);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <section className="min-w-0 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-5">
      <h2 className="mb-4 font-bistro-heading text-2xl font-semibold text-bistro-text-primary">
        Sugerencias de reposición
      </h2>
      <div className="grid gap-3">
        <p className="text-sm text-bistro-text-secondary">
          Reponé solo lo necesario para alcanzar los mínimos de tu despensa. No se registra ninguna
          compra hasta que la confirmes en el supermercado.
        </p>
        <button
          type="button"
          disabled={busy || disabled}
          onClick={() => void load()}
          className="min-h-11 rounded-xl border border-bistro-border px-3 font-semibold text-bistro-action-primary"
        >
          {busy ? 'Consultando…' : 'Revisar qué falta reponer'}
        </button>
        {error && (
          <p role="alert" className="text-sm text-bistro-danger">
            {error}
          </p>
        )}
        {message && (
          <p role="status" className="text-sm font-semibold">
            {message}
          </p>
        )}
        {items && (
          <div className="grid gap-2">
            {items.length === 0 && (
              <p>No hay sugerencias con los mínimos y existencias registrados.</p>
            )}
            {items.map((item) => (
              <section
                key={item.key}
                className="grid gap-1 rounded-xl border border-bistro-border p-3 text-sm"
              >
                <h3 className="break-words font-semibold">{item.name}</h3>
                <p>{item.reason}</p>
                {item.quantity !== null && (
                  <p className="break-words">
                    Disponible: {item.available} {item.unit} · Mínimo: {item.minimum} {item.unit} ·
                    Reponer:{' '}
                    <strong>
                      {item.quantity} {item.unit}
                    </strong>
                  </p>
                )}
                {item.status === 'buy' && (
                  <button
                    type="button"
                    disabled={busy || disabled}
                    onClick={() => void add(item)}
                    className="min-h-11 rounded-xl bg-bistro-action-primary px-3 font-semibold text-white disabled:opacity-60"
                  >
                    Agregar {item.name} a compras
                  </button>
                )}
              </section>
            ))}
          </div>
        )}
        <p className="text-sm">
          <Link href="/recipes/inventory" className="font-semibold underline">
            Revisar mínimos de mi despensa
          </Link>{' '}
          ·{' '}
          <Link href="/meal-planner" className="font-semibold underline">
            Ver faltantes del menú
          </Link>
        </p>
      </div>
    </section>
  );
}
