import type { UserCulinaryProfileRow } from '@/lib/db/types';
import type { UserCulinaryProfileTermWithLabel } from '@/lib/db/repositories/culinaryProfileRepository';
import { profileAllergenOption, readHardRestrictionList } from '../culinary-profile-contract';
import { readKitchenEquipment } from '../kitchen-equipment';
import { cuisineGroups, goals, levels, restrictions } from './catalog';
import { draftFromMobileSections } from './sections';
import { effectiveHardRestrictions, mobileSectionsForProfile } from './effective-profile';
import { normalizedLabel, type ProfileDraft } from './model';

const unique = (values: string[]) => [...new Map(values.map(v=>[normalizedLabel(v),v])).values()];
const choiceId = (values: readonly {id:string;label:string}[],label:string) => values.find(v=>normalizedLabel(v.label)===normalizedLabel(label))?.id;

/** Translate legacy fields for display, never silently drop a legacy hard exclusion.
 * The old adult group cannot distinguish seniors; do not infer ages or names. */
export function draftFromStoredProfile(profile:UserCulinaryProfileRow|null,terms:readonly UserCulinaryProfileTermWithLabel[]):ProfileDraft|null {
  const sections=mobileSectionsForProfile(profile);
  const hard=effectiveHardRestrictions(profile,terms);
  if(!sections||!hard)return null;
  const draft=draftFromMobileSections(sections);
  if(!profile)return draft;
  if(!sections.household) for(const member of profile.household_members??[]) {
    if(['adult','teen','child'].includes(member.ageGroup))draft.household[member.ageGroup]++;
  }
  if(!sections.kitchen){
    draft.equipment=readKitchenEquipment(profile.kitchen_equipment);
    draft.level=levels.some(l=>l.id===profile.level)?profile.level!:'unspecified';
  }
  if(!sections.time)draft.timeMinutes=profile.available_time_minutes;
  if(!sections.tastes){
    draft.dislikes=profile.disliked_ingredients??[];
    for(const term of terms.filter(t=>t.preference_type==='identity')){
      const id=choiceId(cuisineGroups.flatMap(g=>g.items),term.term_label);
      if(id)draft.cuisines.push(id);else draft.otherCuisines.push(term.term_label);
    }
    draft.cuisines=unique(draft.cuisines);draft.otherCuisines=unique(draft.otherCuisines);
  }
  if(!sections.goals){
    const aliases:Record<string,string>={'ahorrar tiempo':'save_time','reducir desperdicio':'waste'};
    draft.goals=unique(terms.filter(t=>t.preference_type==='goal').flatMap(t=>choiceId(goals,t.term_label)??aliases[normalizedLabel(t.term_label)]??[]));
  }
  // Union with any old values written before the new safety editor was saved.
  for(const value of readHardRestrictionList(profile.allergies)??[]){
    const option=profileAllergenOption(value);
    if(option)draft.allergies.push(option.id);else draft.otherAllergies.push(value);
  }
  for(const term of terms.filter(t=>t.preference_type==='avoid')){
    const label=term.term_label;
    const key=normalizedLabel(label);
    const rid=key==='sin tacc'?'gluten':choiceId(restrictions,label);
    if(rid){draft.restrictions.push(rid);continue;}
    const dietId=key==='vegano'||key==='vegana'?'vegan':key==='keto'?'keto':undefined;
    if(dietId&&draft.diet==='unspecified'){draft.diet=dietId;continue;}
    if(dietId&&draft.diet===dietId)continue;
    draft.otherRestrictions.push(label);
  }
  draft.allergies=unique(draft.allergies);
  draft.otherAllergies=unique(draft.otherAllergies);
  draft.restrictions=unique(draft.restrictions);
  draft.otherRestrictions=unique(draft.otherRestrictions);
  return draft;
}
