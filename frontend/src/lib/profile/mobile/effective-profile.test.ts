import { describe,expect,it } from 'vitest';
import type { UserCulinaryProfileRow } from '@/lib/db/types';
import type { UserCulinaryProfileTermWithLabel } from '@/lib/db/repositories/culinaryProfileRepository';
import { assessIngredientRestrictions, assessLocalRecipeRestrictions } from '@/lib/recipes/structured-ingredients';
import { buildPersistedMealPlanProfileContext, formatPersistedMealPlanProfileContext } from '@/lib/meal-planner/profile-context';
import { buildTodayContext } from '@/lib/today/context';
import { emptyDraft } from './model';
import { mobileSectionUpdate } from './sections';
import { effectiveHardRestrictions } from './effective-profile';
import { draftFromStoredProfile } from './legacy-draft';
const row:UserCulinaryProfileRow={user_id:'user-1',tenant_id:'tenant-1',level:'Intermedio',available_time_minutes:45,allergies:['Maní','alergia a la proteína de la leche'],disliked_ingredients:['Cilantro'],household_members:[{name:'Nombre privado',ageGroup:'adult'}],created_at:'2026-01-01',updated_at:'2026-01-01'};
const term=(term_label:string,preference_type:UserCulinaryProfileTermWithLabel['preference_type']='avoid'):UserCulinaryProfileTermWithLabel=>({user_id:'user-1',term_id:term_label,term_label,preference_type,weight:1,created_at:'2026-01-01'});
describe('mobile culinary profile in every recommendation context',()=>{
  const draft={...emptyDraft,household:{adult:1,older:1,teen:1,child:0},diet:'vegetarian',restrictions:['gluten','alcohol'],allergies:['tree_nuts'],otherAllergies:['Kiwi'],likes:['Arroz'],dislikes:['Cebolla'],cuisines:['venezuela'],equipment:['rice_cooker'],level:'Chef',timeMinutes:37,goals:['save_money']};
  const mobile_sections=Object.fromEntries((['household','safety','tastes','kitchen','time','goals'] as const).map(section=>{const update=mobileSectionUpdate(section,draft);return [section,update.value]}));
  it('preserves old exclusions and translates new hard rules without truncation',()=>{
    const hard=effectiveHardRestrictions({...row,mobile_sections},[term('Keto')]);
    expect(hard).toEqual({allergies:['Maní','alergia a la proteína de la leche','Frutos secos','Kiwi'],avoid:['Keto','Vegetariana','Sin TACC','Sin alcohol']});
    expect(effectiveHardRestrictions({...row,mobile_sections:{safety:{allergies:[]}}},[])).toBeNull();
  });
  it('makes old exclusions visible for explicit conversion, not silent reset',()=>{
    const legacy=draftFromStoredProfile(row,[term('Vegano'),term('Sin TACC'),term('Keto')]);
    expect(legacy?.diet).toBe('vegan');
    expect(legacy?.restrictions).toEqual(['gluten']);
    expect(legacy?.otherRestrictions).toEqual(['Keto']);
    expect(legacy?.allergies).toEqual(['peanut']);
    expect(legacy?.otherAllergies).toEqual(['alergia a la proteína de la leche']);
    expect(legacy?.household).toEqual({adult:1,older:0,teen:0,child:0});
    expect(JSON.stringify(legacy)).not.toContain('Nombre privado');
  });
  it('uses new household, equipment, tastes, time and goals in recipe and planner prompts',()=>{
    const context=buildPersistedMealPlanProfileContext({...row,mobile_sections},[],row.user_id,row.tenant_id);
    expect(context).toMatchObject({avoid:['Vegetariana','Sin TACC','Sin alcohol'],preferred:['Arroz'],identity:['Venezolana'],goals:['Ahorrar dinero'],level:'Avanzado',availableTimeMinutes:37,dislikedIngredients:['Cebolla'],kitchenEquipment:['Arrocera'],householdCounts:draft.household});
    expect(formatPersistedMealPlanProfileContext(context)).toContain('1 adulto mayor');
    expect(formatPersistedMealPlanProfileContext(context)).not.toContain('Nombre privado');
  });
  it('propagates mobile safety and soft preferences into Today',()=>{
    const context=buildTodayContext({userId:row.user_id,tenantId:row.tenant_id,asOf:'2026-12-02',slot:'lunch',profile:{...row,mobile_sections},terms:[],inventory:[],history:[]});
    expect(context.status).toBe('ready');
    if(context.status==='ready')expect(context.providerContext).toMatchObject({hardAvoid:['Vegetariana','Sin TACC','Sin alcohol'],allergies:['Maní','alergia a la proteína de la leche','Frutos secos','Kiwi'],preferred:['Arroz'],culinaryIdentity:['Venezolana'],culinaryLevel:'Avanzado',goals:['Ahorrar dinero'],householdCounts:draft.household,maxPrepMinutes:37});
  });
  it.each([['Vegetariana','pollo'],['Vegetariana','salmón'],['Pescetariana','carne de res'],['Sin cerdo','tocino'],['Sin alcohol','vino blanco'],['Sin cafeína','café'],['Sin azúcares añadidos','miel'],['Sin TACC','harina de trigo']])('detects known conflicts for %s: %s',(rule,ingredient)=>{
    expect(assessIngredientRestrictions([ingredient],[rule]).status).toBe('conflict');
    expect(assessLocalRecipeRestrictions([ingredient],[],[],[rule]).status).toBe('conflict');
  });
  it('does not infer compatibility of unreviewed local recipes with broad rules',()=>{
    for(const rule of ['Sin alcohol','Sin azúcares añadidos','Paleolítica','Bajo en sodio','Keto'])expect(assessLocalRecipeRestrictions(['Arroz'],[],[],[rule]).status).toBe('review');
  });
});
