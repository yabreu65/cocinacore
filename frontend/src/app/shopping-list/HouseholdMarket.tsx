'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { safeFetch } from '@/lib/api';
import { HOUSEHOLD_MARKET_CATALOG, householdSuggestedQuantity } from '@/lib/inventory/household-market';
import { normalizeInventoryName } from '@/lib/inventory/normalize-inventory';
import type { ShoppingItem } from './ShoppingTransferControls';

export default function HouseholdMarket({ items, disabled, onAdded, onBusyChange }: {
  items: ShoppingItem[]; disabled: boolean; onAdded: () => Promise<void>; onBusyChange: (busy: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [people, setPeople] = useState<number | null>(null);
  const [stock, setStock] = useState<{ name: string; quantity: string | null; unit: string | null }[] | null>(null);
  const [stockError, setStockError] = useState(false);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [customName, setCustomName] = useState('');
  const [customQuantity, setCustomQuantity] = useState('1');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void safeFetch<{ profile: { householdCount?: number } | null }>('/api/profile', { credentials: 'same-origin', signal: controller.signal })
      .then((response) => {
        const count = response.ok ? response.data.profile?.householdCount : undefined;
        if (!controller.signal.aborted && Number.isInteger(count) && count && count >= 1 && count <= 12) setPeople(count);
      }).catch(() => {});
    void safeFetch<{ items: { name: string; quantity: string | null; unit: string | null }[] }>('/api/household-market', { credentials: 'same-origin', cache: 'no-store', signal: controller.signal })
      .then((response) => { if (!controller.signal.aborted) { if (response.ok) { setStock(response.data.items); setStockError(false); } else setStockError(true); } })
      .catch(() => { if (!controller.signal.aborted) setStockError(true); });
    return () => controller.abort();
  }, [open]);
  const pending = new Set(items.filter((item) => item.status === 'pending' && item.item_kind === 'household').map((item) => normalizeInventoryName(item.ingredient_name)));
  async function addSelected() {
    if (busy || disabled) return;
    const entries = Object.entries(selected).map(([id, value]) => ({ id, quantity: Number(value) }));
    const custom = customName.trim() ? { name: customName.trim(), quantity: Number(customQuantity) } : undefined;
    if ((!entries.length && !custom) || entries.some((entry) => !Number.isInteger(entry.quantity) || entry.quantity < 1 || entry.quantity > 100) || (custom && (!Number.isInteger(custom.quantity) || custom.quantity < 1 || custom.quantity > 100))) {
      setError('Seleccioná artículos y usá cantidades enteras entre 1 y 100.'); return;
    }
    setBusy(true); onBusyChange(true); setError(''); setMessage('');
    try {
      const result = await safeFetch<{ added: string[]; alreadyListed: string[] }>('/api/household-market', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ items: entries, ...(custom ? { custom } : {}) }),
      });
      if (!result.ok) throw new Error(result.error);
      setSelected({}); setCustomName(''); setCustomQuantity('1');
      try { await onAdded(); } catch { setError('Los artículos se agregaron, pero no se pudo actualizar la lista. Recargá la página.'); return; }
      setMessage(`${result.data.added.length} artículos agregados.${result.data.alreadyListed.length ? ` ${result.data.alreadyListed.length} ya estaban en tu lista.` : ''}`);
    } catch (error) { setError(error instanceof Error ? error.message : 'No se pudieron agregar los artículos.'); }
    finally { setBusy(false); onBusyChange(false); }
  }
  return <section className="mb-4 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm">
    <button type="button" disabled={disabled || busy} aria-expanded={open} onClick={() => { if (!open) { setPeople(null); setStock(null); setStockError(false); } setOpen(!open); }} className="flex min-h-11 w-full items-center justify-between gap-3 text-left font-bold text-bistro-action-primary disabled:opacity-60">
      <span>Artículos para el hogar</span><span aria-hidden>{open ? '−' : '+'}</span>
    </button>
    {open && <div className="grid gap-3">
      <p className="text-sm text-bistro-text-secondary">Elegí solo lo que necesitás. Las cantidades son un punto de partida y podés cambiarlas antes de agregar.</p>
      <p className="text-sm text-bistro-text-secondary">{people ? `Perfil: ${people} ${people === 1 ? 'persona' : 'personas'}.` : 'La cantidad de personas no está configurada; podés ajustar cada cantidad.'}</p>
      {stockError && <p className="text-sm text-bistro-text-secondary">No pudimos consultar lo que ya tenés en la despensa del hogar.</p>}
      {(['Higiene personal', 'Lavado y limpieza', 'Artículos del hogar'] as const).map((category) => <fieldset key={category} disabled={busy || disabled} className="grid gap-2 rounded-xl border border-bistro-border p-3">
        <legend className="px-1 text-sm font-bold">{category}</legend>
        {HOUSEHOLD_MARKET_CATALOG.filter((item) => item.category === category).map((item) => {
          const exists = pending.has(normalizeInventoryName(item.name));
          const checked = Object.hasOwn(selected, item.id);
          const matchingStock = stock?.filter((row) => normalizeInventoryName(row.name) === normalizeInventoryName(item.name)) ?? [];
          return <div key={item.id} className="flex min-h-12 items-center gap-3">
            <label className="flex min-w-0 flex-1 items-center gap-2 text-sm"><input type="checkbox" checked={checked} disabled={exists} onChange={(event) => setSelected((current) => {
              const next = { ...current }; if (event.target.checked) next[item.id] = String(householdSuggestedQuantity(item, people)); else delete next[item.id]; return next;
            })} className="size-5 shrink-0 accent-bistro-action-primary" /><span>{item.name}{exists && <span className="block text-xs text-bistro-text-secondary">Ya está en tu lista</span>}{matchingStock.length > 0 && <span className="block text-xs text-bistro-text-secondary">{matchingStock.length === 1 ? `En tu despensa: ${matchingStock[0].quantity ?? 'cantidad por revisar'} ${matchingStock[0].unit ?? ''}` : 'Ya tenés varios registros en la despensa'}</span>}</span></label>
            {checked && <label className="text-xs font-semibold">Cantidad<input aria-label={`Cantidad de ${item.name}`} type="number" min={1} max={100} step={1} inputMode="numeric" value={selected[item.id]} onChange={(event) => setSelected((current) => ({ ...current, [item.id]: event.target.value }))} className="ml-2 min-h-11 w-16 rounded-lg border border-bistro-border px-2 text-base" /></label>}
          </div>;
        })}
      </fieldset>)}
      <div className="grid gap-2 rounded-xl border border-bistro-border p-3">
        <label className="grid gap-1 text-sm font-semibold">Otro artículo del hogar <span className="font-normal text-bistro-text-secondary">(opcional)</span>
          <input type="text" maxLength={200} value={customName} disabled={busy || disabled} onChange={(event) => setCustomName(event.target.value)} placeholder="Ej. guantes de limpieza" className="min-h-11 w-full min-w-0 rounded-lg border border-bistro-border px-3 text-base" />
        </label>
        {customName.trim() && <label className="grid gap-1 text-sm font-semibold">Cantidad del otro artículo<input type="number" min={1} max={100} step={1} inputMode="numeric" value={customQuantity} disabled={busy || disabled} onChange={(event) => setCustomQuantity(event.target.value)} className="min-h-11 w-24 rounded-lg border border-bistro-border px-3 text-base" /></label>}
      </div>
      <button type="button" disabled={busy || disabled || (!Object.keys(selected).length && !customName.trim())} onClick={() => void addSelected()} className="min-h-12 rounded-xl bg-bistro-action-primary px-4 font-bold text-white disabled:opacity-50">{busy ? 'Agregando…' : 'Agregar elegidos a mi lista'}</button>
      <Link href="/recipes/inventory#articulos-hogar" className="inline-flex min-h-11 items-center text-sm font-semibold text-bistro-action-primary underline">Ver mi despensa del hogar</Link>
      {message && <p role="status" className="text-sm font-semibold text-bistro-action-primary">{message}</p>}
      {error && <p role="alert" className="text-sm text-bistro-danger">{error}</p>}
    </div>}
  </section>;
}
