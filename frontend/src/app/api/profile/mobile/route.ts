import { NextResponse } from 'next/server';
import { z } from 'zod';
import { requireUser } from '@/lib/auth/server';
import { getMobileProfile, saveMobileProfileSection, MobileProfileConflictError } from '@/lib/db/repositories/mobileProfileRepository';
import { ProfileTenantMismatchError } from '@/lib/db/repositories/culinaryProfileRepository';
import { MobileSectionUpdateSchema } from '@/lib/profile/mobile/sections';

const UpdateSchema=z.object({revision:z.string().regex(/^[0-9a-f]{64}$/),update:MobileSectionUpdateSchema}).strict();
const response=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
function errorResponse(error:unknown){
  if(error instanceof MobileProfileConflictError||error instanceof ProfileTenantMismatchError)return response({error:'El perfil cambió o requiere revisión. Recargá la página antes de guardar.'},409);
  return response({error:'No se pudo recuperar o guardar el perfil.'},500);
}
export async function GET(){
  let user:Awaited<ReturnType<typeof requireUser>>;
  try{user=await requireUser();}catch{return response({error:'No autorizado'},401);}
  if(!user.tenant)return response({error:'No se encontró el hogar'},400);
  try{
    const snapshot=await getMobileProfile(user.id,user.tenant.tenantId);
    return response({...snapshot,account:{fullName:user.fullName,email:user.email}});
  }catch(error){return errorResponse(error);}
}
export async function PATCH(request:Request){
  let user:Awaited<ReturnType<typeof requireUser>>;
  try{user=await requireUser();}catch{return response({error:'No autorizado'},401);}
  if(!user.tenant)return response({error:'No se encontró el hogar'},400);
  if(!request.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return response({error:'Formato no válido'},415);
  const text=await request.text().catch(()=>null);
  if(text===null||text.length>32768)return response({error:'Datos inválidos'},400);
  let body:unknown;
  try{body=JSON.parse(text);}catch{return response({error:'Datos inválidos'},400);}
  const parsed=UpdateSchema.safeParse(body);
  if(!parsed.success)return response({error:'Revisá los valores del perfil.'},400);
  try{return response(await saveMobileProfileSection(user.id,user.tenant.tenantId,parsed.data.update,parsed.data.revision));}
  catch(error){return errorResponse(error);}
}
