import { scopedTransaction } from '@/lib/db';

export const reportStatuses = { open: 'Abierto', reviewing: 'En revisión', resolved: 'Resuelto', dismissed: 'Desestimado' } as const;
export type ReportStatus = keyof typeof reportStatuses;
export type PremiumReport = { report_id: string; recipe_id: string; kind: 'recipe' | 'review'; status: ReportStatus; reason: string; created_at: string; resolved_at: string | null };
type ResultRow = { allowed: boolean; total: number; open: number; reviewing: number; resolved: number; dismissed: number; matching: number; page: number; reports: PremiumReport[] };
const pageSize = 20;
export async function readPremiumReports(scope: { tenantId: string; userId: string }, status: ReportStatus | '', requestedPage: number) {
  if (status !== '' && !Object.hasOwn(reportStatuses, status)) throw new Error('Invalid report status.');
  if (!Number.isSafeInteger(requestedPage) || requestedPage < 1 || requestedPage > 1000000) throw new Error('Invalid page.');
  const result = await scopedTransaction(scope, (client) => client.query<ResultRow>(`
    with permitted as materialized (
      select exists(select 1 from public.platform_owners where user_id=$1 and requires_manual_review=false)
        and exists(select 1 from public.runtime_identity_probe) as allowed
    ), source as materialized (
      select id as report_id, premium_recipe_id as recipe_id,
        case when review_id is null then 'recipe' else 'review' end as kind,
        status, left(reason, 2000) as reason, created_at, resolved_at
      from public.premium_review_reports where (select allowed from permitted)
    ), counts as (
      select count(*)::int as total, count(*) filter (where status='open')::int as open,
        count(*) filter (where status='reviewing')::int as reviewing,
        count(*) filter (where status='resolved')::int as resolved,
        count(*) filter (where status='dismissed')::int as dismissed,
        count(*) filter (where $2='' or status=$2)::int as matching from source
    ), pagination as (
      select *, least($3::int, greatest(1, ceil(matching::numeric/$4)::int)) as page from counts
    ), chosen as (
      select * from source where $2='' or status=$2
      order by created_at desc, report_id
      limit $4 offset ((select page from pagination)-1)*$4
    )
    select permitted.allowed, pagination.*, coalesce((select jsonb_agg(to_jsonb(chosen) order by created_at desc, report_id) from chosen), '[]'::jsonb) as reports
    from permitted, pagination`, [scope.userId, status, requestedPage, pageSize]));
  const row = result.rows[0];
  if (!row?.allowed || !Array.isArray(row.reports) || ![row.total,row.open,row.reviewing,row.resolved,row.dismissed,row.matching,row.page].every(n=>Number.isSafeInteger(n)&&n>=0) ||
      row.open+row.reviewing+row.resolved+row.dismissed!==row.total || row.matching>row.total || row.page<1 ||
      row.reports.some(r=>!Object.hasOwn(reportStatuses,r.status))) throw new Error('Premium reports unavailable.');
  return { ...row, pages: Math.max(1,Math.ceil(row.matching/pageSize)) };
}
