import { normalizeInventoryName } from '@/lib/inventory/normalize-inventory';
import { inventoryStockState } from '@/lib/inventory/inventory-input';
import { expiryState, type OverviewItem } from '@/lib/inventory/inventory-overview';
import { pantryStockSummary } from '@/lib/inventory/pantry-groups';

export function pantryChoices(rows: readonly OverviewItem[], today: Date) {
  const groups = new Map<string, OverviewItem[]>();
  for (const row of rows) {
    const name = row.ingredient_name.trim();
    if (!name || name.length > 200 || /[\r\n]/.test(name)) continue;
    const key = normalizeInventoryName(name);
    if (!key) continue;
    const expiry = expiryState(row.expiration_date, today);
    const stock = inventoryStockState(row.quantity, row.unit, null);
    // Exclude known expired, invalid dates and zero stock from suggestions.
    if (expiry === 'expired' || expiry === 'invalid' || stock === 'agotado') continue;
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  return [...groups]
    .map(([key, lots]) => {
      const summary = pantryStockSummary(lots, today);
      return {
        key,
        name: lots[0].ingredient_name.trim(),
        quantity: summary.text,
        needsReview: summary.unknown > 0 || summary.undated > 0,
        soon: summary.soon > 0,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}
export function togglePantryIngredient(text: string, name: string): string {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const key = normalizeInventoryName(name);
  if (!key || name.length > 200 || /[\r\n]/.test(name)) return text;
  if (lines.some((line) => normalizeInventoryName(line) === key))
    return lines.filter((line) => normalizeInventoryName(line) !== key).join('\n');
  return lines.length >= 30 ? text : [...lines, name.trim()].join('\n');
}
