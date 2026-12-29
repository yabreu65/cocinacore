import {
  readInventoryPrice,
  validatePriceReference,
  type InventoryPriceReference,
  type InventoryCurrency,
  type StoredInventoryPrice,
} from './inventory-price';
import { normalizeInventoryUnit } from './inventory-input';

export type QuickPriceItem = StoredInventoryPrice & {
  id: string;
  ingredient_name: string;
  unit: string | null;
  quantity: string | null;
  expiration_date: string | null;
  revision: string;
};

export type QuickPriceDraft = {
  revision: string;
  amount: string;
  currency: string;
  referenceQuantity: string;
  referenceUnit: string;
};

export function initialQuickPrice(item: QuickPriceItem, preferredCurrency: string): QuickPriceDraft {
  const stored = readInventoryPrice(item);
  if (stored.status === 'known') return { ...stored.price, amount: '', revision: item.revision };
  const unit = normalizeInventoryUnit(item.unit);
  return {
    amount: '',
    revision: item.revision,
    currency: preferredCurrency,
    referenceQuantity: unit ? '1' : '',
    referenceUnit: unit ?? '',
  };
}

/** Fill only missing currencies. Existing references and explicit choices remain unchanged. */
export function fillMissingQuickCurrencies(
  drafts: Readonly<Record<string, QuickPriceDraft>>, currency: InventoryCurrency
): Record<string, QuickPriceDraft> {
  return Object.fromEntries(Object.entries(drafts).map(([id, draft]) => [
    id, draft.currency ? draft : { ...draft, currency },
  ]));
}

export type QuickPriceJob = { id: string; revision: string; priceReference: InventoryPriceReference };

export function prepareQuickPrices(items: readonly QuickPriceItem[], drafts: Readonly<Record<string, QuickPriceDraft>>) {
  const jobs: QuickPriceJob[] = [];
  const errors: Record<string, string> = {};
  for (const item of items) {
    const draft = drafts[item.id];
    if (!draft || !draft.amount.trim()) continue;
    // A single separator before three digits is ambiguous in Spanish locales.
    if ([draft.amount, draft.referenceQuantity].some(value => /^[1-9]\d{0,2}[.,]\d{3}$/.test(value.trim()))) {
      errors[item.id] = 'Escribí los miles sin separador, por ejemplo 2500. Para decimales, evitá la forma ambigua 2.500.';
      continue;
    }
    const price = validatePriceReference(draft);
    if (!price.ok) {
      errors[item.id] = price.error;
      continue;
    }
    jobs.push({ id: item.id, revision: draft.revision, priceReference: price.price });
  }
  return { jobs, errors };
}

export type QuickPriceResult<T> =
  | { id: string; status: 'saved'; item: T }
  | { id: string; status: 'invalid' | 'review'; message: string };

/** Each existing price is updated independently with its own revision. Never retry an uncertain write. */
export async function runQuickPriceUpdates<T>(
  jobs: readonly QuickPriceJob[],
  send: (job: QuickPriceJob) => Promise<{ ok: true; item: T } | { ok: false; status: number; error: string }>,
  onResult: (result: QuickPriceResult<T>) => void
): Promise<void> {
  for (const [index, job] of jobs.entries()) {
    let stop = false;
    let result: QuickPriceResult<T>;
    try {
      const response = await send(job);
      stop = !response.ok && (response.status === 401 || response.status === 403 || response.status === 429 || response.status >= 500);
      result = response.ok
        ? { id: job.id, status: 'saved', item: response.item }
        : { id: job.id, status: response.status === 400 ? 'invalid' : 'review', message: response.error };
    } catch {
      stop = true;
      result = { id: job.id, status: 'review', message: 'No se pudo confirmar el guardado. Recargá el precio antes de reintentar.' };
    }
    onResult(result);
    if (stop) {
      for (const pending of jobs.slice(index + 1)) {
        onResult({ id: pending.id, status: 'invalid', message: 'No se intentó guardar este precio. Volvé a intentarlo cuando se resuelva el error.' });
      }
      return;
    }
  }
}
