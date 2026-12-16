export type Storage = 'fridge' | 'freezer';
export type Leftover = {
  id: string;
  revision?: number;
  name: string;
  portions: number;
  preparedAt: string;
  storage: Storage;
  coldChainConfirmed: boolean;
};
export type LeftoverDraft = Omit<Leftover, 'id' | 'revision'>;
export type Priority = 'today' | 'frozen' | 'review';
export function priority(item: LeftoverDraft, now = Date.now()): Priority {
  const prepared = Date.parse(item.preparedAt);
  if (!Number.isFinite(prepared) || prepared > now || !item.coldChainConfirmed) return 'review';
  if (item.storage === 'freezer') return 'frozen';
  return now - prepared < 24 * 3600000 ? 'today' : 'review';
}
export function validateDraft(item: LeftoverDraft, now = Date.now()): string | null {
  if (!item.name.trim() || item.name.trim().length > 100 || /[\u0000-\u001f\u007f]/.test(item.name))
    return 'Escribe el nombre de la comida (máximo 100 caracteres).';
  if (!Number.isInteger(item.portions) || item.portions < 1 || item.portions > 50)
    return 'Indica de 1 a 50 porciones.';
  const when = Date.parse(item.preparedAt);
  if (!Number.isFinite(when) || when > now)
    return 'Indica cuándo preparaste la comida, sin fechas futuras.';
  if (item.storage !== 'fridge' && item.storage !== 'freezer')
    return 'Indica dónde guardaste la comida.';
  return null;
}
export function localDateTime(now: Date): string {
  const y = now.getFullYear(),
    m = String(now.getMonth() + 1).padStart(2, '0'),
    d = String(now.getDate()).padStart(2, '0');
  return (
    y +
    '-' +
    m +
    '-' +
    d +
    'T' +
    String(now.getHours()).padStart(2, '0') +
    ':' +
    String(now.getMinutes()).padStart(2, '0')
  );
}
