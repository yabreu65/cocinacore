'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, ChevronRight, ChartColumn, Package, Sprout, Tags, TrendingDown, Wallet } from 'lucide-react';
import { safeFetch } from '@/lib/api';
import type { HouseholdBudget } from '@/lib/inventory/budget-settings';
import {
  compareBudget,
  hasIncompleteBudgetSpend,
  currentBudgetPeriods,
  type BudgetSpend,
} from '@/lib/inventory/household-budget';
import {
  recentMonths,
  subtractRecordedSpend,
  type HouseholdSpend,
  type RecordedSpend,
} from '@/lib/inventory/household-spend';
import type { MonthlyPurchaseSpend } from '@/lib/inventory/monthly-purchase-spend';
import type { SavingsIndicators } from '@/lib/inventory/savings-indicators';
import type { ReplenishmentSuggestion } from '@/lib/inventory/replenishment';

export const economyTools = [
  { id: 'budget', title: 'Presupuesto familiar', description: 'Define tus límites semanales, de 14 días y mensuales.', icon: Wallet },
  { id: 'spend', title: 'Gastos mensuales de la familia', description: 'Consulta lo que has pagado en alimentos.', icon: ChartColumn },
  { id: 'prices', title: 'Historial de precios', description: 'Compara el precio de un producto.', icon: Tags },
  { id: 'savings', title: 'Indicadores de ahorro familiar', description: 'Compara los últimos dos meses completos.', icon: TrendingDown },
  { id: 'restock', title: 'Sugerencias de reposición', description: 'Descubre qué falta en tu despensa.', icon: Package },
  { id: 'seasonal', title: 'Alimentos de temporada', description: 'Elegí frutas y verduras para tu lista.', icon: Sprout },
] as const;
export type EconomyTool = (typeof economyTools)[number]['id'];
export type EconomyHistoryPoint = {
  month: string;
  food: RecordedSpend;
  household: RecordedSpend;
};

export type Overview = {
  budget: HouseholdBudget | null;
  spend: BudgetSpend | null;
  household?: HouseholdSpend | null;
  total?: MonthlyPurchaseSpend | null;
  history?: EconomyHistoryPoint[] | null;
  savings: SavingsIndicators | null;
  restock: ReplenishmentSuggestion[] | null;
};
const HISTORY_MONTHS = 3;

async function read<T>(url: string, signal: AbortSignal): Promise<T | null> {
  try {
    const r = await safeFetch<T>(url, { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]) });
    return r.ok ? r.data : null;
  } catch { return null; }
}
export function useEconomyOverview(enabled: boolean, refreshKey: unknown, revision: number) {
  const [data, setData] = useState<Overview | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const signal = controller.signal;
    async function load() {
      const budget = await read<HouseholdBudget>('/api/shopping-list/budget', signal);
      if (signal.aborted) return;
      const timeZone = budget?.settings?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
      const params = new URLSearchParams({ timeZone });
      const currentMonth = currentBudgetPeriods(timeZone)?.month.start.slice(0, 7) ?? new Date().toISOString().slice(0, 7);
      const currentMonthParams = new URLSearchParams({ month: currentMonth, timeZone });
      const months = recentMonths(timeZone, HISTORY_MONTHS) ?? [];
      const pastMonths = months.filter((period) => period.month !== currentMonth);
      const [spend, household, total, savings, restock, historyRows] = await Promise.all([
        read<BudgetSpend>('/api/shopping-list/budget-spend?' + params, signal),
        read<HouseholdSpend>('/api/shopping-list/household-spend?' + params, signal),
        read<MonthlyPurchaseSpend>('/api/shopping-list/monthly-spend?' + currentMonthParams, signal),
        read<SavingsIndicators>('/api/shopping-list/savings?' + params, signal),
        read<{ items: ReplenishmentSuggestion[] }>('/api/shopping-list/replenishment?' + params, signal),
        Promise.all(
          pastMonths.map(async (period) => {
            const query = new URLSearchParams({ month: period.month, timeZone });
            const [generalMonth, householdMonth] = await Promise.all([
              read<MonthlyPurchaseSpend>('/api/shopping-list/monthly-spend?' + query, signal),
              read<MonthlyPurchaseSpend>('/api/shopping-list/household-spend?' + query, signal),
            ]);
            if (!generalMonth || !householdMonth) return null;
            return {
              month: period.month,
              food: subtractRecordedSpend(generalMonth, householdMonth),
              household: householdMonth,
            } satisfies EconomyHistoryPoint;
          })
        ),
      ]);
      const history: EconomyHistoryPoint[] = [];
      if (household && total && months.some((period) => period.month === currentMonth)) {
        history.push({
          month: currentMonth,
          food: spend?.monthlySpend ?? subtractRecordedSpend(total, household.monthlySpend),
          household: household.monthlySpend,
        });
      }
      for (const point of historyRows) if (point) history.push(point);
      if (!signal.aborted)
        setData({ budget, spend, household, total, history, savings, restock: restock?.items ?? null });
    }
    void load();
    return () => controller.abort();
  }, [enabled, refreshKey, revision]);
  return data;
}
function money(currency: string, amount: string) {
  return currency + ' ' + Number(amount).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
function spendValue(spend: RecordedSpend | null | undefined): string {
  if (!spend) return 'No disponible';
  const value = spend.subtotals.map(t => money(t.currency, t.amount)).join(' · ');
  return value || (spend.total === 0 ? 'Sin compras' : 'Sin importes');
}
function spendText(spend: RecordedSpend | null | undefined): { value: string; note: string } {
  if (!spend) return { value: 'No disponible', note: 'Entra para volver a consultar' };
  return { value: spendValue(spend), note: spend.covered + ' de ' + spend.total + ' compras con importe' };
}
export function availableFoodBudget(data: Overview | null): { value: string; note: string } {
  if (!data) return { value: 'Consultando…', note: 'Datos de tu familia' };
  if (!data.budget) return { value: 'No disponible', note: 'Entra para volver a consultar' };
  const settings = data.budget.settings;
  if (!settings) return { value: 'Sin definir', note: 'Configura tu presupuesto' };
  if (!data.spend) return { value: 'No disponible', note: 'Entra para volver a consultar' };
  const candidates = [
    settings.monthly !== null
      ? { label: 'mensual', amount: settings.monthly, spend: data.spend.monthlySpend }
      : null,
    settings.weekly !== null
      ? { label: 'semanal', amount: settings.weekly, spend: data.spend.weeklySpend }
      : null,
    settings.fortnight != null && data.spend.fortnightSpend
      ? { label: 'de 14 días', amount: settings.fortnight, spend: data.spend.fortnightSpend }
      : null,
  ].filter(
    (candidate): candidate is { label: string; amount: string; spend: RecordedSpend } =>
      candidate !== null
  );
  const chosen = candidates[0];
  if (!chosen) return { value: 'Sin definir', note: 'Configura tu presupuesto' };
  const comparison = compareBudget(chosen.amount, settings.currency, chosen.spend);
  if (!comparison) return { value: 'No disponible', note: 'Revisá el límite y la moneda' };
  if (hasIncompleteBudgetSpend(comparison)) {
    return {
      value: 'Por confirmar',
      note: comparison.exceeded
        ? 'El gasto conocido supera el límite · hay importes pendientes de comparar'
        : 'Hay compras sin importe o en otra moneda · presupuesto ' + chosen.label,
    };
  }
  return {
    value: money(settings.currency, comparison.remaining.replace(/^-/, '')),
    note: comparison.exceeded
      ? 'Presupuesto ' + chosen.label + ' excedido'
      : chosen.spend.total === 0
        ? 'Sin compras registradas · presupuesto ' + chosen.label
        : 'Disponible según compras registradas · presupuesto ' + chosen.label,
  };
}
export function overviewText(data: Overview | null, id: EconomyTool): { value: string; note: string } {
  if (id === 'seasonal') return { value: 'Ver sugerencias', note: 'Calendario de Argentina' };
  if (id === 'prices') return { value: 'Buscar producto', note: 'Precios realmente pagados' };
  if (!data) return { value: 'Consultando…', note: 'Datos de tu familia' };
  if (id === 'budget') {
    if (!data.budget) return { value: 'No disponible', note: 'Entra para volver a consultar' };
    const b = data.budget.settings;
    return b?.weekly != null ? { value: money(b.currency, b.weekly), note: 'Límite semanal' }
      : b?.fortnight != null ? { value: money(b.currency, b.fortnight), note: 'Límite de 14 días' }
      : b?.monthly != null ? { value: money(b.currency, b.monthly), note: 'Límite mensual' }
      : { value: 'Sin definir', note: 'Configura tu presupuesto' };
  }
  if (id === 'spend') return spendText(data.spend?.monthlySpend);
  if (id === 'savings') {
    if (!data.savings) return { value: 'No disponible', note: 'Entra para volver a consultar' };
    const lines = data.savings.comparisons;
    const known = lines.filter(t => t.difference !== null);
    if (known.length !== 1 || lines.length !== 1) return { value: known.length > 0 ? 'Ver comparación' : 'Sin comparación concluyente', note: 'Dos meses completos · por moneda' };
    const line = known[0];
    const n = Number(line.difference);
    return { value: money(line.currency, String(Math.abs(n))), note: n < 0 ? 'Menor gasto registrado' : n > 0 ? 'Mayor gasto registrado' : 'Sin variación' };
  }
  if (!data.restock) return { value: 'No disponible', note: 'Entra para volver a consultar' };
  const count = data.restock.filter(t => t.status === 'buy').length;
  const review = data.restock.filter(t => t.status === 'review').length;
  return { value: count === 1 ? '1 producto' : count + ' productos', note: review ? review + ' por revisar · según mínimos' : 'Por reponer según tus mínimos' };
}
function EconomySpendSnapshot({ data }: { data: Overview | null }) {
  const loading = { value: 'Consultando…', note: 'Datos de tu familia' };
  const food = data ? spendText(data.spend?.monthlySpend) : loading;
  const household = data ? spendText(data.household?.monthlySpend) : loading;
  const total = data
    ? data.total
      ? spendText(data.total)
      : { value: 'No disponible', note: 'Entra para volver a consultar' }
    : loading;
  const available = availableFoodBudget(data);
  const history = data?.history ?? [];
  return (
    <section aria-label="Resumen de gastos del supermercado" className="grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm">
      <div>
        <h3 className="font-bistro-heading text-xl font-semibold">Gastos del supermercado</h3>
        <p className="text-sm text-bistro-text-secondary">Alimentación, productos del hogar y total del mes.</p>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2">
        <div>
          <dt className="text-xs text-bistro-text-secondary">Alimentación</dt>
          <dd className="break-words text-lg font-semibold">{food.value}</dd>
          <dd className="text-xs text-bistro-text-secondary">{food.note}</dd>
        </div>
        <div>
          <dt className="text-xs text-bistro-text-secondary">Productos del hogar</dt>
          <dd className="break-words text-lg font-semibold">{household.value}</dd>
          <dd className="text-xs text-bistro-text-secondary">{household.note}</dd>
        </div>
        <div>
          <dt className="text-xs text-bistro-text-secondary">Total supermercado</dt>
          <dd className="break-words text-lg font-semibold">{total.value}</dd>
          <dd className="text-xs text-bistro-text-secondary">{total.note}</dd>
        </div>
        <div>
          <dt className="text-xs text-bistro-text-secondary">Saldo del presupuesto alimenticio</dt>
          <dd className="break-words text-lg font-semibold">{available.value}</dd>
          <dd className="text-xs text-bistro-text-secondary">{available.note}</dd>
        </div>
      </dl>
      <div>
        <h4 className="font-semibold">Evolución histórica</h4>
        {history.length === 0 ? (
          <p className="text-sm text-bistro-text-secondary">Sin historial disponible.</p>
        ) : (
          <ul className="mt-2 grid gap-2">
            {history.map((point) => (
              <li key={point.month} className="grid gap-1 rounded-xl border border-bistro-border p-3 text-sm sm:grid-cols-3">
                <strong>{point.month}</strong>
                <span className="break-words">Alimentación: {spendValue(point.food)}</span>
                <span className="break-words">Productos del hogar: {spendValue(point.household)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function EconomyOverview({ data, onOpen, compact = false, disabled = false }: {
  data: Overview | null;
  onOpen: (id?: EconomyTool) => void;
  compact?: boolean;
  disabled?: boolean;
}) {
  if (compact) return (
    <button type="button" disabled={disabled} onClick={() => onOpen()} className="mb-5 w-full rounded-2xl border border-bistro-border bg-bistro-surface-warm p-4 text-left disabled:opacity-60">
      <span className="flex items-center justify-between gap-2 font-semibold text-bistro-text-primary">Tu economía de un vistazo <ArrowRight size={20} aria-hidden="true" /></span>
      <span className="mt-3 grid grid-cols-2 gap-3">
        {(['budget','spend'] as const).map(id => { const item = overviewText(data,id); return <span key={id} className="min-w-0"><span className="block text-xs text-bistro-text-secondary">{id === 'budget' ? 'Presupuesto familiar' : 'Gastos del mes'}</span><strong className="block break-words text-base">{item.value}</strong><span className="block text-xs text-bistro-text-secondary">{item.note}</span></span>; })}
      </span>
      {data && (
        <span className="mt-3 grid grid-cols-2 gap-3 text-xs text-bistro-text-secondary">
          <span className="min-w-0">Productos del hogar: <strong className="block break-words text-sm text-bistro-text-primary">{spendValue(data.household?.monthlySpend)}</strong></span>
          <span className="min-w-0">Total supermercado: <strong className="block break-words text-sm text-bistro-text-primary">{spendValue(data.total)}</strong></span>
        </span>
      )}
      <span className="mt-3 flex items-center gap-2 text-sm text-bistro-text-secondary"><Package size={17} aria-hidden="true" /> {overviewText(data,'restock').value} · {overviewText(data,'restock').note}</span>
      <span className="mt-3 block text-sm font-semibold text-bistro-action-primary">Ver economía familiar</span>
    </button>
  );
  return <section aria-label="Herramientas de economía familiar" className="grid gap-3">
    <div><h2 className="font-bistro-heading text-2xl font-semibold">Tu economía familiar</h2><p className="mt-1 text-sm text-bistro-text-secondary">Organiza tus gastos y aprovecha lo que tienes.</p></div>
    <EconomySpendSnapshot data={data} />
    <div className="grid gap-3 sm:grid-cols-2">
      {economyTools.map(({id,title,description,icon:Icon}) => {
        const item=overviewText(data,id);
        return <button key={id} type="button" disabled={disabled} onClick={() => onOpen(id)} className="grid min-w-0 gap-3 rounded-2xl border border-bistro-border bg-white p-4 text-left shadow-sm hover:border-bistro-action-secondary focus-visible:outline-2 focus-visible:outline-bistro-action-primary disabled:opacity-60">
          <span className="flex items-start gap-3"><span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-bistro-surface-warm text-bistro-action-primary"><Icon size={23} aria-hidden="true" /></span><span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span><span className="mt-1 block text-xs text-bistro-text-secondary">{description}</span></span><ChevronRight size={20} aria-hidden="true" className="shrink-0 text-bistro-action-primary" /></span>
          <span><strong className="block break-words font-bistro-heading text-xl">{item.value}</strong><span className="block text-xs text-bistro-text-secondary">{item.note}</span></span>
        </button>;
      })}
    </div>
  </section>;
}
