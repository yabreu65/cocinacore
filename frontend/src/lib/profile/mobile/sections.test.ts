import { describe,expect,it } from 'vitest';
import { emptyDraft } from './model';
import { MobileSectionUpdateSchema, draftFromMobileSections, mobileSectionUpdate, readMobileSections } from './sections';

describe('mobile profile section persistence contract',()=>{
  it('round trips every section independently',()=>{
    const draft={...emptyDraft,household:{adult:1,older:1,teen:0,child:1},diet:'vegan',restrictions:['gluten','alcohol'],allergies:['peanut','tree_nuts'],otherAllergies:['Kiwi'],likes:['Arroz'],dislikes:['Cilantro'],cuisines:['venezuela'],equipment:['rice_cooker'],otherEquipment:['Plancha eléctrica'],level:'Chef',timeMinutes:37,goals:['save_money']};
    const updates=(['household','safety','tastes','kitchen','time','goals'] as const).map(s=>mobileSectionUpdate(s,draft));
    const sections=readMobileSections(Object.fromEntries(updates.map(v=>[v.section,v.value])));
    expect(sections).not.toBeNull();
    expect(draftFromMobileSections(sections!)).toEqual(draft);
  });
  it('preserves the distinction between absent safety and explicitly empty safety',()=>{
    expect(readMobileSections({})).toEqual({});
    const safety=mobileSectionUpdate('safety',emptyDraft);
    expect(readMobileSections({safety:safety.value})?.safety).toBeDefined();
  });
  it('rejects unknown keys and malformed persisted sections instead of erasing exclusions',()=>{
    expect(readMobileSections(null)).toBeNull();
    expect(readMobileSections({safety:{allergies:['peanut']}})).toBeNull();
    expect(readMobileSections({userId:'other'})).toBeNull();
    expect(MobileSectionUpdateSchema.safeParse({section:'time',value:{timeMinutes:45,allergies:[]}}).success).toBe(false);
    expect(MobileSectionUpdateSchema.safeParse({section:'time',value:{timeMinutes:45},tenantId:'other'}).success).toBe(false);
  });
  it('rejects unsupported IDs, duplicate choices and contradictory preferences',()=>{
    expect(()=>mobileSectionUpdate('kitchen',{...emptyDraft,equipment:['unknown']})).toThrow();
    expect(()=>mobileSectionUpdate('safety',{...emptyDraft,allergies:['peanut','peanut']})).toThrow();
    expect(()=>mobileSectionUpdate('safety',{...emptyDraft,allergies:['unknown']})).toThrow();
    expect(()=>mobileSectionUpdate('tastes',{...emptyDraft,likes:['Limón'],dislikes:['limon']})).toThrow();
    expect(()=>mobileSectionUpdate('tastes',{...emptyDraft,likes:['Limón','limon']})).toThrow();
  });
  it('enforces text and household bounds',()=>{
    expect(()=>mobileSectionUpdate('household',{...emptyDraft,household:{adult:12,older:1,teen:0,child:0}})).toThrow();
    expect(()=>mobileSectionUpdate('safety',{...emptyDraft,otherAllergies:['x'.repeat(81)]})).toThrow();
    expect(()=>mobileSectionUpdate('safety',{...emptyDraft,diet:'other',otherDiet:' '})).toThrow();
    expect(()=>mobileSectionUpdate('time',{...emptyDraft,timeMinutes:241})).toThrow();
  });
  it('clears stale custom diet text only when a different diet is explicitly selected',()=>{
    expect(mobileSectionUpdate('safety',{...emptyDraft,diet:'vegan',otherDiet:'Otra'}).value).toMatchObject({diet:'vegan',otherDiet:''});
  });
});
