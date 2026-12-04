import { INVENTORY_CURRENCIES } from '@/lib/inventory/inventory-price';
import { purchasePriceDraft, type PurchasePriceDraft } from '@/lib/inventory/purchase-price';
export const EMPTY_PURCHASE_PRICE = { amount: '', currency: '' };
export function PurchasePriceFields({
  name,
  value,
  onChange,
  disabled,
}: {
  name: string;
  value: PurchasePriceDraft;
  onChange: (value: PurchasePriceDraft) => void;
  disabled: boolean;
}) {
  const validation = purchasePriceDraft(value);
  return (
    <div className="grid gap-2 rounded-xl bg-bistro-page p-3">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
        <label className="grid gap-1 text-sm font-semibold">
          Precio total pagado (opcional)
          <input
            aria-label={'Precio total de ' + name}
            inputMode="decimal"
            maxLength={11}
            placeholder="Sin registrar"
            value={value.amount}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, amount: e.target.value })}
            className="min-h-11 min-w-0 rounded-lg border border-bistro-border bg-white px-2 text-base"
          />
        </label>
        <label className="grid gap-1 text-sm font-semibold">
          Moneda
          <select
            aria-label={'Moneda de ' + name}
            value={value.currency}
            disabled={disabled}
            onChange={(e) => onChange({ ...value, currency: e.target.value })}
            className="min-h-11 rounded-lg border border-bistro-border bg-white px-2 text-base"
          >
            <option value="">Elegir</option>
            {INVENTORY_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-xs text-bistro-text-secondary">
        Importe de toda la cantidad comprada, no por kg o unidad. Dejá ambos campos vacíos si no
        conocés el precio.
      </p>
      {!validation.ok && <p className="text-sm text-bistro-danger">{validation.error}</p>}
    </div>
  );
}
