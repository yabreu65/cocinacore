export type HouseholdCounts = { adult: number; older: number; teen: number; child: number };
export type ProfileDraft = {
  household: HouseholdCounts;
  diet: string;
  otherDiet: string;
  restrictions: string[];
  otherRestrictions: string[];
  allergies: string[];
  otherAllergies: string[];
  likes: string[];
  dislikes: string[];
  cuisines: string[];
  otherCuisines: string[];
  equipment: string[];
  otherEquipment: string[];
  level: string;
  timeMinutes: number | null;
  goals: string[];
};
export type SectionId = 'household' | 'safety' | 'tastes' | 'kitchen' | 'time' | 'goals';
export const emptyDraft: ProfileDraft = {
  household: { adult: 0, older: 0, teen: 0, child: 0 }, diet: 'unspecified', otherDiet: '',
  restrictions: [], otherRestrictions: [], allergies: [], otherAllergies: [],
  likes: [], dislikes: [], cuisines: [], otherCuisines: [], equipment: [], otherEquipment: [],
  level: 'unspecified', timeMinutes: null, goals: [],
};
export const sectionFields = {
  household: ['household'],
  safety: ['diet','otherDiet','restrictions','otherRestrictions','allergies','otherAllergies'],
  tastes: ['likes','dislikes','cuisines','otherCuisines'],
  kitchen: ['equipment','otherEquipment','level'],
  time: ['timeMinutes'],
  goals: ['goals'],
} as const satisfies Record<SectionId, readonly (keyof ProfileDraft)[]>;

export function householdTotal(counts: HouseholdCounts) {
  return Object.values(counts).reduce((sum, value) => sum + value, 0);
}
export function changeCount(counts: HouseholdCounts, key: keyof HouseholdCounts, delta: 1 | -1): HouseholdCounts {
  if (delta === 1 && householdTotal(counts) >= 12 || delta === -1 && counts[key] === 0) return counts;
  return { ...counts, [key]: counts[key] + delta };
}
export function normalizedLabel(value: string) {
  return value.trim().replace(/\s+/g,' ').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
}
export function addLabel(values: string[], input: string, limit = 20): string[] {
  const value = input.trim().replace(/\s+/g,' ');
  if (!value || value.length > 80 || values.length >= limit || values.some(v => normalizedLabel(v) === normalizedLabel(value))) return values;
  return [...values,value];
}
export function sectionChanged(section: SectionId, a: ProfileDraft, b: ProfileDraft) {
  return sectionFields[section].some(key => JSON.stringify(a[key]) !== JSON.stringify(b[key]));
}
export function mergeSection(section: SectionId, previous: ProfileDraft, draft: ProfileDraft): ProfileDraft {
  return Object.assign({}, previous, Object.fromEntries(sectionFields[section].map(key=>[key,draft[key]])));
}
export function validateSection(section: SectionId, draft: ProfileDraft): string | null {
  if (section === 'safety' && draft.diet === 'other' && !draft.otherDiet.trim()) return 'Especificá tu tipo de alimentación.';
  if (section === 'time' && draft.timeMinutes !== null && (!Number.isInteger(draft.timeMinutes) || draft.timeMinutes < 5 || draft.timeMinutes > 240)) return 'Elegí un tiempo entre 5 y 240 minutos.';
  if (section === 'tastes' && draft.likes.some(like=>draft.dislikes.some(dislike=>normalizedLabel(like)===normalizedLabel(dislike)))) return 'Un ingrediente no puede estar en favoritos y no deseados al mismo tiempo.';
  if (section === 'household' && (householdTotal(draft.household)>12 || Object.values(draft.household).some(n=>!Number.isInteger(n)||n<0))) return 'Configurá hasta 12 comensales.';
  return null;
}
