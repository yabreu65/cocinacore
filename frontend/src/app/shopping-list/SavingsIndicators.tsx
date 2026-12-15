'use client';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { safeFetch } from '@/lib/api';
import type { SavingsIndicators as Indicators } from '@/lib/inventory/savings-indicators';

export default function SavingsIndicators({ timeZone }: { timeZone?: string }) {
  const [data, setData] = useState<Indicators | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  async function load() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setData(null);
    try {
      const params = new URLSearchParams({
        timeZone: timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone,
      });
      const result = await safeFetch<Indicators>(`/api/shopping-list/savings?${params}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!result.ok) throw new Error(result.error);
      setData(result.data);
    } catch {
      setError('No se pudo consultar la evolución del gasto.');
    } finally {
      lock.current = false;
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
        Indicadores de ahorro familiar
      </h2>
      <div className="grid gap-3">
        <p className="text-sm text-bistro-text-secondary">
          Compará los últimos dos meses completos. Un gasto menor no demuestra por sí solo ahorro:
          pueden haber cambiado las cantidades, precios o compras registradas.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void load()}
          className="min-h-11 rounded-xl border border-bistro-border px-3 font-semibold text-bistro-action-primary"
        >
          {busy ? 'Consultando…' : 'Comparar gastos mensuales'}
        </button>
        {error && (
          <p role="alert" className="text-sm text-bistro-danger">
            {error}
          </p>
        )}
        {data && (
          <div role="status" className="grid gap-2">
            <p className="text-sm">
              {data.previous.month}: {data.previous.covered} de {data.previous.total} compras con
              importe. {data.latest.month}: {data.latest.covered} de {data.latest.total}.
            </p>
            {data.comparisons.length === 0 && <p>Sin importes registrados para comparar.</p>}
            {data.comparisons.map((line) => (
              <section
                key={line.currency}
                className="grid gap-1 rounded-xl border border-bistro-border p-3 text-sm"
              >
                <h3 className="font-semibold">{line.currency}</h3>
                <p className="break-words">
                  {data.previous.month}: {line.prior ?? 'Sin registros'}
                </p>
                <p className="break-words">
                  {data.latest.month}: {line.current ?? 'Sin registros'}
                </p>
                {line.difference === null ? (
                  <p>Comparación no concluyente: faltan registros o precios.</p>
                ) : (
                  <>
                    <p className="break-words font-semibold">
                      {line.difference.startsWith('-')
                        ? 'Menor gasto registrado'
                        : line.difference === '0.00'
                          ? 'Sin variación'
                          : 'Mayor gasto registrado'}
                      : {line.currency} {line.difference.replace(/^-/, '')}
                      {line.percent !== null ? ` (${line.percent} %)` : ''}
                    </p>
                  </>
                )}
              </section>
            ))}
            <p className="text-sm text-bistro-text-secondary">
              Las monedas no se suman. Consultá el saldo actual en Presupuesto familiar.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
