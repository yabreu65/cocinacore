'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, ChevronRight, ChartColumn, Package, Sprout, Tags, TrendingDown, Wallet } from 'lucide-react';
import { safeFetch } from '@/lib/api';
import type { HouseholdBudget } from '@/lib/inventory/budget-settings';
import type { BudgetSpend } from '@/lib/inventory/household-budget';
import type { SavingsIndicators } from '@/lib/inventory/savings-indicators';
import type { ReplenishmentSuggestion } from '@/lib/inventory/replenishment';

export const economyTools = [
  { id: 'budget', title: 'Presupuesto familiar', description: 'Define tus límites semanales, de 14 días y mensuales.', icon: Wallet },
  { id: 'spend', title: 'Gastos mensuales de la familia', description: 'Consulta lo que has pagado.', icon: ChartColumn },
  { id: 'prices', title: 'Historial de precios', description: 'Compara el precio de un producto.', icon: Tags },
  { id: 'savings', title: 'Indicadores de ahorro familiar', description: 'Compara los últimos dos meses completos.', icon: TrendingDown },
  { id: 'restock', title: 'Sugerencias de reposición', description: 'Descubre qué falta en tu despensa.', icon: Package },
  { id: 'seasonal', title: 'Alimentos de temporada', description: 'Elegí frutas y verduras para tu lista.', icon: Sprout },
] as const;
export type EconomyTool = (typeof economyTools)[number]['id'];

type Overview = {
  budget: HouseholdBudget | null;
  spend: BudgetSpend | null;
  savings: SavingsIndicators | null;
  restock: ReplenishmentSuggestion[] | null;
};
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
      const [spend, savings, restock] = await Promise.all([
        read<BudgetSpend>('/api/shopping-list/budget-spend?' + params, signal),
        read<SavingsIndicators>('/api/shopping-list/savings?' + params, signal),
        read<{ items: ReplenishmentSuggestion[] }>('/api/shopping-list/replenishment?' + params, signal),
      ]);
      if (!signal.aborted) setData({ budget, spend, savings, restock: restock?.items ?? null });
    }
    void load();
    return () => controller.abort();
  }, [enabled, refreshKey, revision]);
  return data;
}
function money(currency: string, amount: string) {
  return currency + ' ' + Number(amount).toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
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
  if (id === 'spend') {
    const s = data.spend?.monthlySpend;
    if (!s) return { value: 'No disponible', note: 'Entra para volver a consultar' };
    const value = s.subtotals.map(t => money(t.currency, t.amount)).join(' · ');
    return { value: value || (s.total === 0 ? 'Sin compras' : 'Sin importes'), note: s.covered + ' de ' + s.total + ' compras con importe' };
  }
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
      <span className="mt-3 flex items-center gap-2 text-sm text-bistro-text-secondary"><Package size={17} aria-hidden="true" /> {overviewText(data,'restock').value} · {overviewText(data,'restock').note}</span>
      <span className="mt-3 block text-sm font-semibold text-bistro-action-primary">Ver economía familiar</span>
    </button>
  );
  return <section aria-label="Herramientas de economía familiar" className="grid gap-3">
    <div><h2 className="font-bistro-heading text-2xl font-semibold">Tu economía familiar</h2><p className="mt-1 text-sm text-bistro-text-secondary">Organiza tus gastos y aprovecha lo que tienes.</p></div>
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
