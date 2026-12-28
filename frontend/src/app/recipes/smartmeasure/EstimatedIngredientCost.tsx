'use client';

import { useState } from 'react';
import { estimateMeasureCost } from '@/lib/smartmeasure/budget-estimate';
import { INVENTORY_CURRENCIES, isInventoryCurrency, type InventoryCurrency } from '@/lib/inventory/inventory-price';

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 text-base';

export default function EstimatedIngredientCost({ grams }: {
  grams: { numerator: string; denominator: string };
}) {
  const [price, setPrice] = useState('');
  const [currency, setCurrency] = useState<InventoryCurrency | ''>('');
  const cost = estimateMeasureCost(grams, price);
  return <section aria-label="Costo orientativo" className="grid gap-2 rounded-xl border border-bistro-border bg-white p-3">
    <p className="text-sm font-semibold">Costo orientativo</p>
    <p className="text-xs text-bistro-text-secondary">Ingresá tu precio de referencia por kilogramo para estimar el costo de esta cantidad.</p>
    <label className="grid gap-1 text-sm font-semibold">Precio por kg
      <input inputMode="decimal" maxLength={24} value={price} onChange={e => setPrice(e.target.value)} className={field} placeholder="Ej. 2400" />
    </label>
    <label className="grid gap-1 text-sm font-semibold">Moneda del precio
      <select className={field} value={currency} onChange={e => setCurrency(isInventoryCurrency(e.target.value) ? e.target.value : '')}>
        <option value="">Elegí una moneda</option>
        {INVENTORY_CURRENCIES.map(code => <option key={code} value={code}>{code}</option>)}
      </select>
    </label>
    <div aria-live="polite" className="text-sm">
      {price && cost === null && <p role="alert" className="text-bistro-danger">Ingresá un precio válido mayor que cero.</p>}
      {cost !== null && currency && <p className="font-semibold">Costo estimado {currency} {new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(cost)}</p>}
    </div>
    <p className="text-xs text-bistro-text-secondary">Esta consulta no registra gastos ni modifica el presupuesto.</p>
  </section>;
}
