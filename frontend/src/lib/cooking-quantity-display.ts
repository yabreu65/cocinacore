/** Readable quantities for the cooking preview. Calculation retains full precision. */
export function cookingQuantityLabel(value: number, unit: string): string {
  if (!Number.isFinite(value) || value < 0) return '—';
  const rounded = Math.round(value * 100) / 100;
  const tiny = value > 0 && rounded === 0;
  const amount = new Intl.NumberFormat('es-AR', tiny
    ? { maximumSignificantDigits: 3 } : { maximumFractionDigits: 2 }).format(value);
  const approximate = !tiny && Math.abs(rounded - value) > 1e-9;
  const plurals: Record<string, string> = {
    unidad: 'unidades', cucharada: 'cucharadas', cucharadita: 'cucharaditas',
    taza: 'tazas', porción: 'porciones',
  };
  const label = (value === 0 || value > 1) && Object.hasOwn(plurals, unit) ? plurals[unit] : unit;
  return (approximate ? '≈ ' : '') + amount + (label && label !== 'unknown' ? ' ' + label : '');
}
