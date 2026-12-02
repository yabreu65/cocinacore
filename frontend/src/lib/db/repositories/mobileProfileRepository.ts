import { scopedTransaction } from '@/lib/db';
import { lockCulinaryProfileUpdateInTransaction, ProfileTenantMismatchError } from './culinaryProfileRepository';
import { MobileSectionUpdateSchema, readMobileSections, type MobileSectionUpdate, type MobileSections } from '@/lib/profile/mobile/sections';

/** Internal persistence boundary. Must not be exposed until hard-exclusion consumers support mobile sections. */
export async function saveMobileProfileSection(userId:string,tenantId:string,update:MobileSectionUpdate):Promise<MobileSections> {
  const {section,value}=MobileSectionUpdateSchema.parse(update);
  return scopedTransaction({userId,tenantId},async client=>{
    await lockCulinaryProfileUpdateInTransaction(client,userId,tenantId);
    const current=await client.query<{mobile_sections:unknown}>(
      'select mobile_sections from public.user_culinary_profiles where user_id=$1 and tenant_id=$2',[userId,tenantId]);
    const existing=current.rows[0]?readMobileSections(current.rows[0].mobile_sections):{};
    if(!existing)throw new Error('Invalid persisted mobile profile');
    const merged=readMobileSections({...existing,[section]:value});
    if(!merged)throw new Error('Invalid mobile profile section');
    const result=await client.query<{mobile_sections:unknown}>(
      'insert into public.user_culinary_profiles (user_id,tenant_id,mobile_sections) values ($1,$2,$3::jsonb) on conflict (user_id) do update set mobile_sections=excluded.mobile_sections, updated_at=now() where user_culinary_profiles.tenant_id=excluded.tenant_id returning mobile_sections',
      [userId,tenantId,JSON.stringify(merged)]);
    if(!result.rows[0])throw new ProfileTenantMismatchError();
    const saved=readMobileSections(result.rows[0].mobile_sections);
    if(!saved)throw new Error('Invalid persisted mobile profile');
    return saved;
  });
}
