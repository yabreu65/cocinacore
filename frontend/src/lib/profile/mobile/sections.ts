import { z } from 'zod';
import { PROFILE_ALLERGEN_OPTIONS } from '../culinary-profile-contract';
import { cuisineGroups, diets, equipmentGroups, goals, levels, restrictions, type Choice } from './catalog';
import { emptyDraft, normalizedLabel, validateSection, type ProfileDraft, type SectionId } from './model';

const boundedText = z.string().max(80).transform(v=>v.trim().replace(/\s+/g,' ')).refine(v=>v.length>0&&!/[\u0000-\u001f\u007f]/.test(v));
const customText = z.string().max(80).transform(v=>v.trim().replace(/\s+/g,' ')).refine(v=>!/[\u0000-\u001f\u007f]/.test(v));
const uniqueTextList = z.array(boundedText).max(20).refine(v=>new Set(v.map(normalizedLabel)).size===v.length);
const catalogId = (options: readonly Pick<Choice,'id'>[]) => z.string().refine(v=>options.some(o=>o.id===v));
const catalogList = (options: readonly Pick<Choice,'id'>[]) => z.array(catalogId(options)).max(options.length).refine(v=>new Set(v).size===v.length);
const count = z.number().int().min(0).max(12);
const household = z.object({ household:z.object({adult:count,older:count,teen:count,child:count}).strict() }).strict().refine(v=>Object.values(v.household).reduce((a,b)=>a+b,0)<=12);
const safety = z.object({
  diet:catalogId(diets),otherDiet:customText,
  restrictions:catalogList(restrictions),otherRestrictions:uniqueTextList,
  allergies:catalogList(PROFILE_ALLERGEN_OPTIONS),otherAllergies:uniqueTextList,
}).strict().refine(v=>v.diet==='other'?Boolean(v.otherDiet):v.otherDiet==='');
const tastes = z.object({
  likes:uniqueTextList,dislikes:uniqueTextList,cuisines:catalogList(cuisineGroups.flatMap(g=>g.items)),otherCuisines:uniqueTextList,
}).strict().refine(v=>!v.likes.some(a=>v.dislikes.some(b=>normalizedLabel(a)===normalizedLabel(b))));
const kitchen = z.object({
  equipment:catalogList(equipmentGroups.flatMap(g=>g.items)),otherEquipment:uniqueTextList,level:catalogId(levels),
}).strict();
const time = z.object({timeMinutes:z.number().int().min(5).max(240).nullable()}).strict();
const goal = z.object({goals:catalogList(goals)}).strict();

export const MobileSectionUpdateSchema = z.discriminatedUnion('section',[
  z.object({section:z.literal('household'),value:household}).strict(),
  z.object({section:z.literal('safety'),value:safety}).strict(),
  z.object({section:z.literal('tastes'),value:tastes}).strict(),
  z.object({section:z.literal('kitchen'),value:kitchen}).strict(),
  z.object({section:z.literal('time'),value:time}).strict(),
  z.object({section:z.literal('goals'),value:goal}).strict(),
]);
export type MobileSectionUpdate = z.infer<typeof MobileSectionUpdateSchema>;
const MobileSectionsSchema = z.object({household:household.optional(),safety:safety.optional(),tastes:tastes.optional(),kitchen:kitchen.optional(),time:time.optional(),goals:goal.optional()}).strict();
export type MobileSections = z.infer<typeof MobileSectionsSchema>;

export function readMobileSections(value:unknown):MobileSections|null {
  const result=MobileSectionsSchema.safeParse(value);
  return result.success?result.data:null;
}
export function draftFromMobileSections(sections:MobileSections):ProfileDraft {
  return {
    ...structuredClone(emptyDraft),
    ...sections.household,
    ...sections.safety,
    ...sections.tastes,
    ...sections.kitchen,
    ...sections.time,
    ...sections.goals,
  };
}
export function mobileSectionUpdate(section:SectionId,draft:ProfileDraft):MobileSectionUpdate {
  const problem=validateSection(section,draft);
  if(problem)throw new Error(problem);
  switch(section){
    case 'household':return MobileSectionUpdateSchema.parse({section,value:{household:draft.household}});
    case 'safety':return MobileSectionUpdateSchema.parse({section,value:{diet:draft.diet,otherDiet:draft.diet==='other'?draft.otherDiet:'',restrictions:draft.restrictions,otherRestrictions:draft.otherRestrictions,allergies:draft.allergies,otherAllergies:draft.otherAllergies}});
    case 'tastes':return MobileSectionUpdateSchema.parse({section,value:{likes:draft.likes,dislikes:draft.dislikes,cuisines:draft.cuisines,otherCuisines:draft.otherCuisines}});
    case 'kitchen':return MobileSectionUpdateSchema.parse({section,value:{equipment:draft.equipment,otherEquipment:draft.otherEquipment,level:draft.level}});
    case 'time':return MobileSectionUpdateSchema.parse({section,value:{timeMinutes:draft.timeMinutes}});
    case 'goals':return MobileSectionUpdateSchema.parse({section,value:{goals:draft.goals}});
  }
}
