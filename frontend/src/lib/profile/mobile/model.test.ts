import { describe,expect,it } from 'vitest';
import { addLabel, changeCount, emptyDraft, householdTotal, mergeSection, sectionChanged, validateSection } from './model';
import { diets, restrictions, cuisineGroups, equipmentGroups, goals, allergenHelp } from './catalog';
import { PROFILE_ALLERGEN_OPTIONS } from '@/lib/profile/culinary-profile-contract';

describe('mobile-first profile draft model',()=>{
  it('keeps only explicit selected section values when saving',()=>{
    const draft={...emptyDraft,timeMinutes:45,allergies:['peanut'],restrictions:['gluten']};
    expect(mergeSection('time',emptyDraft,draft)).toEqual({...emptyDraft,timeMinutes:45});
    expect(sectionChanged('safety',emptyDraft,draft)).toBe(true);
    expect(sectionChanged('household',emptyDraft,draft)).toBe(false);
  });
  it('keeps a household between zero and twelve without inventing member identities',()=>{
    let household=emptyDraft.household;
    expect(changeCount(household,'child',-1)).toBe(household);
    for(let i=0;i<13;i++) household=changeCount(household,'older',1);
    expect(householdTotal(household)).toBe(12);
    expect(household.older).toBe(12);
    expect(changeCount(household,'adult',1)).toBe(household);
  });
  it('prevents duplicate, oversized and contradictory ingredient values',()=>{
    const values=['Cilantro'];
    expect(addLabel(values,' cilantro ')).toBe(values);
    expect(addLabel(values,'x'.repeat(81))).toBe(values);
    expect(addLabel(values,'  Ajo   fresco ')).toEqual(['Cilantro','Ajo fresco']);
    expect(validateSection('tastes',{...emptyDraft,likes:['Limón'],dislikes:['limon']})).not.toBeNull();
  });
  it('requires meaningful custom diet and exact bounded cooking time',()=>{
    expect(validateSection('safety',{...emptyDraft,diet:'other'})).not.toBeNull();
    expect(validateSection('safety',{...emptyDraft,diet:'other',otherDiet:'Alimentación familiar'})).toBeNull();
    for(const timeMinutes of [0,4,241,3.5,NaN])expect(validateSection('time',{...emptyDraft,timeMinutes})).not.toBeNull();
    expect(validateSection('time',{...emptyDraft,timeMinutes:37})).toBeNull();
    expect(validateSection('time',emptyDraft)).toBeNull();
  });
  it('gives every option a stable unique ID and useful explanation',()=>{
    for(const group of [diets,restrictions,cuisineGroups.flatMap(g=>g.items),equipmentGroups.flatMap(g=>g.items),goals]){
      expect(new Set(group.map(c=>c.id)).size).toBe(group.length);
      expect(group.every(c=>c.help.trim().length>10)).toBe(true);
    }
    expect(PROFILE_ALLERGEN_OPTIONS.every(a=>allergenHelp[a.id]?.length>10)).toBe(true);
    expect(allergenHelp.peanut).not.toEqual(allergenHelp.tree_nuts);
  });
});
