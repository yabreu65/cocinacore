'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { safeFetch } from '@/lib/api';
import { ShoppingTransferControls, type ShoppingItem } from './ShoppingTransferControls';
import { consolidateShoppingItems, type ConsolidatedShoppingProduct } from './consolidate-shopping';
import { validateActualPurchaseQuantity, suggestedPurchaseDraft } from './purchase-quantity';
import { SupermarketMode } from './SupermarketMode';
import MonthlyPurchaseSpend from './MonthlyPurchaseSpend';
import BudgetPreview from './BudgetPreview';
import SmartMeasureQuantityHelp from '@/app/recipes/smartmeasure/SmartMeasureQuantityHelp';
import PurchasePriceHistory from './PurchasePriceHistory';
import SavingsIndicators from './SavingsIndicators';
import SeasonalGuide from './SeasonalGuide';
import Replenishment from './Replenishment';
import { buildSupermarketBatch, supermarketGroups, type BatchPurchase } from './supermarket';

import { shoppingSections, filterShoppingProducts, confirmedPurchaseSpend } from './shopping-view';
import { ArrowLeft, Camera, ChevronRight, Search, ShoppingBasket, ShoppingCart, Wallet, WifiOff } from 'lucide-react';
import { EconomyOverview, economyTools, useEconomyOverview, type EconomyTool } from './EconomyOverview';
import ReceiptScanner from './ReceiptScanner';
import HouseholdMarket from './HouseholdMarket';
import { PurchasePriceFields, EMPTY_PURCHASE_PRICE } from './PurchasePriceFields';
import { purchasePriceDraft, type PurchasePrice, type PurchasePriceDraft } from '@/lib/inventory/purchase-price';

function provenanceLabel(source: string): string {
  if (source === 'receipt') return 'Desde factura escaneada';
  if (source === 'household-market') return 'Artículos del hogar';
  if (source === 'manual') return 'Agregado manualmente';
  if (source === 'replenishment') return 'Reposición de despensa';
  if (source.startsWith('meal-plan:')) return 'Desde el planificador';
  return 'Origen desconocido';
}

export default function ShoppingListPage() {
  const [supermarketMode, setSupermarketMode] = useState(true);
  const [view, setView] = useState<'shopping' | 'economy'>('shopping');
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptDirty, setReceiptDirty] = useState(false);
  const [economyTool, setEconomyTool] = useState<EconomyTool | null>(null);
  const [economyBusy, setEconomyBusy] = useState(false);
  const [economyRevision, setEconomyRevision] = useState(0);
  const [adding, setAdding] = useState(false);
  const [hasSelections, setHasSelections] = useState(false);
  const [query,setQuery]=useState('');
  const [category,setCategory]=useState('');
  const [listFilter,setListFilter]=useState<'all'|'pending'|'purchased'|'transferred'>('all');
  const [reloadRequired, setReloadRequired] = useState(false);
  const reloadRequiredRef = useRef(false);
  const [items, setItems] = useState<ShoppingItem[]>([]);
  const [ingredientName, setIngredientName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [busyItemIds, setBusyItemIds] = useState<Set<string>>(new Set());
  const componentActiveRef = useRef(false);
  const createInProgressRef = useRef(false);
  const busyItemIdsRef = useRef(new Set<string>());
  const [actualPurchaseQuantities, setActualPurchaseQuantities] = useState<Record<string, string>>(
    {}
  );
  const [actualPurchaseUnits, setActualPurchaseUnits] = useState<Record<string, string>>({});
  const [paid,setPaid]=useState<Record<string,PurchasePriceDraft>>({});
  const [purchaseBusy, setPurchaseBusy] = useState<string | null>(null);
  const purchaseBusyRef = useRef(false);
  const [purchaseMessage, setPurchaseMessage] = useState<string | null>(null);

  const overview = useEconomyOverview(!isLoading && !loadError, items, economyRevision);
  const economyZone = overview?.budget?.settings?.timeZone;
  const navigationBusy = purchaseBusy !== null || isCreating || busyItemIds.size > 0 || reloadRequired || economyBusy;
  function openView(next: 'shopping' | 'economy', tool?: EconomyTool) {
    if (navigationBusy) return;
    if (receiptOpen && receiptDirty && !window.confirm('¿Salir del escáner? La revisión sin confirmar no se guardará.')) return;
    setReceiptOpen(false);setReceiptDirty(false);
    if (view !== next && hasSelections && !window.confirm('¿Cambiar de vista? Las selecciones sin confirmar no se guardarán.')) return;
    if (view !== next) setHasSelections(false);
    setView(next);
    setEconomyTool(tool ?? null);
  }

  function chooseSeasonal(name: string) {
    if (navigationBusy) return;
    if ((ingredientName.trim() || quantity.trim()) && !window.confirm('¿Reemplazar el producto que estabas escribiendo?')) return;
    setIngredientName(name);
    setQuantity('');
    setAdding(true);
    setQuery('');
    setCategory('');
    setListFilter('all');
    openView('shopping');
    requestAnimationFrame(() => {
      const field = document.getElementById('shopping-quantity');
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: 'center' });
    });
  }

  function openReceipt() {
    if (navigationBusy || isLoading || loadError) return;
    if (hasSelections && !window.confirm('¿Abrir el escáner? Las selecciones sin confirmar no se guardarán.')) return;
    setHasSelections(false);setReceiptDirty(false);setReceiptOpen(true);
  }
  async function refreshImportedReceipt() {
    try {
      const response=await safeFetch<{items:ShoppingItem[]}>('/api/shopping-list',{credentials:'same-origin',cache:'no-store'});
      if(!response.ok)throw new Error('Refresh failed');
      setItems(response.data.items);setEconomyRevision(v=>v+1);
    } catch(error) {
      reloadRequiredRef.current=true;setReloadRequired(true);throw error;
    }
  }

  useEffect(() => {
    let active = true;
    componentActiveRef.current = true;

    const loadItems = async () => {
      try {
        const result = await safeFetch<{ items: ShoppingItem[] }>('/api/shopping-list', {
          credentials: 'same-origin',
        });
        if (!result.ok) throw new Error(result.error || 'No se pudo cargar la lista de compras.');
        if (active) setItems(result.data.items);
      } catch (error) {
        if (active) {
          setLoadError(
            error instanceof Error ? error.message : 'No se pudo cargar la lista de compras.'
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    };

    void loadItems();
    return () => {
      active = false;
      componentActiveRef.current = false;
    };
  }, []);

  const onCreate = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = ingredientName.trim();
    if (!name || hasSelections || createInProgressRef.current || purchaseBusyRef.current || reloadRequiredRef.current) return;

    createInProgressRef.current = true;
    setIsCreating(true);
    setMutationError(null);
    try {
      const result = await safeFetch<{ item: ShoppingItem }>('/api/shopping-list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          ingredientName: name,
          quantity: quantity.trim() || null,
          source: 'manual',
        }),
      });
      if (!result.ok) throw new Error(result.error || 'No se pudo guardar el artículo.');
      if (!componentActiveRef.current) return;
      setItems((current) => [...current, result.data.item]);
      setIngredientName('');
      setQuantity('');
      setAdding(false);
    } catch (error) {
      if (componentActiveRef.current) {
        setMutationError(
          error instanceof Error ? error.message : 'No se pudo guardar el artículo.'
        );
      }
    } finally {
      createInProgressRef.current = false;
      if (componentActiveRef.current) setIsCreating(false);
    }
  };

  const onToggleStatus = async (item: ShoppingItem) => {
    if (supermarketMode || busyItemIdsRef.current.has(item.id) || purchaseBusyRef.current || reloadRequiredRef.current) return;
    busyItemIdsRef.current.add(item.id);
    setBusyItemIds(new Set(busyItemIdsRef.current));
    setMutationError(null);
    const status = item.status === 'pending' ? 'purchased' : 'pending';
    try {
      const result = await safeFetch<{ item: ShoppingItem }>(
        `/api/shopping-list/${encodeURIComponent(item.id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ status }),
        }
      );
      if (!result.ok) throw new Error(result.error || 'No se pudo cambiar el estado.');
      if (!componentActiveRef.current) return;
      setItems((current) =>
        current.map((candidate) => (candidate.id === item.id ? result.data.item : candidate))
      );
    } catch (error) {
      if (componentActiveRef.current) {
        setMutationError(error instanceof Error ? error.message : 'No se pudo cambiar el estado.');
      }
    } finally {
      busyItemIdsRef.current.delete(item.id);
      if (componentActiveRef.current) setBusyItemIds(new Set(busyItemIdsRef.current));
    }
  };

  const onTransfer = async (item: ShoppingItem) => {
    if (supermarketMode || busyItemIdsRef.current.has(item.id) || purchaseBusyRef.current || reloadRequiredRef.current) return;
    if (!window.confirm(`¿Querés agregar ${item.ingredient_name} al inventario?`)) return;

    busyItemIdsRef.current.add(item.id);
    setBusyItemIds(new Set(busyItemIdsRef.current));
    setMutationError(null);
    try {
      const result = await safeFetch<{ item: ShoppingItem }>(
        `/api/shopping-list/${encodeURIComponent(item.id)}/inventory`,
        { method: 'POST', credentials: 'same-origin' }
      );
      if (!result.ok)
        throw new Error(result.error || 'No se pudo agregar el artículo al inventario.');
      if (!componentActiveRef.current) return;
      setItems((current) =>
        current.map((candidate) => (candidate.id === item.id ? result.data.item : candidate))
      );
    } catch (error) {
      if (componentActiveRef.current) {
        setMutationError(
          error instanceof Error ? error.message : 'No se pudo agregar el artículo al inventario.'
        );
      }
    } finally {
      busyItemIdsRef.current.delete(item.id);
      if (componentActiveRef.current) setBusyItemIds(new Set(busyItemIdsRef.current));
    }
  };

  const onDelete = async (item: ShoppingItem) => {
    if (supermarketMode || busyItemIdsRef.current.has(item.id) || purchaseBusyRef.current || reloadRequiredRef.current) return;
    if (!window.confirm(`¿Querés eliminar ${item.ingredient_name} de tu lista?`)) return;

    busyItemIdsRef.current.add(item.id);
    setBusyItemIds(new Set(busyItemIdsRef.current));
    setMutationError(null);
    try {
      const result = await safeFetch<{ ok: true }>(
        `/api/shopping-list/${encodeURIComponent(item.id)}`,
        {
          method: 'DELETE',
          credentials: 'same-origin',
        }
      );
      if (!result.ok) throw new Error(result.error || 'No se pudo eliminar el artículo.');
      if (!componentActiveRef.current) return;
      setItems((current) => current.filter((candidate) => candidate.id !== item.id));
    } catch (error) {
      if (componentActiveRef.current) {
        setMutationError(
          error instanceof Error ? error.message : 'No se pudo eliminar el artículo.'
        );
      }
    } finally {
      busyItemIdsRef.current.delete(item.id);
      if (componentActiveRef.current) setBusyItemIds(new Set(busyItemIdsRef.current));
    }
  };

  const registerPurchase = async (product: ConsolidatedShoppingProduct, actualQuantity: string, purchasePrice?:PurchasePrice) => {
    const result = await safeFetch<{
      items: ShoppingItem[];
      inventoryItem: { id: string; quantity: string; unit: string };
    }>('/api/shopping-list/purchase-group', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({
        groupKey: product.key,
        actualQuantity,
        ...(purchasePrice?{purchasePrice}:{}),
        rows: product.rows.map((row) => ({
          id: row.id,
          ingredientName: row.ingredient_name,
          quantity: row.quantity,
        })),
      }),
    });
    if (!result.ok) throw new Error(result.error || 'No se pudo registrar la compra.');
    if (!componentActiveRef.current) return result.data.inventoryItem;
    const updated = new Map(result.data.items.map((row) => [row.id, row]));
    setItems((current) => current.map((row) => updated.get(row.id) ?? row));
    setPaid(current=>{const next={...current};delete next[product.key];return next});
    // Never prefill a future purchase from a previous confirmation.
    setActualPurchaseQuantities((current) => {
      const next = { ...current };
      delete next[product.key];
      return next;
    });
    setActualPurchaseUnits((current) => {
      const next = { ...current };
      delete next[product.key];
      return next;
    });
    return result.data.inventoryItem;
  };

  const onConfirmPurchase = async (product: ConsolidatedShoppingProduct) => {
    if (
      purchaseBusyRef.current || reloadRequiredRef.current || createInProgressRef.current || busyItemIdsRef.current.size > 0 ||
      product.status !== 'pending' ||
      !product.purchaseQuantity ||
      product.needsReview ||
      product.rows.some((row) => busyItemIdsRef.current.has(row.id))
    )
      return;
    const enteredAmount = (actualPurchaseQuantities[product.key] ?? '').trim();
    const selectedUnit = actualPurchaseUnits[product.key] ?? product.unit ?? '';
    const actualQuantity = enteredAmount ? enteredAmount + ' ' + selectedUnit : '';
    const validationError = validateActualPurchaseQuantity(
      actualQuantity,
      product.unit,
      product.requiredAmount
    );
    if (validationError) {
      setMutationError(validationError);
      return;
    }
    const paidPrice=purchasePriceDraft(paid[product.key]);
    if(!paidPrice.ok){setMutationError(paidPrice.error);return;}
    if (
      !window.confirm(
        `¿Confirmás que compraste ${actualQuantity} de ${product.name}? Se registrará esa cantidad en el inventario.${paidPrice.price?' Precio total: '+paidPrice.price.currency+' '+paidPrice.price.amount+'.':''}`
      )
    )
      return;

    purchaseBusyRef.current = true;
    setPurchaseBusy(product.key);
    setMutationError(null);
    setPurchaseMessage(null);
    try {
      const inventoryItem = await registerPurchase(product, actualQuantity,paidPrice.price);
      if (!componentActiveRef.current) return;
      setPurchaseMessage(
        `${product.name}: ${inventoryItem.quantity} ${inventoryItem.unit} registrados en el inventario.`
      );
    } catch (error) {
      reloadRequiredRef.current = true;
      if (componentActiveRef.current) {
        setReloadRequired(true);
        setMutationError((error instanceof Error ? error.message : 'No se pudo confirmar la compra.') + ' Actualizá la lista antes de reintentar.');
      }
    } finally {
      purchaseBusyRef.current = false;
      if (componentActiveRef.current) setPurchaseBusy(null);
    }
  };

  const pendingItems = items.filter((item) => item.status === 'pending');
  const purchasedItems = items.filter((item) => item.status === 'purchased');
  const pendingProducts = consolidateShoppingItems(pendingItems);
  const purchasedProducts = consolidateShoppingItems(purchasedItems);
  const sections=shoppingSections(items);
  const spend=confirmedPurchaseSpend(items);
  const detailPending=filterShoppingProducts(sections.pending,query,category,false);
  const detailPurchased=filterShoppingProducts(listFilter==='transferred'?sections.transferred:listFilter==='purchased'?sections.purchased:purchasedProducts,query,category,false);
  const categories=supermarketGroups([...pendingProducts,...purchasedProducts]).map(g=>g.category);
  const renderGrouped=(products:ConsolidatedShoppingProduct[])=>supermarketGroups(products).map(g=><section key={g.category} className="grid gap-2"><h3 className="font-semibold text-bistro-action-secondary">{g.category}</h3>{renderProducts(g.products)}</section>);


  const onConfirmBatch = async (entries: BatchPurchase[]) => {
    if (!supermarketMode || purchaseBusyRef.current || reloadRequiredRef.current || createInProgressRef.current || busyItemIdsRef.current.size > 0) return;
    const drafts = Object.fromEntries(entries.map(({ product, actualQuantity, purchasePrice }) => {
      const split = actualQuantity.lastIndexOf(' ');
      return [product.key, { amount: actualQuantity.slice(0, split), unit: actualQuantity.slice(split + 1),...(purchasePrice?{paid:purchasePrice}:{}) }];
    }));
    const plan = buildSupermarketBatch(pendingProducts, drafts);
    if (!plan.ok || plan.entries.length !== entries.length) {
      setMutationError(plan.ok ? 'Revisá los productos seleccionados.' : plan.error);
      return;
    }
    if (!window.confirm('¿Registrar los ' + plan.entries.length + ' productos revisados y sus cantidades reales en tu despensa?')) return;
    purchaseBusyRef.current = true;
    setPurchaseBusy('supermarket-batch');
    setMutationError(null);
    setPurchaseMessage(null);
    let confirmed = 0;
    let failedName = '';
    try {
      for (const entry of plan.entries) {
        if (!componentActiveRef.current) return;
        failedName = entry.product.name;
        await registerPurchase(entry.product, entry.actualQuantity,entry.purchasePrice);
        confirmed++;
      }
      if (componentActiveRef.current) setPurchaseMessage(confirmed + ' productos registrados en el inventario.');
    } catch {
      reloadRequiredRef.current = true;
      if (componentActiveRef.current) {
        setReloadRequired(true);
        setMutationError(confirmed + ' de ' + plan.entries.length + ' productos confirmados. No se pudo comprobar ' + failedName + '. El resto no se envió. Actualizá la lista antes de reintentar.');
      }
    } finally {
      purchaseBusyRef.current = false;
      if (componentActiveRef.current) setPurchaseBusy(null);
    }
  };

  const renderPurchaseForm = (product: ConsolidatedShoppingProduct) => {
    if (product.status !== 'pending' || product.purchaseQuantity === null) return null;
    const busy = reloadRequired || purchaseBusy !== null || product.rows.some((row) => busyItemIds.has(row.id));
    const selectedUnit = actualPurchaseUnits[product.key] ?? product.unit ?? '';
    const unitOptions =
      product.unit === 'g'
        ? ['g', 'kg']
        : product.unit === 'ml'
          ? ['ml', 'l']
          : product.unit
            ? [product.unit]
            : [];
    const suggestedDraft = suggestedPurchaseDraft(product);
    return (
      <details className="mt-2 rounded-xl border border-bistro-border bg-white p-2"><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-bistro-action-primary">Registrar compra individual</summary><form
        onSubmit={(event) => {
          event.preventDefault();
          void onConfirmPurchase(product);
        }}
        className="mt-3 rounded-2xl border border-bistro-action-secondary/25 bg-bistro-surface-warm p-4"
      >
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-bistro-heading text-lg font-semibold text-bistro-text-primary">
            ¿Cuánto compraste realmente?
          </h4>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold text-bistro-text-secondary">
            Sin confirmar
          </span>
        </div>
        <p className="mb-3 text-sm text-bistro-text-secondary">
          Cantidad sugerida: <strong>{product.purchaseQuantity}</strong>. Ingresá la cantidad real
          con su unidad; la sugerencia no se registra automáticamente.
        </p>
        {suggestedDraft && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setActualPurchaseQuantities((current) => ({ ...current, [product.key]: suggestedDraft.amount }));
              setActualPurchaseUnits((current) => ({ ...current, [product.key]: suggestedDraft.unit }));
              setMutationError(null);
            }}
            className="mb-3 min-h-11 rounded-xl border border-bistro-action-primary px-3 text-sm font-semibold text-bistro-action-primary disabled:opacity-50"
          >
            Compré lo sugerido
          </button>
        )}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="grid min-w-40 flex-1 gap-1 text-sm font-semibold text-bistro-text-secondary">
            Cantidad realmente comprada
            <input
              aria-label={'Cantidad realmente comprada de ' + product.name}
              required
              inputMode="decimal"
              maxLength={48}
              value={actualPurchaseQuantities[product.key] ?? ''}
              disabled={busy}
              placeholder="Ej.: 1,5"
              onChange={(event) => {
                setActualPurchaseQuantities((current) => ({
                  ...current,
                  [product.key]: event.target.value,
                }));
                setMutationError(null);
              }}
              className="min-h-11 rounded-xl border border-bistro-border bg-white px-3 text-bistro-text-primary"
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold text-bistro-text-secondary">
            Unidad
            <select
              aria-label={'Unidad de compra de ' + product.name}
              value={selectedUnit}
              disabled={busy}
              onChange={(event) => {
                setActualPurchaseUnits((current) => ({
                  ...current,
                  [product.key]: event.target.value,
                }));
                setMutationError(null);
              }}
              className="min-h-11 rounded-xl border border-bistro-border bg-white px-3 text-bistro-text-primary"
            >
              {unitOptions.map((unit) => (
                <option key={unit} value={unit}>
                  {unit}
                </option>
              ))}
            </select>
          </label>
          <button
            type="submit"
            disabled={busy || !(actualPurchaseQuantities[product.key] ?? '').trim() || !purchasePriceDraft(paid[product.key]).ok}
            className="min-h-11 rounded-xl bg-bistro-action-primary px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {purchaseBusy === product.key ? 'Registrando...' : 'Confirmar compra e inventario'}
          </button>
        </div>
        <div className="mt-3"><PurchasePriceFields name={product.name} value={paid[product.key]??EMPTY_PURCHASE_PRICE} disabled={busy} onChange={value=>setPaid(current=>({...current,[product.key]:value}))}/></div>
        <p className="mt-3 text-xs text-bistro-text-secondary">
          Solo al confirmar se enviará la cantidad al servidor para registrar compra e inventario.
        </p>
      </form></details>
    );
  };

  const renderItems = (sectionItems: ShoppingItem[], product?: ConsolidatedShoppingProduct) =>
    sectionItems.map((item) => {
      const busy = reloadRequired || purchaseBusy !== null || busyItemIds.has(item.id);
      const alreadyTransferred = Boolean(item.transfer_inventory_item_id || item.transferred_at);
      const nextStatusLabel =
        item.status === 'pending' ? 'Marcar como comprado' : 'Marcar como pendiente';
      return (
        <article
          key={item.id}
          className="grid gap-3 rounded-xl border border-bistro-border bg-white p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,24rem)] sm:items-center"
        >
          <div className="min-w-0">
            <h3 className="break-words font-semibold text-bistro-text-primary">
              {item.ingredient_name}
            </h3>
            {item.quantity ? (
              <p className="mt-1 text-sm text-bistro-text-secondary">Cantidad: {item.quantity}</p>
            ) : null}
            {product?.itemKind === 'food' && item.status === 'pending' && !product.needsReview && product.requiredAmount !== null && product.unit && (
              <SmartMeasureQuantityHelp name={product.name} quantity={String(product.requiredAmount)} unit={product.unit} context="shopping" />
            )}
            {product?.actualPurchased && item.status === 'purchased' ? (
              <p className="mt-1 text-sm font-semibold text-bistro-success">
                Comprado e ingresado al inventario: {product.actualPurchased}
              </p>
            ) : null}
            {item.purchase_price && item.status==='purchased' && <p className="mt-1 text-sm font-semibold text-bistro-text-primary">Precio total de la compra: {item.purchase_price.currency} {item.purchase_price.amount}</p>}
            {product?.purchase && item.status === 'pending' ? (
              <p className="mt-1 text-sm font-semibold text-bistro-text-primary">
                Comprar: {product.purchase}
              </p>
            ) : null}
            {product?.needsReview && item.status === 'pending' ? (
              <p className="mt-1 text-sm text-bistro-danger">
                Revisar cantidad o presentación antes de comprar.
              </p>
            ) : null}
            <p className="mt-1 text-sm text-bistro-text-secondary">
              Estado: {item.status === 'pending' ? 'Pendiente' : 'Comprado'}
            </p>
            <p className="mt-1 text-xs text-bistro-text-secondary">
              {provenanceLabel(item.source)}
            </p>
          </div>
          <div className="flex min-w-0 flex-wrap gap-2 sm:max-w-96 sm:justify-end">
            {!alreadyTransferred ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onToggleStatus(item)}
                className="min-h-11 min-w-0 max-w-full rounded-xl border border-bistro-border px-3 text-left text-sm font-semibold text-bistro-action-primary whitespace-normal break-words hover:bg-bistro-page disabled:cursor-wait disabled:opacity-60"
              >
                {nextStatusLabel}
              </button>
            ) : null}
            <ShoppingTransferControls
              item={item}
              busy={busy}
              onTransfer={() => void onTransfer(item)}
            />
            {!alreadyTransferred ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onDelete(item)}
                className="min-h-11 min-w-0 max-w-full rounded-xl border border-bistro-danger/30 px-3 text-left text-sm font-semibold text-bistro-danger whitespace-normal break-words hover:bg-bistro-danger/10 disabled:cursor-wait disabled:opacity-60"
              >
                Eliminar {item.ingredient_name}
              </button>
            ) : null}
          </div>
        </article>
      );
    });

  const renderProducts = (products: ConsolidatedShoppingProduct[]) =>
    products.map((product) =>
      product.rows.length === 1 ? (
        <div key={product.key}>
          {renderItems(product.rows, product)}
          {renderPurchaseForm(product)}
        </div>
      ) : (
        <section
          key={product.key}
          aria-label={`${product.name} consolidado`}
          className="rounded-xl border border-bistro-border bg-white p-4"
        >
          <h3 className="font-semibold text-bistro-text-primary">{product.name}</h3>
          <p className="mt-1 text-sm text-bistro-text-secondary">Necesario: {product.required}</p>
          {product.itemKind === 'food' && product.status === 'pending' && !product.needsReview && product.requiredAmount !== null && product.unit && (
            <SmartMeasureQuantityHelp name={product.name} quantity={String(product.requiredAmount)} unit={product.unit} context="shopping" />
          )}
          {product.actualPurchased ? (
            <p className="mt-1 text-sm font-semibold text-bistro-success">
              Comprado e ingresado al inventario: {product.actualPurchased}
            </p>
          ) : null}
          {product.purchase && product.status === 'pending' ? (
            <p className="mt-1 text-sm font-semibold text-bistro-text-primary">
              Comprar: {product.purchase}
            </p>
          ) : null}
          {product.needsReview && product.status === 'pending' ? (
            <p className="mt-1 text-sm text-bistro-danger">
              Revisar cantidades antes de elegir una presentación.
            </p>
          ) : null}
          {renderPurchaseForm(product)}
          <details className="mt-3 rounded-lg border border-bistro-border p-3">
            <summary className="cursor-pointer text-sm font-semibold text-bistro-action-primary">
              Gestionar {product.rows.length} registros de origen
            </summary>
            <p className="my-2 text-xs text-bistro-text-secondary">
              La sugerencia de compra no cambia las cantidades originales ni el inventario. Las
              acciones de compra e inventario siguen disponibles por registro.
            </p>
            <div className="grid gap-2">{renderItems(product.rows)}</div>
          </details>
        </section>
      )
    );

  return (
    <main className="texture-paper min-h-screen bg-bistro-page px-4 py-6 text-bistro-text-primary md:px-6">
      <section className="mx-auto w-full max-w-5xl">
        {!receiptOpen && <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-bistro-inverse p-5 text-white shadow-sm sm:p-8">
          <div>
            <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-bistro-champagne"><ShoppingBasket size={18} aria-hidden="true"/>
              Todo listo para comprar
            </p>
            <h1 className="mt-2 font-bistro-heading text-3xl font-semibold sm:text-4xl">
              Lista de compras
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-bistro-cream">
              Organiza tus compras, tu presupuesto y lo que falta en casa.
            </p>
          </div>
          <Link
            href="/app"
            className="min-h-11 rounded-xl border border-white/40 px-3 py-2 text-sm font-semibold text-white hover:bg-white/10"
          >
            Volver
          </Link>
        </header>}

        {isLoading ? (
          <p role="status" className="mb-4 text-sm text-bistro-text-secondary">
            Cargando lista de compras...
          </p>
        ) : null}
        {loadError ? (
          <p
            role="alert"
            className="mb-4 rounded-xl border border-bistro-danger/30 bg-bistro-danger/10 px-3 py-2 text-sm text-bistro-danger"
          >
            {loadError}
          </p>
        ) : null}
        {purchaseMessage ? (
          <p
            role="status"
            className="mb-4 rounded-xl border border-bistro-border p-3 text-sm font-semibold text-bistro-success"
          >
            {purchaseMessage}
          </p>
        ) : null}
        {mutationError ? (
          <p
            role="alert"
            aria-live="assertive"
            className="mb-4 rounded-xl border border-bistro-danger/30 bg-bistro-danger/10 px-3 py-2 text-sm text-bistro-danger"
          >
            {mutationError}
          </p>
        ) : null}

        {!receiptOpen && <nav aria-label="Área de compras" className="mb-5 grid grid-cols-2 gap-2 sm:gap-3">
          {([{id:'shopping', title:'Comprar ahora', icon:ShoppingCart},{id:'economy', title:'Economía familiar', icon:Wallet}] as const).map(({id,title,icon:Icon}) => (
            <button key={id} type="button" aria-pressed={view===id} disabled={navigationBusy || isLoading || !!loadError} onClick={()=>openView(id)}
              className={'flex min-h-20 min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border px-2 py-3 text-center text-sm font-semibold sm:min-h-16 sm:flex-row sm:text-base '+(view===id?'border-bistro-inverse bg-bistro-inverse text-white':'border-bistro-border bg-white text-bistro-text-primary')+' disabled:opacity-60'}>
              <Icon size={24} aria-hidden="true" className={view===id?'text-bistro-champagne':'text-bistro-action-primary'}/>{title}
            </button>
          ))}
        </nav>}
        {reloadRequired && <button type="button" onClick={()=>window.location.reload()} className="mb-4 min-h-11 rounded-xl bg-bistro-action-primary px-4 font-semibold text-white">Actualizar lista</button>}
        {view==='economy' && !isLoading && !loadError ? (
          economyTool===null ? <EconomyOverview data={overview} disabled={navigationBusy} onOpen={tool=>openView('economy',tool)}/> : (
            <section className="grid gap-3" aria-label={economyTools.find(t=>t.id===economyTool)?.title}>
              <button type="button" disabled={navigationBusy} onClick={()=>openView('economy')} className="flex min-h-11 items-center gap-2 text-left text-sm font-semibold text-bistro-action-primary disabled:opacity-50"><ArrowLeft size={18} aria-hidden="true"/> Volver a economía familiar</button>
              {economyTool==='budget' && <BudgetPreview onSaved={()=>setEconomyRevision(v=>v+1)} onBusyChange={setEconomyBusy}/>}
              {economyTool==='spend' && (overview ? <MonthlyPurchaseSpend timeZone={economyZone}/> : <p role="status">Consultando gastos…</p>)}
              {economyTool==='seasonal' && <SeasonalGuide items={items} disabled={navigationBusy} onChoose={chooseSeasonal}/>}
              {economyTool==='prices' && <PurchasePriceHistory/>}
              {economyTool==='savings' && (overview ? <SavingsIndicators timeZone={economyZone}/> : <p role="status">Consultando gastos…</p>)}
              {economyTool==='restock' && (overview ? <Replenishment timeZone={economyZone} disabled={navigationBusy && !economyBusy} onBusyChange={setEconomyBusy} onAdded={item=>setItems(current=>current.some(row=>row.id===item.id)?current:[...current,item])}/> : <p role="status">Consultando despensa…</p>)}
            </section>
          )
        ) : null}
        {view==='shopping' && receiptOpen && <>
          <button type="button" disabled={navigationBusy} onClick={()=>openView('shopping')} className="mb-3 flex min-h-11 items-center gap-2 font-semibold text-bistro-action-primary disabled:opacity-50"><ArrowLeft size={18} aria-hidden="true"/> Salir del escáner</button>
          <ReceiptScanner timeZone={economyZone} onBusyChange={setEconomyBusy} onDirtyChange={setReceiptDirty} onImported={refreshImportedReceipt} onClose={()=>{setReceiptOpen(false);setReceiptDirty(false);if(reloadRequiredRef.current)window.location.reload();}}/>
        </>}
        {view==='shopping' && !receiptOpen && <>
        {!isLoading && !loadError && <button type="button" disabled={navigationBusy} onClick={openReceipt} className="mb-4 flex w-full items-center gap-3 rounded-2xl bg-bistro-inverse p-4 text-left text-white shadow-sm disabled:opacity-60"><span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/10 text-bistro-champagne"><Camera size={26} aria-hidden="true"/></span><span className="min-w-0 flex-1"><strong className="block text-lg">Escanear factura</strong><span className="block text-sm text-bistro-cream">Fotografía tu ticket y registra tu compra.</span></span><ChevronRight size={22} aria-hidden="true" className="shrink-0 text-bistro-champagne"/></button>}
        {!isLoading && !loadError && <a href="/offline-shopping.html" aria-disabled={navigationBusy || hasSelections} onClick={event=>{if(navigationBusy || hasSelections)event.preventDefault();}} className="mb-4 flex w-full items-center gap-3 rounded-2xl border border-bistro-border bg-white p-4 text-left text-bistro-action-primary shadow-sm aria-disabled:opacity-60"><WifiOff size={25} aria-hidden="true" className="shrink-0"/><span className="min-w-0 flex-1"><strong className="block">Compras sin conexión</strong><span className="block text-sm text-bistro-text-secondary">Prepara tu lista antes de salir al supermercado.</span></span><ChevronRight size={20} aria-hidden="true"/></a>}
        {!isLoading && !loadError && <HouseholdMarket items={items} disabled={navigationBusy || hasSelections} onAdded={refreshImportedReceipt} onBusyChange={setEconomyBusy}/>}
        {!isLoading && !loadError && <EconomyOverview compact data={overview} disabled={navigationBusy} onOpen={()=>openView('economy')}/>}
        {!isLoading && !loadError && items.length === 0 ? (
          <section
            aria-labelledby="empty-shopping-title"
            className="mb-6 rounded-3xl border border-bistro-border bg-white p-6 text-center shadow-sm sm:p-8"
          >
            <div
              aria-hidden="true"
              className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-bistro-surface-warm text-2xl"
            >
              🛒
            </div>
            <h2
              id="empty-shopping-title"
              className="mt-4 font-bistro-heading text-2xl font-semibold text-bistro-text-primary"
            >
              Tu lista está vacía
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-bistro-text-secondary">
              Cuando agregues ingredientes o confirmes los faltantes de un menú, aparecerán aquí.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <a
                href="#shopping-ingredient-name"
                onClick={() => setAdding(true)}
                className="inline-flex min-h-11 items-center rounded-xl bg-bistro-action-primary px-5 text-sm font-semibold text-white"
              >
                Agregar ingrediente
              </a>
              <Link
                href="/meal-planner"
                className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-5 text-sm font-semibold text-bistro-action-primary hover:bg-bistro-page"
              >
                Ver planificador
              </Link>
            </div>
            <p className="mt-5 text-xs text-bistro-text-secondary">
              Las cantidades de compra se confirman antes de registrarlas en el inventario.
            </p>
          </section>
        ) : null}

        {!isLoading && !loadError && (
          <div className="mb-4 flex flex-wrap gap-2">
            <button type="button" aria-pressed={supermarketMode} disabled={purchaseBusy !== null || isCreating || busyItemIds.size > 0 || reloadRequired} onClick={() => {
              if (!supermarketMode || !hasSelections || window.confirm('¿Volver a la lista detallada? Las selecciones sin confirmar no se guardarán.')) { setHasSelections(false); setSupermarketMode((current) => !current); }
            }} className="min-h-12 w-full rounded-xl bg-bistro-action-primary px-4 font-semibold text-white disabled:opacity-50 sm:w-auto">
              {supermarketMode ? 'Historial y gestión de compras' : 'Abrir modo supermercado'}
            </button>

          </div>
        )}
        {!isLoading && !loadError && supermarketMode && items.length > 0 && <button type="button" onClick={() => setAdding(v => !v)} disabled={hasSelections || purchaseBusy !== null || reloadRequired} aria-expanded={adding} className="mb-3 min-h-11 w-full rounded-xl border border-bistro-border bg-white px-3 text-sm font-semibold text-bistro-action-primary disabled:opacity-50">{adding ? 'Ocultar formulario' : '+ Agregar producto'}</button>}
        {(!supermarketMode || adding || (!isLoading && !loadError && items.length === 0)) && (
        <form
          onSubmit={(event) => void onCreate(event)}
          className="mb-5 grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:grid-cols-[1fr_1fr_auto] sm:items-end sm:p-5"
        >
          <label className="grid gap-1 text-sm font-semibold text-bistro-text-secondary">
            Ingrediente
            <input
              id="shopping-ingredient-name"
              required
              placeholder="Ej. arroz, huevos…"
              value={ingredientName}
              onChange={(event) => setIngredientName(event.target.value)}
              className="h-11 min-w-0 rounded-xl border border-bistro-border bg-white px-3 text-base text-bistro-text-primary outline-none focus:border-bistro-action-primary"
            />
          </label>
          <label className="grid gap-1 text-sm font-semibold text-bistro-text-secondary">
            Cantidad (opcional)
            <input
              id="shopping-quantity"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              className="h-11 min-w-0 rounded-xl border border-bistro-border bg-white px-3 text-base text-bistro-text-primary outline-none focus:border-bistro-action-primary"
            />
          </label>
          <button
            type="submit"
            disabled={isCreating || purchaseBusy !== null || reloadRequired || hasSelections}
            className="h-11 rounded-xl bg-bistro-action-primary px-4 font-semibold text-white hover:bg-bistro-action-primary-hover disabled:cursor-wait disabled:opacity-60"
          >
            {isCreating ? 'Agregando...' : 'Agregar'}
          </button>
        </form>)}

        {!supermarketMode && <details className="group mb-5 rounded-xl border border-bistro-border bg-white px-3 py-2 text-sm text-bistro-text-secondary">
          <summary className="min-h-10 cursor-pointer py-2 font-semibold text-bistro-action-primary">
            Cómo funcionan las cantidades y el inventario
          </summary>
          <div className="mt-2 border-t border-bistro-border pt-3">
            <p className="mb-3 text-sm text-bistro-text-secondary">
              Los ingredientes equivalentes se muestran juntos. «Necesario» conserva lo que
              requieren las recetas; «Comprar» sugiere envases completos cuando hay una presentación
              conocida. No se modifica la cantidad guardada ni se añade inventario automáticamente.
            </p>
            <p className="mb-5 text-sm text-bistro-text-secondary">
              Cuando compres un producto, marcalo como comprado y después elegí «Agregar al
              inventario» para registrar lo que ya tenés en casa.{' '}
              <Link
                href="/recipes/inventory"
                className="font-semibold text-bistro-action-primary underline underline-offset-4"
              >
                Ver mi inventario
              </Link>
            </p>
          </div>
        </details>}
        {!isLoading&&!loadError&&spend.total>0&&<section className="mb-4 rounded-xl border border-bistro-border bg-white p-4"><h2 className="font-semibold">Gasto registrado en la lista</h2>{spend.subtotals.map(t=><p key={t.currency} className="text-xl font-semibold text-bistro-action-primary">{t.currency} {t.amount}</p>)}<p className="text-sm text-bistro-text-secondary">{spend.covered} de {spend.total} compras físicas con precio informado. No es un total de período ni incluye importes desconocidos.</p></section>}
        {!isLoading&&!loadError&&!supermarketMode&&<div className="mb-4 grid gap-3">
          <div role="group" aria-label="Estado de la lista de compras" className="grid grid-cols-3 gap-1">
            {([{value:'pending',label:'Por comprar',count:sections.pending.length},{value:'purchased',label:'Comprados sin ingresar',count:sections.purchased.length},{value:'transferred',label:'Ingresados en despensa',count:sections.transferred.length}] as const).map(t=><button key={t.value} type="button" aria-pressed={listFilter===t.value} onClick={()=>{setListFilter(old=>old===t.value?'all':t.value);setQuery('');setCategory('')}} className={'flex min-h-20 min-w-0 flex-col items-center justify-center rounded-xl border p-2 text-xs font-semibold '+(listFilter===t.value?'border-bistro-action-secondary bg-bistro-surface-warm':'border-bistro-border bg-white')}><strong className="text-2xl">{t.count}</strong>{t.label}</button>)}
          </div>
          <section className="grid gap-2 rounded-xl border border-bistro-border bg-white p-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-semibold">Buscar producto<span className="relative"><Search size={17} aria-hidden="true" className="absolute left-3 top-3.5"/><input type="search" value={query} onChange={e=>setQuery(e.target.value)} className="min-h-11 w-full min-w-0 rounded-xl border border-bistro-border pl-9 pr-2 text-base"/></span></label>
            <label className="grid gap-1 text-sm font-semibold">Categoría<select aria-label="Categoría de la lista" value={category} onChange={e=>setCategory(e.target.value)} className="min-h-11 min-w-0 rounded-xl border border-bistro-border px-2 text-base"><option value="">Todas las categorías</option>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
            {(query||category||listFilter!=='all')&&<button type="button" onClick={()=>{setQuery('');setCategory('');setListFilter('all')}} className="min-h-11 text-left text-sm font-semibold text-bistro-action-primary underline">Limpiar filtros</button>}
          </section>
        </div>}
        {supermarketMode&&!isLoading&&!loadError&&<div className="mb-3 rounded-xl border border-bistro-border bg-white p-3 text-sm"><strong>{sections.transferred.length}</strong> productos ingresados en despensa · <strong>{sections.purchased.length}</strong> comprados sin ingresar. <p className="mt-1 text-xs text-bistro-text-secondary">En Historial y gestión de compras puedes gestionar las compras ya registradas.</p></div>}
        <div className="grid gap-6">
          {supermarketMode ? (!isLoading && !loadError && (
            <SupermarketMode products={pendingProducts} busy={purchaseBusy !== null || isCreating || busyItemIds.size > 0} reloadRequired={reloadRequired} onConfirm={onConfirmBatch} onSelectionChange={setHasSelections} />
          )) : (
          <section hidden={listFilter!=='all'&&listFilter!=='pending'} aria-labelledby="pending-heading" className="space-y-3">
            <h2 id="pending-heading" className="text-xl font-semibold">
              Pendientes ({pendingProducts.length})
            </h2>
            {detailPending.length > 0 ? (
              <div className="grid gap-3">{renderGrouped(detailPending)}</div>
            ) : (
              <p className="rounded-xl border border-bistro-border bg-white/70 p-4 text-sm text-bistro-text-secondary">
                {pendingItems.length?'No hay coincidencias con estos filtros.':'No tenés compras pendientes.'}
              </p>
            )}
          </section>
          )}

          {!supermarketMode && (
          <section hidden={listFilter==='pending'} aria-labelledby="purchased-heading" className="space-y-3">
            <h2 id="purchased-heading" className="text-xl font-semibold">
              {listFilter==='transferred'?'Ingresados en despensa ('+sections.transferred.length+')':listFilter==='purchased'?'Comprados sin ingresar ('+sections.purchased.length+')':'Comprados ('+purchasedProducts.length+')'}
            </h2>
            {detailPurchased.length > 0 ? (
              <div className="grid gap-3">{renderGrouped(detailPurchased)}</div>
            ) : (
              <p className="rounded-xl border border-bistro-border bg-white/70 p-4 text-sm text-bistro-text-secondary">
                {purchasedItems.length?'No hay coincidencias con estos filtros.':'No hay compras marcadas como realizadas.'}
              </p>
            )}
          </section>
          )}
        </div>
        </>}
      </section>
    </main>
  );
}
