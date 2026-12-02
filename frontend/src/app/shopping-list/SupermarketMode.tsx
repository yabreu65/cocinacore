'use client';

import { useEffect, useState } from 'react';
import { safeFetch } from '@/lib/api';
import type { StoredInventoryPrice } from '@/lib/inventory/inventory-price';
import type { ConsolidatedShoppingProduct } from './consolidate-shopping';
import { suggestedPurchaseDraft } from './purchase-quantity';
import { buildSupermarketBatch, estimateSupermarket, supermarketGroups, MAX_BATCH_PRODUCTS, type BatchPurchase, type PurchaseDraft } from './supermarket';

type Reference = StoredInventoryPrice & { ingredient_name: string };

export function SupermarketMode({ products, busy, reloadRequired, onConfirm }: {
  products: ConsolidatedShoppingProduct[];
  busy: boolean;
  reloadRequired: boolean;
  onConfirm: (entries: BatchPurchase[]) => Promise<void>;
}) {
  const [drafts, setDrafts] = useState<Record<string, PurchaseDraft>>({});
  const [references, setReferences] = useState<Reference[] | null>(null);
  const [referenceError, setReferenceError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void safeFetch<{ items: Reference[] }>('/api/inventory', { credentials: 'same-origin', signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok && Array.isArray(result.data.items)) setReferences(result.data.items);
        else setReferenceError(true);
      }).catch(() => { if (!controller.signal.aborted) setReferenceError(true); });
    return () => controller.abort();
  }, []);
  // Successful groups disappear from the pending set. A stale draft cannot be sent.
  const activeDrafts = Object.fromEntries(products.filter((p) => drafts[p.key]).map((p) => [p.key, drafts[p.key]]));
  const selectedCount = Object.keys(activeDrafts).length;
  const plan = buildSupermarketBatch(products, activeDrafts);
  const estimate = references ? estimateSupermarket(products, references) : null;
  const locked = busy || reloadRequired;

  return (
    <section aria-label="Modo supermercado" className="grid gap-3">
      <div className="rounded-2xl border border-bistro-border bg-bistro-surface p-4">
        <h2 className="font-bistro-heading text-xl font-semibold">Modo supermercado</h2>
        <p className="mt-1 text-sm text-bistro-text-secondary">
          Marcá lo que compraste y revisá la cantidad real. Nada se registra hasta confirmar.
        </p>
        <p role="status" className="mt-3 font-semibold">{selectedCount} de {products.length} productos seleccionados</p>
        <progress aria-label="Productos seleccionados" value={selectedCount} max={Math.max(1, products.length)} className="mt-2 h-2 w-full accent-bistro-action-primary" />
        <div className="mt-3 rounded-xl bg-white p-3 text-sm">
          <p className="font-semibold">Presupuesto orientativo de pendientes</p>
          {referenceError ? <p>No se pudieron consultar las referencias de precio.</p> : !estimate ? <p>Consultando referencias…</p> : (
            <>
              {estimate.subtotals.length ? estimate.subtotals.map((subtotal) => <p key={subtotal.currency} className="font-semibold">{subtotal.currency} {subtotal.amount}</p>) : <p>Sin referencias suficientes para estimar.</p>}
              <p className="text-xs text-bistro-text-secondary">{estimate.covered} de {estimate.total} productos con precio de referencia compatible. No es un precio actual del supermercado ni incluye los productos sin precio.</p>
            </>
          )}
        </div>
        {selectedCount > 0 && !plan.ok && <p role="alert" className="mt-2 text-sm text-bistro-danger">{plan.error}</p>}
        {reloadRequired && <p role="alert" className="mt-2 text-sm text-bistro-danger">Actualizá la lista antes de registrar más compras.</p>}
        <button type="button" disabled={locked || !plan.ok} onClick={() => { if (plan.ok) void onConfirm(plan.entries); }} className="mt-3 min-h-12 w-full rounded-xl bg-bistro-action-primary px-4 font-semibold text-white disabled:opacity-50">
          {busy ? 'Registrando compras…' : 'Confirmar compras seleccionadas e inventario'}
        </button>
        <p className="mt-2 text-xs text-bistro-text-secondary">Hasta {MAX_BATCH_PRODUCTS} productos por confirmación. Cada producto se registra por separado; si uno falla, los confirmados se conservan.</p>
      </div>
      {supermarketGroups(products).map(({ category, products: group }) => (
        <section key={category} aria-label={category} className="rounded-xl border border-bistro-border bg-white p-3">
          <h3 className="mb-2 font-semibold text-bistro-action-primary">{category}</h3>
          <div className="divide-y divide-bistro-border">
            {group.map((product) => {
              const suggestion = suggestedPurchaseDraft(product);
              const draft = activeDrafts[product.key];
              const selectable = !!suggestion && product.rows.length <= 250;
              const units = product.unit === 'g' ? ['g', 'kg'] : product.unit === 'ml' ? ['ml', 'l'] : product.unit ? [product.unit] : [];
              return (
                <div key={product.key} className="grid gap-2 py-3">
                  <label className="flex min-h-11 items-center gap-3">
                    <input type="checkbox" aria-label={'Compré ' + product.name} checked={!!draft} disabled={locked || !selectable || (!draft && selectedCount >= MAX_BATCH_PRODUCTS)} className="size-5 shrink-0 accent-bistro-action-primary" onChange={(event) => {
                      const checked = event.target.checked;
                      setDrafts((current) => {
                        const next = { ...current };
                        if (checked && suggestion) next[product.key] = suggestion;
                        else delete next[product.key];
                        return next;
                      });
                    }} />
                    <span className="min-w-0 flex-1 break-words font-semibold">{product.name}</span>
                    <span className="max-w-[45%] text-right text-sm text-bistro-text-secondary">{product.purchase ?? product.required}</span>
                  </label>
                  {!selectable && <p className="text-xs text-bistro-text-secondary">Revisá este producto en la lista detallada.</p>}
                  {draft && (
                    <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                      <label className="grid gap-1 text-xs font-semibold">Cantidad real
                        <input aria-label={'Cantidad real de ' + product.name} value={draft.amount} inputMode="decimal" maxLength={48} disabled={locked} onChange={(event) => { const amount = event.target.value; setDrafts((current) => ({ ...current, [product.key]: { ...current[product.key], amount } })); }} className="h-11 min-w-0 rounded-lg border border-bistro-border px-2 text-base" />
                      </label>
                      <label className="grid gap-1 text-xs font-semibold">Unidad
                        <select aria-label={'Unidad real de ' + product.name} value={draft.unit} disabled={locked} onChange={(event) => { const unit = event.target.value; setDrafts((current) => ({ ...current, [product.key]: { ...current[product.key], unit } })); }} className="h-11 rounded-lg border border-bistro-border px-2 text-base">
                          {units.map((unit) => <option key={unit}>{unit}</option>)}
                        </select>
                      </label>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {!products.length && <p className="rounded-xl bg-white p-4 text-sm">No tenés compras pendientes.</p>}
    </section>
  );
}
