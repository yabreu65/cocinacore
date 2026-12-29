'use client';

import { useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { safeFetch } from '@/lib/api';
import { INVENTORY_CURRENCIES, isInventoryCurrency, readInventoryPrice } from '@/lib/inventory/inventory-price';
import { INVENTORY_UNITS } from '@/lib/inventory/inventory-input';
import {
  fillMissingQuickCurrencies, initialQuickPrice, prepareQuickPrices, runQuickPriceUpdates,
  type QuickPriceDraft, type QuickPriceItem,
} from '@/lib/inventory/quick-price-entry';

type RowStatus = { kind: 'saved' | 'invalid' | 'review'; message: string };
const fieldClass = 'min-h-11 min-w-0 rounded-xl border border-bistro-border bg-white px-3 focus-visible:outline-2 focus-visible:outline-bistro-action-primary';
const searchKey = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

function currentPrice(item: QuickPriceItem): string {
  const state = readInventoryPrice(item);
  if (state.status === 'known') {
    const price = state.price;
    return price.currency + ' ' + price.amount + ' por ' + price.referenceQuantity + ' ' + price.referenceUnit;
  }
  return state.status === 'missing' ? 'Sin precio confirmado' : 'Precio anterior sin confirmar';
}

export default function QuickPriceEditor<T extends QuickPriceItem>({
  items, currency, onSaved, onReloaded, onClose,
}: {
  items: T[];
  currency: string;
  onSaved: (item: T) => void;
  onReloaded: (items: T[]) => void;
  onClose: () => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, QuickPriceDraft>>(() =>
    Object.fromEntries(items.map(item => [item.id, initialQuickPrice(item, currency)]))
  );
  const [statuses, setStatuses] = useState<Record<string, RowStatus>>({});
  const [search, setSearch] = useState('');
  const [bulkCurrency, setBulkCurrency] = useState(currency);
  const [missingOnly, setMissingOnly] = useState(false);
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const filtered = items.filter(item =>
    searchKey(item.ingredient_name).includes(searchKey(search)) &&
    (!missingOnly || readInventoryPrice(item).status !== 'known' || !!drafts[item.id]?.amount.trim())
  );
  const entered = items.filter(item => drafts[item.id]?.amount.trim()).length;

  function update(id: string, patch: Partial<QuickPriceDraft>) {
    setDrafts(previous => ({ ...previous, [id]: { ...previous[id], ...patch } }));
    setStatuses(previous => {
      if (previous[id]?.kind === 'review') return previous;
      const next = { ...previous }; delete next[id]; return next;
    });
    setMessage('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (lock.current) return;
    const prepared = prepareQuickPrices(items, drafts);
    const invalid: Record<string, RowStatus> = {};
    for (const [id, error] of Object.entries(prepared.errors)) invalid[id] = { kind: 'invalid', message: error };
    for (const job of prepared.jobs) {
      if (statuses[job.id]?.kind === 'review') invalid[job.id] = statuses[job.id];
    }
    if (Object.keys(invalid).length) {
      setStatuses(previous => ({ ...previous, ...invalid }));
      setSearch(''); setMissingOnly(false); setLimit(items.length);
      setMessage('Revisá los precios señalados antes de guardar.');
      return;
    }
    if (!prepared.jobs.length) return;
    lock.current = true; setBusy(true); setMessage('');
    let saved = 0;
    let failed = 0;
    try {
      await runQuickPriceUpdates(prepared.jobs, async job => {
        const response = await safeFetch<{ item: T }>('/api/inventory', {
          method: 'PATCH', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(job),
        });
        if (!response.ok) return response;
        if (!response.data.item || response.data.item.id !== job.id) throw new Error('Unexpected response');
        return { ok: true as const, item: response.data.item };
      }, result => {
        if (result.status === 'saved') {
          saved++;
          onSaved(result.item);
          setDrafts(previous => ({ ...previous, [result.id]: initialQuickPrice(result.item, currency) }));
          setStatuses(previous => ({ ...previous, [result.id]: { kind: 'saved', message: 'Precio guardado.' } }));
        } else {
          failed++;
          setStatuses(previous => ({ ...previous, [result.id]: { kind: result.status, message: result.message } }));
        }
      });
      setMessage(saved + ' precios guardados' + (failed ? ' · ' + failed + ' por revisar.' : '.'));
    } finally { lock.current = false; setBusy(false); }
  }

  async function reload(id: string) {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      const response = await safeFetch<{ items: T[] }>('/api/inventory', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error(response.error);
      onReloaded(response.data.items);
      const latest = response.data.items.find(item => item.id === id);
      setDrafts(previous => {
        const next = { ...previous };
        for (const item of response.data.items) {
          const draft = previous[item.id];
          if (!draft || !draft.amount.trim()) next[item.id] = initialQuickPrice(item, isInventoryCurrency(bulkCurrency) ? bulkCurrency : currency);
          else if (item.id === id) next[item.id] = { ...draft, revision: item.revision };
        }
        return next;
      });
      if (!latest) {
        setMessage('El lote ya no está disponible. Se retiró de esta lista.');
      } else {
        setStatuses(previous => ({ ...previous, [id]: { kind: 'invalid', message: 'Precio actual recargado. Comparalo con tu borrador antes de guardar.' } }));
        setMessage('Revisá el precio actual y tu borrador.');
      }
    } catch {
      setMessage('No se pudo recargar el precio. Intentá nuevamente.');
    } finally { lock.current = false; setBusy(false); }
  }

  function discardDraft(item: T) {
    setDrafts(previous => ({ ...previous, [item.id]: initialQuickPrice(item, isInventoryCurrency(bulkCurrency) ? bulkCurrency : currency) }));
    setStatuses(previous => {
      if (previous[item.id]?.kind === 'review') return previous;
      const next = { ...previous }; delete next[item.id]; return next;
    });
    setMessage('');
  }

  function close() {
    if (lock.current) return;
    if (entered && !window.confirm('Hay precios sin guardar. ¿Querés salir y descartarlos?')) return;
    onClose();
  }

  return (
    <main className="texture-paper min-h-screen bg-bistro-page px-4 py-6 text-bistro-text-primary md:px-6">
      <div className="mx-auto max-w-4xl space-y-4">
        <button type="button" onClick={close} disabled={busy} className="inline-flex min-h-11 items-center gap-2 font-semibold text-bistro-action-primary">
          <ArrowLeft size={18} aria-hidden /> Volver a Mi despensa
        </button>
        <header className="rounded-2xl bg-bistro-inverse p-5 text-white sm:p-6">
          <h1 className="font-bistro-heading text-3xl font-semibold">Actualizar precios</h1>
          <p className="mt-2 text-sm text-bistro-cream">Ingresá varios precios de referencia. Cada importe corresponde a la cantidad y moneda indicadas. Escribí los miles sin separador, por ejemplo 2500.</p>
          <p className="mt-2 text-xs text-bistro-cream">Esta actualización ayuda a calcular costos de recetas. No registra compras ni cambia existencias.</p>
        </header>
        <form onSubmit={save} className="space-y-4">
          <div className="grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">
              Buscar alimento
              <span className="relative">
                <Search size={17} aria-hidden className="absolute left-3 top-3.5 text-bistro-text-secondary" />
                <input disabled={busy} value={search} onChange={event => { setSearch(event.target.value); setLimit(30); }} className={fieldClass + ' w-full pl-9'} placeholder="Ej. arroz" />
              </span>
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
              <input type="checkbox" disabled={busy} checked={missingOnly} onChange={event => { setMissingOnly(event.target.checked); setLimit(30); }} />
              Solo sin precio confirmado
            </label>
          </div>
          <div className="grid gap-2 rounded-2xl border border-bistro-border bg-bistro-surface p-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="grid gap-1 text-sm font-semibold">Moneda para campos vacíos
              <select value={bulkCurrency} disabled={busy} onChange={event => setBulkCurrency(event.target.value)} className={fieldClass}>
                <option value="">Elegir moneda</option>
                {INVENTORY_CURRENCIES.map(code => <option key={code} value={code}>{code}</option>)}
              </select>
            </label>
            <button type="button" disabled={busy || !isInventoryCurrency(bulkCurrency)} onClick={() => {
              if (!isInventoryCurrency(bulkCurrency)) return;
              setDrafts(previous => fillMissingQuickCurrencies(previous, bulkCurrency));
              setMessage('Se completaron las monedas vacías. Las monedas ya elegidas se conservaron.');
            }} className="min-h-11 rounded-xl border border-bistro-border px-4 font-semibold text-bistro-action-primary disabled:opacity-50">
              Completar monedas vacías
            </button>
            <p className="text-xs text-bistro-text-secondary sm:col-span-2">Podés cambiar la moneda de cada alimento antes de guardar.</p>
          </div>
          <fieldset disabled={busy} className="grid gap-3">
            <legend className="sr-only">Precios por lote de alimento</legend>
            {filtered.slice(0, limit).map(item => {
              const draft = drafts[item.id] ?? initialQuickPrice(item, currency);
              const status = statuses[item.id];
              return (
                <section key={item.id} className="rounded-2xl border border-bistro-border bg-white p-4">
                  <h2 className="font-semibold">{item.ingredient_name}</h2>
                  <p className="text-xs text-bistro-text-secondary">
                    Lote {item.id.slice(-6)} · {item.quantity && item.unit ? item.quantity + ' ' + item.unit : 'Cantidad sin confirmar'}
                    {item.expiration_date ? ' · vence ' + item.expiration_date.slice(0, 10) : ''}
                  </p>
                  <p className="mt-1 text-sm text-bistro-text-secondary">Actual · {currentPrice(item)}</p>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="grid gap-1 text-sm font-semibold">Nuevo precio
                      <input inputMode="decimal" placeholder="Ej. 2500" value={draft.amount} onChange={event => update(item.id, { amount: event.target.value })} className={fieldClass} />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold">Moneda
                      <select value={draft.currency} onChange={event => update(item.id, { currency: event.target.value })} className={fieldClass}>
                        <option value="">Elegir moneda</option>
                        {INVENTORY_CURRENCIES.map(code => <option key={code} value={code}>{code}</option>)}
                      </select>
                    </label>
                    <label className="grid gap-1 text-sm font-semibold">Cantidad de referencia
                      <input inputMode="decimal" value={draft.referenceQuantity} onChange={event => update(item.id, { referenceQuantity: event.target.value })} className={fieldClass} />
                    </label>
                    <label className="grid gap-1 text-sm font-semibold">Unidad
                      <select value={draft.referenceUnit} onChange={event => update(item.id, { referenceUnit: event.target.value })} className={fieldClass}>
                        <option value="">Elegir unidad</option>
                        {INVENTORY_UNITS.map(unit => <option key={unit.value} value={unit.value}>{unit.label}</option>)}
                      </select>
                    </label>
                  </div>
                  {status && <p role={status.kind === 'saved' ? 'status' : 'alert'} className="mt-2 text-sm">{status.message}</p>}
                  {status?.kind === 'review' && <button type="button" onClick={() => void reload(item.id)} className="min-h-11 font-semibold text-bistro-action-primary underline">Recargar precio actual</button>}
                  {draft.amount && <button type="button" onClick={() => discardDraft(item)} className="min-h-11 text-sm text-bistro-action-primary underline">Descartar borrador</button>}
                </section>
              );
            })}
            {!filtered.length && <p className="rounded-xl bg-white p-4 text-sm">No hay alimentos que coincidan con la búsqueda.</p>}
            {filtered.length > limit && <button type="button" onClick={() => setLimit(value => value + 30)} className="min-h-11 rounded-xl border border-bistro-border bg-white font-semibold text-bistro-action-primary">Mostrar más alimentos</button>}
          </fieldset>
          <div className="sticky bottom-2 rounded-2xl border border-bistro-border bg-white p-4 shadow-md">
            <p className="text-sm">{entered} precios preparados para guardar, incluidos los que estén ocultos por el filtro.</p>
            <button type="submit" disabled={busy || !entered} className="mt-2 min-h-12 w-full rounded-xl bg-bistro-action-primary px-4 font-semibold text-white disabled:opacity-60">
              {busy ? 'Procesando…' : 'Guardar precios ingresados'}
            </button>
            {message && <p role="status" className="mt-2 text-sm">{message}</p>}
          </div>
        </form>
      </div>
    </main>
  );
}
