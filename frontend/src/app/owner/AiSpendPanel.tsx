'use client';

import { useCallback, useEffect, useState } from 'react';

/**
 * PC04.1 — AI budget console for the platform owner. Renders inside the
 * existing owner panel (OpenAIUsagePanel section) with the approved bistro
 * design tokens, mobile-first. Amounts are US$; the backend stores integer
 * micro-USD.
 */
interface AiSpendConsoleData {
  periodMonth: string;
  enabled: boolean;
  monthlyBudgetUsd: number | null;
  defaultHouseholdLimitUsd: number | null;
  settledUsd: number;
  reservedUsd: number;
  availableUsd: number | null;
  usedPercent: number | null;
  alerts: Array<{ level: 'warning' | 'exceeded'; threshold: 70 | 90 | 100 }>;
  households: Array<{ tenant_id: string; usd: string | null; requests: number }>;
  byModel: Array<{ requested_model: string; requests: number; usd: string | null }>;
  byFeature: Array<{ feature: string; requests: number; usd: string | null }>;
  rejections: number;
  monthHistory: Array<{ period_month: string; settled_usd: string | null }>;
}

const usd = (value: number | null, fallback = 'No disponible'): string =>
  value === null ? fallback : `US$ ${value.toFixed(4)}`;

function BudgetCard({ label, value, tone }: { label: string; value: string; tone?: 'ok' | 'warning' | 'danger' }) {
  const color = tone === 'danger' ? 'text-bistro-danger' : tone === 'warning' ? 'text-bistro-warning' : 'text-bistro-text-primary';
  return (
    <div className="min-w-0 rounded-xl border border-bistro-border p-3">
      <p className="text-xs text-bistro-text-secondary">{label}</p>
      <p className={`font-bistro-heading text-lg ${color} break-words`}>{value}</p>
    </div>
  );
}

export default function AiSpendPanel() {
  const [data, setData] = useState<AiSpendConsoleData | null>(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [budgetInput, setBudgetInput] = useState('');
  const [limitInput, setLimitInput] = useState('');
  const [limitTenant, setLimitTenant] = useState('');

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/owner/ai-spend', { cache: 'no-store' });
      if (!response.ok) throw new Error(String(response.status));
      setData((await response.json()) as AiSpendConsoleData);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const act = useCallback(
    async (payload: Record<string, unknown>) => {
      setBusy(true);
      setMessage('');
      try {
        const response = await fetch('/api/owner/ai-spend', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (!response.ok) throw new Error(String(response.status));
        if (response.ok) {
          const body = (await response.json()) as unknown;
          if (body && typeof body === 'object' && 'periodMonth' in body) setData(body as AiSpendConsoleData);
          else await refresh();
          setMessage('Cambios guardados correctamente.');
          window.dispatchEvent(new Event('cocinacore-budget-updated'));
        }
      } catch {
        setMessage('No se pudieron guardar los cambios. Intentá nuevamente.');
      } finally {
        setBusy(false);
      }
    },
    [refresh],
  );

  if (error) {
    return (
      <section aria-labelledby="ai-spend-title" className="grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-6">
        <h3 id="ai-spend-title" className="font-bistro-heading text-lg text-bistro-text-primary">Presupuesto de IA</h3>
        <p role="alert" className="text-sm text-bistro-text-secondary">Consulta no disponible.</p>
      </section>
    );
  }

  return (
    <section aria-labelledby="ai-spend-title" className="grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-6">
      <h3 id="ai-spend-title" className="font-bistro-heading text-lg text-bistro-text-primary">Presupuesto de IA</h3>
      {!data ? (
        <p role="status" className="text-sm text-bistro-text-secondary">Consultando…</p>
      ) : (
        <>
          <div className="grid gap-2 sm:grid-cols-3">
            <BudgetCard label="Presupuesto mensual" value={usd(data.monthlyBudgetUsd)} />
            <BudgetCard label="Consumo confirmado" value={usd(data.settledUsd, 'US$ 0.0000')} />
            <BudgetCard label="Reservado" value={usd(data.reservedUsd, 'US$ 0.0000')} />
            <BudgetCard
              label="Disponible"
              value={usd(data.availableUsd)}
              tone={data.usedPercent !== null && data.usedPercent >= 90 ? 'danger' : data.usedPercent !== null && data.usedPercent >= 70 ? 'warning' : 'ok'}
            />
            <BudgetCard label="Utilizado" value={data.usedPercent === null ? 'No disponible' : `${data.usedPercent} %`} />
            <BudgetCard label="Solicitudes rechazadas" value={String(data.rejections)} />
          </div>

          <p role="status" className="min-h-11 rounded-lg border border-bistro-border p-3 text-sm">
            Estado: {data.enabled ? 'Control activo' : 'Control desactivado'} · Período {data.periodMonth}
          </p>

          {message && <p role="status" className="text-sm">{message}</p>}
          {data.alerts.map((alert) => (
            <p key={alert.threshold} role="status" className="rounded-lg border border-bistro-warning p-3 text-sm">
              {alert.level === 'exceeded' ? 'Presupuesto alcanzado' : `Aviso: ${alert.threshold} % del presupuesto`} consumido este mes UTC.
            </p>
          ))}

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="grid gap-2 rounded-xl border border-bistro-border p-3">
              <label htmlFor="ai-spend-budget" className="text-sm text-bistro-text-secondary">Presupuesto mensual global (US$)</label>
              <div className="flex gap-2">
                <input
                  id="ai-spend-budget"
                  className="min-h-11 min-w-0 flex-1 rounded border border-bistro-border p-2 text-sm"
                  value={budgetInput}
                  onChange={(event) => setBudgetInput(event.target.value)}
                  inputMode="decimal"
                  placeholder={data.monthlyBudgetUsd === null ? '5.00' : data.monthlyBudgetUsd.toFixed(2)}
                />
                <button
                  type="button"
                  disabled={busy || !/^\d{1,4}(\.\d{1,2})?$/.test(budgetInput) || Number(budgetInput) <= 0}
                  onClick={() => void act({ action: 'set_budget', monthlyBudgetUsd: Number(budgetInput) })}
                  className="min-h-11 rounded-lg bg-bistro-action-primary px-4 text-sm text-white disabled:opacity-50"
                >
                  Guardar
                </button>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void act({ action: 'set_enabled', enabled: !data.enabled })}
                className="min-h-11 rounded-lg border border-bistro-border px-4 text-left text-sm disabled:opacity-50"
              >
                {data.enabled ? 'Desactivar el control' : 'Activar el control'}
              </button>
            </div>
            <div className="grid gap-2 rounded-xl border border-bistro-border p-3">
              <label htmlFor="ai-spend-limit-tenant" className="text-sm text-bistro-text-secondary">Límite por hogar (opcional)</label>
              <input
                id="ai-spend-limit-tenant"
                className="min-h-11 rounded border border-bistro-border p-2 text-sm"
                value={limitTenant}
                onChange={(event) => setLimitTenant(event.target.value)}
                placeholder="ID del hogar"
              />
              <div className="flex gap-2">
                <input
                  className="min-h-11 min-w-0 flex-1 rounded border border-bistro-border p-2 text-sm"
                  value={limitInput}
                  onChange={(event) => setLimitInput(event.target.value)}
                  inputMode="decimal"
                  placeholder="US$"
                />
                <button
                  type="button"
                  disabled={busy || !limitTenant || !/^\d{1,4}(\.\d{1,2})?$/.test(limitInput) || Number(limitInput) <= 0}
                  onClick={() => void act({ action: 'set_household_limit', tenantId: limitTenant.trim(), limitUsd: Number(limitInput) })}
                  className="min-h-11 rounded-lg bg-bistro-action-primary px-4 text-sm text-white disabled:opacity-50"
                >
                  Fijar
                </button>
              </div>
              <p className="text-xs text-bistro-text-secondary">Por defecto sin límite por hogar: solo el presupuesto global.</p>
            </div>
          </div>

          <div className="grid gap-2">
            <h4 className="font-bistro-heading text-sm text-bistro-text-primary">Consumo por hogar</h4>
            {data.households.length === 0 ? (
              <p className="text-sm text-bistro-text-secondary">Sin consumo registrado este mes.</p>
            ) : (
              <ul className="grid gap-2">
                {data.households.map((household) => (
                  <li key={household.tenant_id} className="rounded border border-bistro-border p-3 text-sm break-words">
                    <p className="font-semibold">Familia {household.tenant_id.slice(0, 8)}…</p>
                    <p>{household.usd === null ? 'Sin tarifa' : `US$ ${household.usd}`} · {household.requests} solicitudes</p>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div className="min-w-0">
              <h4 className="font-bistro-heading text-sm text-bistro-text-primary">Por modelo</h4>
              <ul className="grid gap-1 text-sm">
                {data.byModel.map((model) => (
                  <li key={model.requested_model} className="break-words">{model.requested_model} · {model.requests} · {model.usd === null ? 's/tarifa' : `US$ ${model.usd}`}</li>
                ))}
              </ul>
            </div>
            <div className="min-w-0">
              <h4 className="font-bistro-heading text-sm text-bistro-text-primary">Por funcionalidad</h4>
              <ul className="grid gap-1 text-sm">
                {data.byFeature.map((feature) => (
                  <li key={feature.feature} className="break-words">{feature.feature} · {feature.requests} · {feature.usd === null ? 's/tarifa' : `US$ ${feature.usd}`}</li>
                ))}
              </ul>
            </div>
          </div>

          {data.monthHistory.length > 0 && (
            <div>
              <h4 className="font-bistro-heading text-sm text-bistro-text-primary">Historial mensual</h4>
              <ul className="grid gap-1 text-sm">
                {data.monthHistory.map((month) => (
                  <li key={month.period_month}>{month.period_month} · US$ {(Number(month.settled_usd ?? '0') / 1_000_000).toFixed(4)}</li>
                ))}
              </ul>
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={() => void act({ action: 'sweep' })}
            className="min-h-11 rounded-lg border border-bistro-border px-4 text-left text-sm disabled:opacity-50"
          >
            Liberar reservas abandonadas
          </button>
        </>
      )}
    </section>
  );
}
