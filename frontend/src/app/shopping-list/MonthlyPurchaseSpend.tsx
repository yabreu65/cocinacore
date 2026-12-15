'use client';

import { useRef, useState } from 'react';
import { safeFetch } from '@/lib/api';
import type { MonthlyPurchaseSpend as Spend } from '@/lib/inventory/monthly-purchase-spend';

export default function MonthlyPurchaseSpend() {
  const [month, setMonth] = useState('');
  const [result, setResult] = useState<Spend | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const locked = useRef(false);

  async function load() {
    if (locked.current) return;
    const now = new Date();
    const selected = month || `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    locked.current = true;
    setBusy(true);
    setMonth(selected);
    setResult(null);
    setError('');
    try {
      const params = new URLSearchParams({
        month: selected,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      const response = await safeFetch<Spend>(`/api/shopping-list/monthly-spend?${params}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!response.ok) throw new Error(response.error);
      setResult(response.data);
    } catch {
      setError('No se pudo consultar el gasto registrado. Intentá nuevamente.');
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  return (
    <details className="mb-4 rounded-xl border border-bistro-border bg-white p-3">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold text-bistro-action-primary">
        Gastos mensuales de la familia
      </summary>
      <div className="grid gap-3">
        <p className="text-sm text-bistro-text-secondary">
          Consultá los importes pagados en compras ingresadas desde la lista, aunque ya no aparezcan
          en ella.
        </p>
        <label className="grid gap-1 text-sm font-semibold">
          Mes (opcional, actual por defecto)
          <input
            type="month"
            value={month}
            min="2000-01"
            max="2099-12"
            disabled={busy}
            onChange={(event) => {
              setMonth(event.target.value);
              setResult(null);
              setError('');
            }}
            className="min-h-11 min-w-0 rounded-xl border border-bistro-border px-3 text-base"
          />
        </label>
        <button
          type="button"
          disabled={busy}
          onClick={() => void load()}
          className="min-h-11 rounded-xl bg-bistro-action-primary px-3 font-semibold text-white disabled:opacity-60"
        >
          {busy ? 'Consultando…' : 'Consultar gasto mensual'}
        </button>
        {error && (
          <p role="alert" className="text-sm text-bistro-danger">
            {error}
          </p>
        )}
        {result && (
          <div role="status" className="grid gap-2">
            <p className="text-sm font-semibold">Período: {result.month}</p>
            {result.subtotals.map((total) => (
              <p key={total.currency} className="break-words text-xl font-semibold tabular-nums">
                {total.currency} {total.amount}
              </p>
            ))}
            {result.total === 0 ? (
              <p>No hay compras registradas en este período.</p>
            ) : result.covered === 0 ? (
              <p>No hay importes confirmados en este período.</p>
            ) : null}
            <p className="text-sm text-bistro-text-secondary">
              {result.covered} de {result.total} compras físicas con importe informado. No incluye
              gastos no registrados ni compras sin precio. Las monedas no se suman entre sí.
            </p>
          </div>
        )}
      </div>
    </details>
  );
}
