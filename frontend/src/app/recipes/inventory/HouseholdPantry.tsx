'use client';

import { useState } from 'react';
import Link from 'next/link';
import { safeFetch } from '@/lib/api';

type HouseholdItem = { id: string; name: string; quantity: string | null; unit: string | null; revision: string };

export default function HouseholdPantry({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<HouseholdItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [quantity, setQuantity] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function load() {
    setLoading(true); setError('');
    try {
      const response = await safeFetch<{ items: HouseholdItem[] }>('/api/household-market', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error(response.error);
      setItems(response.data.items);
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo cargar tu despensa del hogar.'); }
    finally { setLoading(false); }
  }
  async function save(item: HouseholdItem) {
    if (loading || disabled) return;
    if (!/^\d{1,6}$/.test(quantity)) { setError('Ingresá una cantidad entera de cero o más.'); return; }
    setLoading(true); setError(''); setMessage('');
    try {
      const result = await safeFetch('/api/inventory/management', { method: 'PATCH', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'stock', id: item.id, revision: item.revision, command: { kind: 'count', quantity, reason: 'Recuento de artículos del hogar' } }) });
      if (!result.ok) throw new Error(result.error);
      setEditing(null); setMessage('Cantidad actualizada.');
      await load();
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'No se pudo guardar la cantidad.'); }
    finally { setLoading(false); }
  }
  return <section id="articulos-hogar" className="scroll-mt-20 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm">
    <button type="button" disabled={disabled || loading} aria-expanded={open} onClick={() => { const next = !open; setOpen(next); if (next) void load(); }} className="flex min-h-12 w-full items-center justify-between gap-3 text-left font-bold text-bistro-action-primary disabled:opacity-60">
      <span>Despensa del hogar</span><span aria-hidden>{open ? '−' : '+'}</span>
    </button>
    {open && <div className="grid gap-3">
      <p className="text-sm text-bistro-text-secondary">Higiene y limpieza se guardan por separado de los ingredientes de cocina.</p>
      {loading && <p role="status" className="text-sm">Consultando…</p>}
      {!loading && !items.length && !error && <p className="text-sm">Todavía no hay artículos guardados. Elegilos en tu lista y confirmá la compra.</p>}
      {items.map((item) => <div key={item.id} className="grid gap-2 rounded-xl border border-bistro-border p-3">
        <div className="flex flex-wrap items-center justify-between gap-2"><strong className="break-words">{item.name}</strong><span className="text-sm">{item.quantity ?? 'Sin cantidad'} {item.unit ?? ''}</span></div>
        {editing === item.id ? <div className="grid gap-2">
          <label className="grid gap-1 text-sm font-semibold">Cantidad actual<input type="number" min={0} step={1} inputMode="numeric" value={quantity} onChange={(event) => setQuantity(event.target.value)} className="min-h-11 rounded-lg border border-bistro-border px-3 text-base" /></label>
          <div className="flex flex-wrap gap-2"><button type="button" disabled={loading || disabled} onClick={() => void save(item)} className="min-h-11 rounded-lg bg-bistro-action-primary px-3 text-sm font-semibold text-white disabled:opacity-50">Guardar cantidad</button><button type="button" disabled={loading} onClick={() => { setEditing(null); setError(''); }} className="min-h-11 px-3 text-sm underline">Cancelar</button></div>
        </div> : <button type="button" disabled={loading || disabled} onClick={() => { setEditing(item.id); setQuantity(item.quantity ?? ''); setError(''); setMessage(''); }} className="min-h-11 justify-self-start text-sm font-semibold text-bistro-action-primary underline disabled:opacity-50">Actualizar cantidad</button>}
      </div>)}
      <Link href="/shopping-list" className="inline-flex min-h-11 items-center text-sm font-semibold text-bistro-action-primary underline">Elegir artículos para comprar</Link>
      {message && <p role="status" className="text-sm font-semibold text-bistro-action-primary">{message}</p>}
      {error && <p role="alert" className="text-sm text-bistro-danger">{error}</p>}
    </div>}
  </section>;
}
