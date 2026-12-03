import { effectiveHardRestrictions, mobileSectionsForProfile, mobileSoftPreferences } from '@/lib/profile/mobile/effective-profile';
import { kitchenEquipmentLabels } from '@/lib/profile/kitchen-equipment';
import { readHardRestrictionList } from '@/lib/profile/culinary-profile-contract';
import type { UserCulinaryProfileRow } from '@/lib/db/types';
import type { UserCulinaryProfileTermWithLabel } from '@/lib/db/repositories/culinaryProfileRepository';

const EMPTY_PROFILE_MARKER = 'Sin perfil culinario configurado.';
const MAX_LEVEL_LENGTH = 50;
const MAX_TERM_LABEL_LENGTH = 100;
const MAX_VALUES_PER_FIELD = 12;
const MAX_HOUSEHOLD_MEMBERS = 20;
const MAX_PROFILE_ALLERGY_AND_DISLIKE_VALUES = 20;
const MAX_AVAILABLE_TIME_MINUTES = 24 * 60;

type ProfileContextField = 'identity' | 'preferred' | 'avoid' | 'goals';

export interface PersistedMealPlanProfileContext {
  identity: string[];
  preferred: string[];
  avoid: string[];
  goals: string[];
  level?: string;
  availableTimeMinutes?: number;
  allergies?: string[];
  dislikedIngredients?: string[];
  kitchenEquipment?: string[];
  householdCounts?: { adult: number; teen: number; child: number; older?: number };
}

function normalizeValue(value: string, maxLength: number): string {
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function normalizeStringList(
  values: readonly string[],
  maxValues = MAX_VALUES_PER_FIELD
): string[] {
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const value of values) {
    const item = normalizeValue(value, MAX_TERM_LABEL_LENGTH);
    const key = item.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    if (!item || seen.has(key) || normalized.length >= maxValues) continue;
    seen.add(key);
    normalized.push(item);
  }
  return normalized;
}

export function buildPersistedMealPlanProfileContext(
  profile: UserCulinaryProfileRow | null,
  terms: readonly UserCulinaryProfileTermWithLabel[],
  userId: string,
  tenantId: string
): PersistedMealPlanProfileContext | null {
  if (!profile || profile.user_id !== userId || profile.tenant_id !== tenantId) {
    return null;
  }

  const mobile = mobileSectionsForProfile(profile);
  const hard = effectiveHardRestrictions(profile, terms.filter(term=>term.user_id===userId));
  if (!mobile || !hard) return null;
  const soft = mobileSoftPreferences(mobile);
  const context: PersistedMealPlanProfileContext = {
    identity: [],
    preferred: [],
    avoid: [],
    goals: [],
  };
  const seen: Record<ProfileContextField, Set<string>> = {
    identity: new Set(),
    preferred: new Set(),
    avoid: new Set(),
    goals: new Set(),
  };
  const fieldsByPreferenceType: Record<
    UserCulinaryProfileTermWithLabel['preference_type'],
    ProfileContextField
  > = {
    identity: 'identity',
    prefer: 'preferred',
    avoid: 'avoid',
    goal: 'goals',
  };

  for (const term of terms) {
    if (term.user_id !== userId) continue;

    const field = fieldsByPreferenceType[term.preference_type];
    // Soft preferences can be bounded for the prompt. Never drop a saved
    // hard exclusion, including legacy rows above the current form limit.
    if (!field || typeof term.term_label !== 'string') return null;
    if (field === 'avoid' && !readHardRestrictionList([term.term_label])) return null;
    const label = normalizeValue(term.term_label, field === 'avoid' ? term.term_label.length : MAX_TERM_LABEL_LENGTH);
    if (!label || seen[field].has(label) || (field !== 'avoid' && context[field].length >= MAX_VALUES_PER_FIELD)) {
      continue;
    }

    seen[field].add(label);
    context[field].push(label);
  }

  const level = typeof profile.level === 'string' ? normalizeValue(profile.level, MAX_LEVEL_LENGTH) : '';
  if (level) context.level = level;

  if (
    typeof profile.available_time_minutes === 'number' &&
    Number.isInteger(profile.available_time_minutes) &&
    profile.available_time_minutes >= 1 &&
    profile.available_time_minutes <= MAX_AVAILABLE_TIME_MINUTES
  ) {
    context.availableTimeMinutes = profile.available_time_minutes;
  }

  context.avoid = hard.avoid;
  if (hard.allergies.length > 0) context.allergies = hard.allergies;
  if (mobile.tastes) {
    context.identity = soft.identity;
    context.preferred = soft.preferred;
  } else context.identity = [...new Set([...context.identity, ...soft.identity])];
  if (mobile.goals) context.goals = soft.goals;
  if (mobile.kitchen) { delete context.level; if (soft.level) context.level = soft.level; }
  if (mobile.time) { delete context.availableTimeMinutes; if (mobile.time.timeMinutes !== null) context.availableTimeMinutes = mobile.time.timeMinutes; }

  const dislikedIngredients = Array.isArray(profile.disliked_ingredients)
    ? normalizeStringList(
        profile.disliked_ingredients.filter((value): value is string => typeof value === 'string'),
        MAX_PROFILE_ALLERGY_AND_DISLIKE_VALUES
      )
    : [];
  const effectiveDislikes = mobile.tastes?.dislikes ?? dislikedIngredients;
  if (effectiveDislikes.length > 0) context.dislikedIngredients = effectiveDislikes;

  const equipment = mobile.kitchen ? soft.equipment : kitchenEquipmentLabels(profile.kitchen_equipment);
  if (equipment.length) context.kitchenEquipment = equipment;

  const householdCounts = { adult: 0, teen: 0, child: 0 };
  if (Array.isArray(profile.household_members)) {
    for (const member of profile.household_members.slice(0, MAX_HOUSEHOLD_MEMBERS)) {
      if (!member || typeof member !== 'object') continue;
      if (member.ageGroup === 'adult' || member.ageGroup === 'teen' || member.ageGroup === 'child') {
        householdCounts[member.ageGroup] += 1;
      }
    }
  }
  const effectiveCounts = mobile.household?.household ?? householdCounts;
  if (Object.values(effectiveCounts).some((count) => count > 0)) context.householdCounts = effectiveCounts;

  return context;
}

export function formatPersistedMealPlanProfileContext(
  context: PersistedMealPlanProfileContext | null
): string {
  if (!context) return EMPTY_PROFILE_MARKER;

  const lines: string[] = [];
  if (context.identity.length > 0) {
    lines.push(`Identidad/contexto: ${context.identity.join(', ')}`);
  }
  if (context.preferred.length > 0) {
    lines.push(`Preferencias: ${context.preferred.join(', ')}`);
  }
  if (context.avoid.length > 0) {
    lines.push(`Evitar: ${context.avoid.join(', ')}`);
  }
  if (context.goals.length > 0) {
    lines.push(`Objetivos: ${context.goals.join(', ')}`);
  }
  if (context.level) {
    lines.push(`Nivel: ${context.level}`);
  }
  if (context.availableTimeMinutes !== undefined) {
    lines.push(`Tiempo disponible: ${context.availableTimeMinutes} minutos`);
  }
  if (context.allergies?.length) {
    lines.push(`Alergias: ${context.allergies.join(', ')}`);
  }
  if (context.dislikedIngredients?.length) {
    lines.push(`No me gusta: ${context.dislikedIngredients.join(', ')}`);
  }
  if (context.kitchenEquipment?.length) {
    lines.push('Equipos declarados disponibles: ' + context.kitchenEquipment.join(', ') + '. Prioriza métodos que puedan realizarse con ellos; no supongas equipos especializados no declarados.');
  }
  if (context.householdCounts) {
    const { adult, teen, child, older } = context.householdCounts;
    lines.push(
      `Hogar: ${adult} ${adult === 1 ? 'adulto' : 'adultos'}, ${teen} ${teen === 1 ? 'adolescente' : 'adolescentes'}, ${child} ${child === 1 ? 'niño' : 'niños'}${older === undefined ? '' : ', '+older+' '+(older===1?'adulto mayor':'adultos mayores')}`
    );
  }

  return lines.join('\n') || EMPTY_PROFILE_MARKER;
}
