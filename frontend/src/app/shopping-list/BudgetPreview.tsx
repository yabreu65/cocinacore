'use client';

import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { parseBudgetSettings, type HouseholdBudget } from '@/lib/inventory/budget-settings';
import { safeFetch } from '@/lib/api';
import SmartMeasureBudgetCalculator from './SmartMeasureBudgetCalculator';
import { compareBudget, hasIncompleteBudgetSpend, type BudgetSpend } from '@/lib/inventory/household-budget';
import {
  INVENTORY_CURRENCIES,
  isInventoryCurrency,
  type InventoryCurrency,
} from '@/lib/inventory/inventory-price';

export function PeriodBudget({
  title,
  period,
  amount,
  onAmount,
  currency,
  spend,
  disabled,
}: {
  title: string;
  period: { start: string; end: string } | null;
  amount: string;
  onAmount: (amount: string) => void;
  currency: InventoryCurrency | '';
  spend: BudgetSpend['weeklySpend'] | undefined;
  disabled: boolean;
}) {
  const comparison =
    currency && spend && amount.trim() ? compareBudget(amount, currency, spend) : null;
  return (
    <section className="grid min-w-0 gap-2 rounded-xl border border-bistro-border p-3">
      <h3 className="font-semibold">{title}</h3>
      {period && (
        <p className="text-sm text-bistro-text-secondary">
          Desde {period.start} hasta antes del {period.end}
        </p>
      )}
      <label className="grid gap-1 text-sm font-semibold">
        {title} — límite
        <input
          disabled={disabled}
          inputMode="decimal"
          maxLength={12}
          value={amount}
          onChange={(event) => onAmount(event.target.value)}
          placeholder="Sin definir"
          className="min-h-11 w-full min-w-0 rounded-xl border border-bistro-border px-3 text-base"
        />
      </label>
      {currency && spend && amount.trim() && !comparison && (
        <p role="alert" className="text-sm text-bistro-danger">
          Ingresá un importe válido y no negativo para esta moneda.
        </p>
      )}
      {comparison && (
        <div role="status" className="grid gap-1 text-sm">
          <p className="break-words">
            Gasto registrado:{' '}
            <strong>
              {spend?.subtotals.some((line) => line.currency === currency) || !hasIncompleteBudgetSpend(comparison)
                ? currency + ' ' + comparison.spent
                : 'Sin importes en ' + currency}
            </strong>
          </p>
          <p className="break-words font-semibold">
            {comparison.exceeded
              ? 'Exceso conocido: ' + currency + ' ' + comparison.remaining.replace(/^-/, '')
              : hasIncompleteBudgetSpend(comparison)
                ? 'Saldo por confirmar'
                : 'Saldo según compras registradas: ' + currency + ' ' + comparison.remaining}
          </p>
          <p className="text-bistro-text-secondary">
            {comparison.unknownCount} compras sin importe;{' '}
            {comparison.otherCurrencies.length > 0
              ? 'también hay importes en otras monedas que no se descuentan.'
              : 'no se incluyen gastos sin registrar.'}
          </p>
          {comparison.otherCurrencies.map((line) => (
            <p key={line.currency} className="break-words text-bistro-text-secondary">
              {line.currency} {line.amount} (fuera de este presupuesto)
            </p>
          ))}
        </div>
      )}
    </section>
  );
}

export default function BudgetPreview({ onSaved, onBusyChange }: { onSaved: () => void; onBusyChange: (busy: boolean) => void }) {
  const [currency, setCurrency] = useState<InventoryCurrency | ''>('');
  const [week, setWeek] = useState('');
  const [month, setMonth] = useState('');
  const [fortnight, setFortnight] = useState('');
  const [fortnightStart, setFortnightStart] = useState('');
  const [savedFortnightStart, setSavedFortnightStart] = useState('');
  const [timeZone, setTimeZone] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [canManage, setCanManage] = useState(false);
  const [message, setMessage] = useState('');
  const [spend, setSpend] = useState<BudgetSpend | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function refreshSpend(zone: string) {
    setSpend(null);
    const params = new URLSearchParams({ timeZone: zone });
    const response = await safeFetch<BudgetSpend>(`/api/shopping-list/budget-spend?${params}`, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(response.error);
    setSpend(response.data);
  }

  async function load() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setMessage('');
    setLoaded(false);
    setSpend(null);
    try {
      const result = await safeFetch<HouseholdBudget>('/api/shopping-list/budget', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!result.ok) throw new Error(result.error);
      const settings = result.data.settings;
      const zone = settings?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
      setCurrency(settings?.currency ?? '');
      setWeek(settings?.weekly ?? '');
      setMonth(settings?.monthly ?? '');
      setFortnight(settings?.fortnight ?? '');
      setFortnightStart(settings?.fortnightStart ?? '');
      setSavedFortnightStart(settings?.fortnightStart ?? '');
      setTimeZone(zone);
      setCanManage(result.data.canManage);
      setLoaded(true);
      await refreshSpend(zone);
    } catch {
      setError('No se pudo consultar el presupuesto o sus gastos. Intentá nuevamente.');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  }

  async function save() {
    if (lock.current || !loaded || !canManage) return;
    const settings = parseBudgetSettings({
      currency,
      weekly: week.trim() || null,
      monthly: month.trim() || null,
      fortnight: fortnight.trim() || null,
      fortnightStart: fortnightStart || null,
      timeZone,
    });
    if (!settings) {
      setError('Revisá los importes y la moneda. Para el presupuesto de 14 días, completá tanto el importe como la fecha de inicio.');
      return;
    }
    lock.current = true;
    onBusyChange(true);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await safeFetch<HouseholdBudget>('/api/shopping-list/budget', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(settings),
      });
      if (!result.ok || !result.data.settings) throw new Error('Save failed');
      const saved = result.data.settings;
      setCurrency(saved.currency);
      setWeek(saved.weekly ?? '');
      setMonth(saved.monthly ?? '');
      setFortnight(saved.fortnight ?? '');
      setFortnightStart(saved.fortnightStart ?? '');
      setSavedFortnightStart(saved.fortnightStart ?? '');
      setTimeZone(saved.timeZone);
      setCanManage(result.data.canManage);
      setMessage('Presupuesto guardado para toda la familia.');
      onSaved();
      try {
        await refreshSpend(saved.timeZone);
      } catch {
        setError('El presupuesto se guardó, pero no se pudieron actualizar los gastos.');
      }
    } catch {
      setError('No se pudo guardar el presupuesto. Consultá nuevamente antes de reintentar.');
    } finally {
      setBusy(false);
      lock.current = false;
      onBusyChange(false);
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
        Presupuesto familiar
      </h2>
      <div className="grid gap-3">
        <SmartMeasureBudgetCalculator />
        <p className="text-sm text-bistro-text-secondary">
          Configurá límites semanales, de 14 días y mensuales frente a tus compras registradas. La semana
          comienza el lunes; los períodos son independientes. Guardá los cambios para compartirlos
          con tu familia.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void load()}
          className="min-h-11 rounded-xl border border-bistro-border px-3 font-semibold text-bistro-action-primary disabled:opacity-60"
        >
          {busy
            ? 'Consultando…'
            : loaded
              ? 'Recargar presupuesto y gastos'
              : 'Consultar presupuesto familiar'}
        </button>
        {loaded && (
          <>
            <p className="text-sm text-bistro-text-secondary">
              {canManage
                ? 'Los cambios se aplican al guardar.'
                : 'Solo el propietario o administrador puede editar los límites.'}
            </p>
            <label className="grid gap-1 text-sm font-semibold">
              Moneda del presupuesto
              <select
                value={currency}
                disabled={busy || !canManage}
                onChange={(event) =>
                  setCurrency(isInventoryCurrency(event.target.value) ? event.target.value : '')
                }
                className="min-h-11 rounded-xl border border-bistro-border px-3 text-base"
              >
                <option value="">Seleccioná moneda</option>
                {INVENTORY_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-semibold">
              Zona horaria familiar
              <input
                value={timeZone}
                readOnly
                disabled={busy || !canManage}
                className="min-h-11 min-w-0 rounded-xl border border-bistro-border px-3 text-sm"
              />
            </label>
            {canManage && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
                  setSpend(null);
                  setMessage('');
                }}
                className="min-h-11 text-left text-sm font-semibold text-bistro-action-primary underline"
              >
                Usar zona horaria de este dispositivo
              </button>
            )}
            {spend && spend.timeZone !== timeZone && (
              <p className="text-sm">Guardá la zona horaria para actualizar los períodos.</p>
            )}
            <div className="grid gap-3 sm:grid-cols-2">
              <PeriodBudget
                title="Presupuesto semanal"
                period={spend?.week ?? null}
                amount={week}
                onAmount={setWeek}
                currency={currency}
                spend={spend?.timeZone === timeZone ? spend?.weeklySpend : undefined}
                disabled={busy || !canManage}
              />
              <div className="grid gap-2">
                <PeriodBudget
                  title="Presupuesto de 14 días"
                  period={spend?.timeZone === timeZone && fortnightStart === savedFortnightStart ? spend.fortnight ?? null : null}
                  amount={fortnight}
                  onAmount={setFortnight}
                  currency={currency}
                  spend={spend?.timeZone === timeZone && fortnightStart === savedFortnightStart ? spend.fortnightSpend ?? undefined : undefined}
                  disabled={busy || !canManage}
                />
                <label className="grid gap-1 text-sm font-semibold">
                  Fecha de inicio del primer período
                  <input type="date" value={fortnightStart} disabled={busy || !canManage}
                    onChange={(event) => setFortnightStart(event.target.value)}
                    className="min-h-11 w-full min-w-0 rounded-xl border border-bistro-border px-3 text-base" />
                </label>
                <p className="text-sm text-bistro-text-secondary">Se renueva cada 14 días desde esta fecha. Antes de comenzar no hay período activo.</p>
                {fortnightStart !== savedFortnightStart && <p className="text-sm">Guardá para actualizar el período y sus gastos.</p>}
                {fortnightStart && fortnightStart === savedFortnightStart && spend && !spend.fortnight && <p className="text-sm">El primer período todavía no comenzó.</p>}
              </div>
              <PeriodBudget
                title="Presupuesto mensual"
                period={spend?.month ?? null}
                amount={month}
                onAmount={setMonth}
                currency={currency}
                spend={spend?.timeZone === timeZone ? spend?.monthlySpend : undefined}
                disabled={busy || !canManage}
              />
            </div>
            {canManage && (
              <button
                type="button"
                disabled={busy || !currency}
                onClick={() => void save()}
                className="min-h-11 rounded-xl bg-bistro-action-primary px-3 font-semibold text-white disabled:opacity-60"
              >
                Guardar presupuesto
              </button>
            )}
          </>
        )}
        {message && (
          <p role="status" className="text-sm font-semibold text-bistro-action-primary">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-bistro-danger">
            {error}
          </p>
        )}
        <p className="text-sm text-bistro-text-secondary">
          El saldo es una estimación basada en compras registradas, no dinero garantizado ni ahorro
          demostrado.
        </p>
      </div>
    </section>
  );
}
