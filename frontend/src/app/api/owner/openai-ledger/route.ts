import { usageAlert } from '@/lib/ai/usage-alerts';
import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/auth/server';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import { scopedTransaction } from '@/lib/db';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const headers = {'Cache-Control':'private, no-store'};
export async function GET(request: NextRequest) {
  try {
    const user = await requireUser(request);
    if (!user.tenant || !await isPlatformOwner(user)) return NextResponse.json({error:'Forbidden'},{status:403,headers});
    const days = Number(request.nextUrl.searchParams.get('days') ?? 30);
    if (![1,7,30].includes(days)) return NextResponse.json({error:'Invalid period'},{status:400,headers});
    if (process.env.OPENAI_USAGE_LEDGER_ENABLED !== 'true') return NextResponse.json({enabled:false,rows:[]},{headers});
    const rows = await scopedTransaction({tenantId:user.tenant.tenantId,userId:user.id},async client => (await client.query(
      "select tenant_id,user_id,feature,count(*)::int as requests,sum(input_tokens)::text as input,sum(output_tokens)::text as output,sum(estimated_usd)::text as usd,count(estimated_usd)::int as priced from public.openai_usage_ledger where occurred_at >= now() - ($1::int * interval '1 day') group by tenant_id,user_id,feature order by count(*) desc limit 500",[days])).rows);
    const monthly = await scopedTransaction({tenantId:user.tenant.tenantId,userId:user.id},async client => (await client.query(
      "select tenant_id,sum(estimated_usd)::text as usd,count(estimated_usd)::int as priced,count(*)::int as requests from public.openai_usage_ledger where occurred_at >= date_trunc('month',now() at time zone 'UTC') at time zone 'UTC' group by tenant_id")).rows);
    let limits:Record<string,number> = {};
    try { limits=JSON.parse(process.env.OPENAI_USAGE_FAMILY_LIMITS_JSON??'{}')??{}; } catch { /* no configured limits */ }
    const alerts=monthly.flatMap(row=>{
      const limit=Object.hasOwn(limits,row.tenant_id)?limits[row.tenant_id]:Number(process.env.OPENAI_USAGE_DEFAULT_FAMILY_LIMIT_USD);
      const alert=usageAlert(Number(row.usd),limit,row.priced,row.requests);
      return alert&&alert.level!=='normal'?[{tenantId:row.tenant_id,...alert}]:[];
    });
    return NextResponse.json({enabled:true,rows,alerts},{headers});
  } catch { return NextResponse.json({error:'Consulta no disponible'},{status:503,headers}); }
}
