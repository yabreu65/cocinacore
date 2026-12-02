import { createHash } from 'node:crypto';
import { scopedTransaction } from '@/lib/db';
import type { DbTransactionClient } from '@/lib/db/transaction-client';
import { lockCulinaryProfileUpdateInTransaction, ProfileTenantMismatchError, findCulinaryProfileByUserIdInTransaction, findCulinaryProfileTermsByUserIdInTransaction } from './culinaryProfileRepository';
import { MobileSectionUpdateSchema, readMobileSections, type MobileSectionUpdate } from '@/lib/profile/mobile/sections';
import { draftFromStoredProfile } from '@/lib/profile/mobile/legacy-draft';
import { type ProfileDraft, type SectionId } from '@/lib/profile/mobile/model';

export type MobileProfileSnapshot={draft:ProfileDraft;revision:string;configured:SectionId[]};
export class MobileProfileConflictError extends Error {}
async function load(client:DbTransactionClient,userId:string,tenantId:string) {
  const profile=await findCulinaryProfileByUserIdInTransaction(client,userId,tenantId);
  const terms=await findCulinaryProfileTermsByUserIdInTransaction(client,userId,tenantId);
  if(profile&&(profile.user_id!==userId||profile.tenant_id!==tenantId))throw new ProfileTenantMismatchError();
  const sections=readMobileSections(profile?.mobile_sections===undefined?{}:profile.mobile_sections);
  const draft=draftFromStoredProfile(profile,terms);
  if(!draft||!sections)throw new MobileProfileConflictError('Invalid persisted mobile profile');
  const revision=createHash('sha256').update(JSON.stringify({profile,terms})).digest('hex');
  return {sections,snapshot:{draft,revision,configured:Object.keys(sections) as SectionId[]} satisfies MobileProfileSnapshot};
}
export async function getMobileProfile(userId:string,tenantId:string):Promise<MobileProfileSnapshot>{
  return scopedTransaction({userId,tenantId},async client=>{
    await lockCulinaryProfileUpdateInTransaction(client,userId,tenantId);
    return (await load(client,userId,tenantId)).snapshot;
  });
}
/** Every section uses the same lock as recipe/plan safety rechecks.
 * A stale tab must never remove a hard exclusion added after it loaded. */
export async function saveMobileProfileSection(userId:string,tenantId:string,update:MobileSectionUpdate,revision:string):Promise<MobileProfileSnapshot> {
  const {section,value}=MobileSectionUpdateSchema.parse(update);
  return scopedTransaction({userId,tenantId},async client=>{
    await lockCulinaryProfileUpdateInTransaction(client,userId,tenantId);
    const current=await load(client,userId,tenantId);
    if(current.snapshot.revision!==revision)throw new MobileProfileConflictError('Profile changed');
    const merged=readMobileSections({...current.sections,[section]:value});
    if(!merged)throw new MobileProfileConflictError('Invalid mobile profile section');
    const result=await client.query<{mobile_sections:unknown}>(
      'insert into public.user_culinary_profiles (user_id,tenant_id,mobile_sections) values ($1,$2,$3::jsonb) on conflict (user_id) do update set mobile_sections=excluded.mobile_sections, updated_at=now() where user_culinary_profiles.tenant_id=excluded.tenant_id returning mobile_sections',
      [userId,tenantId,JSON.stringify(merged)]);
    if(!result.rows[0])throw new ProfileTenantMismatchError();
    if(!readMobileSections(result.rows[0].mobile_sections))throw new MobileProfileConflictError('Invalid saved mobile profile');
    if(section==='safety'){
      // The full, explicitly reviewed safety section replaces only legacy
      // allergy and avoid fields. Preserve all other data; same transaction.
      await client.query('update public.user_culinary_profiles set allergies=ARRAY[]::text[] where user_id=$1 and tenant_id=$2',[userId,tenantId]);
      await client.query("delete from public.user_culinary_profile_terms as t using public.user_culinary_profiles as p where t.user_id=p.user_id and p.user_id=$1 and p.tenant_id=$2 and t.preference_type='avoid'",[userId,tenantId]);
    }
    return (await load(client,userId,tenantId)).snapshot;
  });
}
