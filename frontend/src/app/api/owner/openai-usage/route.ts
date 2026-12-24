import { type NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import { scopedTransaction } from '@/lib/db';
import { getAiSpendConsole } from '@/lib/ai/spend-console';
import { checkRateLimit } from '@/lib/rate-limit';
import { getOpenAIUsageSummary } from '@/lib/owner/openai-usage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = {'Cache-Control':'private, no-store'};
export async function GET(request:NextRequest) {
  let user: Awaited<ReturnType<typeof requireUser>>;
  try {
    user=await requireUser(request);
    if (!user.tenant || !(await isPlatformOwner(user))) return NextResponse.json({error:'Forbidden'},{status:403,headers});
  } catch { return NextResponse.json({error:'Unauthorized'},{status:401,headers}); }
  try {
    const limit=await checkRateLimit('owner-openai-usage','platform',undefined,{requireSharedStore:true});
    if(limit.storage==='unavailable') return NextResponse.json({error:'Consulta temporalmente no disponible.'},{status:503,headers});
    if(!limit.success) return NextResponse.json({error:'Esperá un momento antes de actualizar.'},{status:429,headers});
    const budget = await scopedTransaction({tenantId:user.tenant!.tenantId,userId:user.id},getAiSpendConsole);
    const summary = await getOpenAIUsageSummary();
    const budgetUsd = budget.monthlyBudgetUsd;
    return NextResponse.json({...summary,budgetUsd,remainingBudgetUsd:summary.costs && budgetUsd !== null ? budgetUsd-summary.costs.totalUsd : null},{headers});
  } catch { return NextResponse.json({error:'No se pudo consultar OpenAI.'},{status:503,headers}); }
}
