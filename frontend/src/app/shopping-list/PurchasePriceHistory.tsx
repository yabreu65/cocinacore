'use client';

import { useRef, useState, type FormEvent } from 'react';
import { safeFetch } from '@/lib/api';
import type { PurchasePriceHistory as History } from '@/lib/inventory/purchase-price-history';

export default function PurchasePriceHistory() {
  const [ingredient, setIngredient] = useState('');
  const [history, setHistory] = useState<History | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current || !ingredient.trim()) return;
    lock.current = true;
    setBusy(true);
    setHistory(null);
    setError('');
    try {
      const params = new URLSearchParams({ ingredient: ingredient.trim() });
      const response = await safeFetch<History>(`/api/shopping-list/price-history?${params}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(response.error);
      setHistory(response.data);
    } catch {
      setError('No se pudo consultar el historial. Intentá nuevamente.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="min-w-0 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-5">
      <h2 className="mb-4 font-bistro-heading text-2xl font-semibold text-bistro-text-primary">
        Historial de precios
      </h2>
      <form onSubmit={(event) => void load(event)} className="grid gap-3">
        <p className="text-sm text-bistro-text-secondary">
          Buscá por el nombre registrado en tus compras. Compará importes realmente pagados, no
          precios actuales del supermercado.
        </p>
        <label className="grid gap-1 text-sm font-semibold">
          Producto para consultar precios
          <input
            required
            maxLength={200}
            disabled={busy}
            value={ingredient}
            onChange={(event) => {
              setIngredient(event.target.value);
              setHistory(null);
              setError('');
            }}
            placeholder="Ej. Arroz blanco"
            className="min-h-11 min-w-0 rounded-xl border border-bistro-border px-3 text-base"
          />
        </label>
        <button
          type="submit"
          disabled={busy || !ingredient.trim()}
          className="min-h-11 rounded-xl bg-bistro-action-primary px-3 font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Consultando…' : 'Consultar precios'}
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-bistro-danger">
          {error}
        </p>
      )}
      {history && (
        <div role="status" className="mt-3 grid gap-3">
          <p className="break-words font-semibold capitalize">{history.ingredient}</p>
          {history.entries.length === 0 && <p>No hay compras registradas con ese nombre.</p>}
          {history.truncated && (
            <p className="text-sm">Se muestran las 50 compras más recientes.</p>
          )}
          {history.entries.length > 0 && (
            <ul aria-label="Compras anteriores" className="grid gap-2">
              {history.entries.map((entry) => (
                <li
                  key={entry.id}
                  className="grid min-w-0 gap-1 rounded-xl border border-bistro-border p-3 text-sm"
                >
                  <p className="text-bistro-text-secondary">
                    {new Date(entry.purchasedAt).toLocaleString('es', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}{' '}
                    · {entry.quantity} {entry.unit}
                  </p>
                  <p className="break-words font-semibold">
                    Pagado:{' '}
                    {entry.paid
                      ? `${entry.paid.currency} ${entry.paid.amount}`
                      : 'Sin precio informado'}
                  </p>
                  {entry.rate && (
                    <p className="break-words">
                      Por {entry.rate.basis}: {entry.rate.currency} {entry.rate.amount}
                    </p>
                  )}
                  {entry.rate && entry.comparison ? (
                    <p className="break-words">
                      Anterior comparable: {entry.rate.currency} {entry.comparison.previousAmount}{' '}
                      por {entry.rate.basis} ·{' '}
                      {new Date(entry.comparison.previousAt).toLocaleDateString('es')}.
                      {entry.comparison.changePercent === null
                        ? ' Variación porcentual no disponible (precio anterior cero).'
                        : ` Variación: ${Number(entry.comparison.changePercent) > 0 ? '+' : ''}${entry.comparison.changePercent}%.`}
                    </p>
                  ) : (
                    <p className="text-bistro-text-secondary">Sin comparación disponible.</p>
                  )}
                </li>
              ))}
            </ul>
          )}
          <p className="text-sm text-bistro-text-secondary">
            Solo se comparan compras anteriores del mismo nombre, moneda y unidad equivalente. No se
            identifican marcas, comercios ni tamaños de paquetes.
          </p>
        </div>
      )}
    </section>
  );
}
