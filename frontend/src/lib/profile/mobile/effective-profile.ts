import type { UserCulinaryProfileRow } from '@/lib/db/types';
import type { UserCulinaryProfileTermWithLabel } from '@/lib/db/repositories/culinaryProfileRepository';
import { PROFILE_ALLERGEN_OPTIONS, readHardRestrictionList } from '../culinary-profile-contract';
import { diets, restrictions, cuisineGroups, equipmentGroups, goals, levels, type Choice } from './catalog';
import { readMobileSections, type MobileSections } from './sections';

export function mobileSectionsForProfile(profile: UserCulinaryProfileRow | null): MobileSections | null {
  // A row from a pre-027 database or fixture has no mobile data. A malformed
  // existing value is never treated as empty.
  return readMobileSections(profile?.mobile_sections === undefined ? {} : profile.mobile_sections);
}
export function selectedLabels(options: readonly Choice[], ids: readonly string[]): string[] {
  return ids.flatMap(id => options.find(option=>option.id===id)?.label ?? []);
}
export function mobileHardRestrictions(safety: NonNullable<MobileSections['safety']>) {
  const diet = ['vegetarian','vegan','pescatarian','keto','low_carb','paleo','other'].includes(safety.diet)
    ? safety.diet==='other' ? [safety.otherDiet] : safety.diet==='keto'?['Keto']:selectedLabels(diets,[safety.diet]) : [];
  return {
    allergies: [...safety.allergies.flatMap(id=>PROFILE_ALLERGEN_OPTIONS.find(o=>o.id===id)?.value??[]),...safety.otherAllergies],
    avoid: [...diet,...safety.restrictions.flatMap(id=>id==='gluten'?['Sin TACC']:selectedLabels(restrictions,[id])),...safety.otherRestrictions],
  };
}
/** One hard-exclusion boundary for model, local recipes and transaction rechecks.
 * Legacy restrictions remain in force; mobile restrictions are additive until
 * explicit migration/replacement. Never truncate or soften exclusions. */
export function effectiveHardRestrictions(
  profile: UserCulinaryProfileRow | null,
  terms: readonly UserCulinaryProfileTermWithLabel[],
): {allergies:string[];avoid:string[]} | null {
  if ((!profile&&terms.length>0)||terms.some(t=>!['identity','prefer','avoid','goal'].includes(t.preference_type) || (profile && t.user_id!==profile.user_id))) return null;
  const mobile=mobileSectionsForProfile(profile);
  const allergies=readHardRestrictionList(profile?profile.allergies:[]);
  const avoid=readHardRestrictionList(terms.filter(t=>t.preference_type==='avoid').map(t=>t.term_label));
  if(!mobile||!allergies||!avoid)return null;
  const extra=mobile.safety?mobileHardRestrictions(mobile.safety):{allergies:[],avoid:[]};
  return {allergies:[...new Set([...allergies,...extra.allergies])],avoid:[...new Set([...avoid,...extra.avoid])]};
}
export function mobileSoftPreferences(mobile:MobileSections){
  return {
    identity: [
      ...(mobile.safety && ['omnivore','flexitarian','mediterranean','dash'].includes(mobile.safety.diet)?selectedLabels(diets,[mobile.safety.diet]):[]),
      ...(mobile.tastes? [...selectedLabels(cuisineGroups.flatMap(g=>g.items),mobile.tastes.cuisines),...mobile.tastes.otherCuisines]:[]),
    ],
    preferred: mobile.tastes?.likes??[],
    goals: mobile.goals?selectedLabels(goals,mobile.goals.goals):[],
    equipment: mobile.kitchen?[...selectedLabels(equipmentGroups.flatMap(g=>g.items),mobile.kitchen.equipment),...mobile.kitchen.otherEquipment]:[],
    level: mobile.kitchen&&mobile.kitchen.level!=='unspecified'?selectedLabels(levels,[mobile.kitchen.level])[0]:undefined,
  };
}
