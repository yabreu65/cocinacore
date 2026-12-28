'use client';

import { useState } from 'react';
import SmartMeasureQuantityHelp from '@/app/recipes/smartmeasure/SmartMeasureQuantityHelp';

const field = 'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 text-base';

export default function SmartMeasureBudgetCalculator() {
  const [name, setName] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('cucharada');
  return <details className="rounded-xl border border-bistro-border p-3">
    <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-bistro-action-primary">Calcular costo de un ingrediente</summary>
    <div className="grid gap-3">
      <p className="text-sm text-bistro-text-secondary">Elegí una cantidad de volumen para estimar sus gramos y su costo de referencia.</p>
      <label className="grid gap-1 text-sm font-semibold">Ingrediente
        <input className={field} maxLength={100} value={name} onChange={e => setName(e.target.value)} placeholder="Ej. harina de trigo" />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Cantidad
        <input className={field} inputMode="decimal" maxLength={48} value={quantity} onChange={e => setQuantity(e.target.value)} placeholder="Ej. 1,5" />
      </label>
      <label className="grid gap-1 text-sm font-semibold">Unidad
        <select className={field} value={unit} onChange={e => setUnit(e.target.value)}>
          {['cucharada', 'cucharadita', 'taza', 'ml', 'l'].map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </label>
      <SmartMeasureQuantityHelp name={name} quantity={quantity} unit={unit} context="budget" />
    </div>
  </details>;
}
