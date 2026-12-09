'use client';

import { useEffect, useState } from 'react';
import { PurchasePriceFields, EMPTY_PURCHASE_PRICE } from './PurchasePriceFields';
import { purchasePriceDraft, summarizePurchasePrices } from '@/lib/inventory/purchase-price';
import { ShoppingCart, CheckCircle2, Search, ChevronDown } from 'lucide-react';
import { filterShoppingProducts } from './shopping-view';
import { safeFetch } from '@/lib/api';
import type { StoredInventoryPrice } from '@/lib/inventory/inventory-price';
import type { ConsolidatedShoppingProduct } from './consolidate-shopping';
import { suggestedPurchaseDraft, validateActualPurchaseQuantity } from './purchase-quantity';
import {
  buildSupermarketBatch,
  estimateSupermarket,
  supermarketGroups,
  MAX_BATCH_PRODUCTS,
  type BatchPurchase,
  type PurchaseDraft,
} from './supermarket';

type Reference = StoredInventoryPrice & { ingredient_name: string };

export function SupermarketMode({
  products,
  busy,
  reloadRequired,
  onConfirm,
  onSelectionChange,
}: {
  products: ConsolidatedShoppingProduct[];
  busy: boolean;
  reloadRequired: boolean;
  onConfirm: (entries: BatchPurchase[]) => Promise<void>;
  onSelectionChange: (selected: boolean) => void;
}) {
  const [tab, setTab] = useState<'pending' | 'selected'>('pending');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [review, setReview] = useState(false);
  const [closed, setClosed] = useState<Record<string, boolean>>({});
  const [editing, setEditing] = useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = useState<Record<string, PurchaseDraft>>({});
  const [references, setReferences] = useState<Reference[] | null>(null);
  const [referenceError, setReferenceError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void safeFetch<{ items: Reference[] }>('/api/inventory', {
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        if (result.ok && Array.isArray(result.data.items)) setReferences(result.data.items);
        else setReferenceError(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setReferenceError(true);
      });
    return () => controller.abort();
  }, []);
  // Successful groups disappear from the pending set. A stale draft cannot be sent.
  const activeDrafts = Object.fromEntries(
    products.filter((p) => drafts[p.key]).map((p) => [p.key, drafts[p.key]])
  );
  const selectedCount = Object.keys(activeDrafts).length;
  useEffect(() => { onSelectionChange(selectedCount > 0); }, [selectedCount, onSelectionChange]);
  const plan = buildSupermarketBatch(products, activeDrafts);
  const actual = summarizePurchasePrices(
    Object.values(activeDrafts).map((d) => {
      const result = purchasePriceDraft(d.paid);
      return result.ok ? (result.price ?? null) : null;
    })
  );
  const estimate = references ? estimateSupermarket(products, references) : null;
  const locked = busy || reloadRequired;
  const scoped = products.filter((p) =>
    tab === 'pending' ? !activeDrafts[p.key] : !!activeDrafts[p.key]
  );
  const visible = filterShoppingProducts(scoped, query, category, review);
  const groups = supermarketGroups(visible);
  const categories = supermarketGroups(scoped).map((g) => g.category);
  const resetFilters = () => {
    setQuery('');
    setCategory('');
    setReview(false);
    setClosed({});
  };
  const selectTab = (next: typeof tab) => {
    setTab(next);
    resetFilters();
  };

  return (
    <section aria-label="Modo supermercado" className="grid gap-3">
      <div className="rounded-2xl border border-bistro-border bg-bistro-surface p-4">
        <h2 className="flex items-center gap-2 font-bistro-heading text-xl font-semibold">
          <ShoppingCart size={21} /> Modo supermercado
        </h2>
        <p className="mt-1 text-sm text-bistro-text-secondary">
          Marcá los productos que ya compraste. Al terminar, revisá las cantidades y confirmá todo junto.
        </p>
        <p role="status" className="mt-3 font-semibold">
          {selectedCount} de {products.length} productos seleccionados
        </p>
        <progress
          aria-label="Productos seleccionados"
          value={selectedCount}
          max={Math.max(1, products.length)}
          className="mt-2 h-2 w-full accent-bistro-action-primary"
        />
        <details className="mt-3 rounded-xl bg-white p-3 text-sm">
          <summary className="min-h-11 cursor-pointer py-2 font-semibold">Presupuesto orientativo de pendientes</summary>
          {referenceError ? (
            <p>No se pudieron consultar las referencias de precio.</p>
          ) : !estimate ? (
            <p>Consultando referencias…</p>
          ) : (
            <>
              {estimate.subtotals.length ? (
                estimate.subtotals.map((subtotal) => (
                  <p key={subtotal.currency} className="font-semibold">
                    {subtotal.currency} {subtotal.amount}
                  </p>
                ))
              ) : (
                <p>Sin referencias suficientes para estimar.</p>
              )}
              <p className="text-xs text-bistro-text-secondary">
                {estimate.covered} de {estimate.total} productos con precio de referencia
                compatible. No es un precio actual del supermercado ni incluye los productos sin
                precio.
              </p>
            </>
          )}
        </details>
        {selectedCount > 0 && tab === 'selected' && (
          <div className="mt-3 rounded-xl bg-white p-3 text-sm">
            <p className="font-semibold">Gasto de las compras marcadas</p>
            {actual.subtotals.map((t) => (
              <p key={t.currency} className="font-semibold">
                {t.currency} {t.amount}
              </p>
            ))}
            <p className="text-xs text-bistro-text-secondary">
              {actual.covered} de {actual.total} productos con precio registrado en esta revisión.
              No es definitivo hasta confirmar.
            </p>
          </div>
        )}
        {selectedCount > 0 && tab === 'selected' && !plan.ok && (
          <p role="alert" className="mt-2 text-sm text-bistro-danger">
            {plan.error}
          </p>
        )}
        {reloadRequired && (
          <p role="alert" className="mt-2 text-sm text-bistro-danger">
            Actualizá la lista antes de registrar más compras.
          </p>
        )}
        <button
          type="button"
          disabled={locked || (tab === 'pending' ? selectedCount === 0 : !plan.ok)}
          onClick={() => {
            if (tab === 'pending') selectTab('selected');
            else if (plan.ok) void onConfirm(plan.entries);
          }}
          className="mt-3 min-h-12 w-full rounded-xl bg-bistro-action-primary px-4 font-semibold text-white disabled:opacity-50"
        >
          {busy ? 'Registrando compras…' : tab === 'pending' ? 'Revisar compras (' + selectedCount + ')' : 'Confirmar compras seleccionadas e inventario'}
        </button>
        {tab === 'selected' && <p className="mt-2 text-xs text-bistro-text-secondary">Verificá que las cantidades coincidan con lo que compraste. Podés corregir cada producto y añadir su precio si querés. Si alguna compra falla, las ya registradas se conservan.</p>}
        {selectedCount >= MAX_BATCH_PRODUCTS && <p role="status" className="mt-2 text-sm">Alcanzaste el límite de {MAX_BATCH_PRODUCTS} productos. Confirmá esta selección para continuar.</p>}
      </div>
      <div role="group" aria-label="Estado de compra" className="grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={tab === 'pending'}
          onClick={() => selectTab('pending')}
          className={
            'min-h-14 rounded-xl border p-2 font-semibold ' +
            (tab === 'pending'
              ? 'border-bistro-action-secondary bg-bistro-surface-warm'
              : 'border-bistro-border bg-white')
          }
        >
          Por comprar · {products.length - selectedCount}
        </button>
        <button
          type="button"
          aria-pressed={tab === 'selected'}
          onClick={() => selectTab('selected')}
          className={
            'min-h-14 rounded-xl border p-2 font-semibold ' +
            (tab === 'selected'
              ? 'border-bistro-action-secondary bg-bistro-surface-warm'
              : 'border-bistro-border bg-white')
          }
        >
          Marcados · {selectedCount}
        </button>
      </div>
      <section className="grid gap-2 rounded-xl border border-bistro-border bg-white p-3">
        <label className="grid gap-1 text-sm font-semibold">
          Buscar producto
          <span className="relative">
            <Search size={17} className="absolute left-3 top-3.5" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setClosed({});
              }}
              className="min-h-11 w-full min-w-0 rounded-xl border border-bistro-border pl-9 pr-2 text-base"
            />
          </span>
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          Categoría
          <select
            aria-label="Filtrar categoría de compra"
            value={category}
            onChange={(e) => {
              setCategory(e.target.value);
              setReview(false);
              setClosed({});
            }}
            className="min-h-11 min-w-0 rounded-xl border border-bistro-border px-2 text-base"
          >
            <option value="">Todas las categorías</option>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {tab === 'pending' && (
          <button
            type="button"
            aria-pressed={review}
            onClick={() => {
              setReview((v) => !v);
              setClosed({});
            }}
            className="min-h-11 rounded-xl border border-bistro-border px-3 text-left text-sm font-semibold"
          >
            Por revisar · {filterShoppingProducts(scoped, query, category, true).length}
          </button>
        )}
        {(query || category || review) && (
          <button
            type="button"
            onClick={resetFilters}
            className="min-h-11 text-sm font-semibold text-bistro-action-primary underline"
          >
            Limpiar filtros
          </button>
        )}
      </section>
      <p role="status" className="text-sm text-bistro-text-secondary">
        {visible.length} de {scoped.length} productos
      </p>
      {groups.map(({ category, products: group }) => (
        <section
          key={category}
          aria-label={category}
          className="rounded-xl border border-bistro-border bg-white p-3"
        >
          <h3>
            <button
              type="button"
              aria-expanded={!closed[category]}
              onClick={() => setClosed((old) => ({ ...old, [category]: !old[category] }))}
              className="flex min-h-11 w-full items-center justify-between gap-2 text-left font-semibold text-bistro-action-primary"
            >
              <span>
                {category} · {group.length}
              </span>
              <ChevronDown size={18} className={closed[category] ? '' : 'rotate-180'} />
            </button>
          </h3>
          <div hidden={!!closed[category]} className="divide-y divide-bistro-border">
            {group.map((product) => {
              const suggestion = suggestedPurchaseDraft(product);
              const draft = activeDrafts[product.key];
              const selectable = !!suggestion && product.rows.length <= 250;
              const amountError = draft ? validateActualPurchaseQuantity(draft.amount.trim() + ' ' + draft.unit, product.unit, product.requiredAmount) : null;
              const priceError = draft ? purchasePriceDraft(draft.paid) : null;
              const units =
                product.unit === 'g'
                  ? ['g', 'kg']
                  : product.unit === 'ml'
                    ? ['ml', 'l']
                    : product.unit
                      ? [product.unit]
                      : [];
              return (
                <div key={product.key} className="grid gap-2 py-3">
                  <label className="flex min-h-11 items-center gap-3">
                    <input
                      type="checkbox"
                      aria-label={'Compré ' + product.name}
                      checked={!!draft}
                      disabled={
                        locked || !selectable || (!draft && selectedCount >= MAX_BATCH_PRODUCTS)
                      }
                      className="size-6 shrink-0 accent-bistro-action-primary"
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setDrafts((current) => {
                          const next = { ...current };
                          if (checked && suggestion) next[product.key] = suggestion;
                          else delete next[product.key];
                          return next;
                        });
                      }}
                    />
                    <span className="min-w-0 flex-1 break-words font-semibold">
                      {product.name}
                      <span className="block text-xs font-normal text-bistro-text-secondary">
                        Necesario: {product.required}
                      </span>
                    </span>
                    <span className="max-w-[45%] text-right text-sm text-bistro-text-secondary">
                      {draft ? draft.amount + ' ' + draft.unit : product.purchase ?? product.required}
                    </span>
                  </label>
                  {!selectable && (
                    <p className="text-xs text-bistro-text-secondary">
                      Revisá este producto en la lista detallada.
                    </p>
                  )}
                  {draft && (
                    <>
                      <button type="button" aria-expanded={!!editing[product.key]} disabled={locked} onClick={() => setEditing(current => ({ ...current, [product.key]: !current[product.key] }))} className="ml-9 min-h-11 text-left text-sm font-semibold text-bistro-action-primary">{editing[product.key] ? 'Cerrar edición' : 'Editar cantidad o precio'}</button>
                      {amountError && <p role="alert" className="ml-9 text-sm text-bistro-danger">{amountError}</p>}
                      {priceError && !priceError.ok && <p role="alert" className="ml-9 text-sm text-bistro-danger">{priceError.error}</p>}
                      {priceError?.ok && priceError.price && <p className="ml-9 text-sm text-bistro-text-secondary">Pagado: {priceError.price.currency} {priceError.price.amount}</p>}
                      {editing[product.key] && <>
                      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                        <label className="grid gap-1 text-xs font-semibold">
                          Cantidad real
                          <input
                            aria-label={'Cantidad real de ' + product.name}
                            value={draft.amount}
                            inputMode="decimal"
                            maxLength={48}
                            disabled={locked}
                            onChange={(event) => {
                              const amount = event.target.value;
                              setDrafts((current) => ({
                                ...current,
                                [product.key]: { ...current[product.key], amount },
                              }));
                            }}
                            className="h-11 min-w-0 rounded-lg border border-bistro-border px-2 text-base"
                          />
                        </label>
                        <label className="grid gap-1 text-xs font-semibold">
                          Unidad
                          <select
                            aria-label={'Unidad real de ' + product.name}
                            value={draft.unit}
                            disabled={locked}
                            onChange={(event) => {
                              const unit = event.target.value;
                              setDrafts((current) => ({
                                ...current,
                                [product.key]: { ...current[product.key], unit },
                              }));
                            }}
                            className="h-11 rounded-lg border border-bistro-border px-2 text-base"
                          >
                            {units.map((unit) => (
                              <option key={unit}>{unit}</option>
                            ))}
                          </select>
                        </label>
                      </div>
                      <PurchasePriceFields
                        name={product.name}
                        disabled={locked}
                        value={draft.paid ?? EMPTY_PURCHASE_PRICE}
                        onChange={(paid) =>
                          setDrafts((current) => ({
                            ...current,
                            [product.key]: { ...current[product.key], paid },
                          }))
                        }
                      />
                      </>}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {!visible.length && (
        <p className="rounded-xl bg-white p-4 text-sm">
          {scoped.length
            ? 'No encontramos coincidencias'
            : tab === 'selected'
              ? 'Todavía no marcaste productos.'
              : products.length
                ? 'Todos los productos pendientes están marcados.'
                : 'No tenés compras pendientes.'}
        </p>
      )}
      {tab === 'selected' && selectedCount > 0 && (
        <div className="grid gap-2">
        <p className="flex gap-2 text-sm text-bistro-text-secondary">
          <CheckCircle2 size={18} className="shrink-0" /> Estos productos aún no se han registrado
          en despensa.
        </p>
        <button type="button" disabled={locked || !plan.ok} onClick={() => { if (plan.ok) void onConfirm(plan.entries); }} className="min-h-12 rounded-xl bg-bistro-action-primary px-3 font-semibold text-white disabled:opacity-50">Registrar {selectedCount} productos en despensa</button>
        </div>
      )}
      <p className="text-xs text-bistro-text-secondary">
        El presupuesto usa referencias. Los importes pagados son opcionales y se guardan al
        confirmar.
      </p>
    </section>
  );
}
