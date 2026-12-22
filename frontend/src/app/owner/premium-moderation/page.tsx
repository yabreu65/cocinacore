import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Flag } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth/server';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import { readPremiumReports, reportStatuses, type ReportStatus } from '@/lib/owner/premium-reports';

export const dynamic = 'force-dynamic';
type Params = { estado?: string|string[]; pagina?: string|string[] };
const dates = new Intl.DateTimeFormat('es-AR', {dateStyle:'medium', timeStyle:'short', timeZone:'UTC'});
function date(value: string|null) { if (!value) return 'Sin fecha'; const parsed = new Date(value); return Number.isFinite(parsed.getTime()) ? dates.format(parsed) : 'Sin fecha'; }
export default async function OwnerPremiumModerationPage({ searchParams }: {searchParams: Promise<Params>}) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!user.tenant || !(await isPlatformOwner(user))) redirect('/app');
  const params = await searchParams;
  const status = typeof params.estado==='string' && Object.hasOwn(reportStatuses,params.estado) ? params.estado as ReportStatus : '';
  const page = typeof params.pagina==='string' && /^\d{1,7}$/.test(params.pagina) ? Math.min(1000000,Math.max(1,Number(params.pagina))) : 1;
  let data: Awaited<ReturnType<typeof readPremiumReports>> | null = null;
  try { data=await readPremiumReports({tenantId:user.tenant.tenantId,userId:user.id},status,page); } catch { /* Fail closed. */ }
  const href=(page:number)=>'/owner/premium-moderation?'+new URLSearchParams({estado:status,pagina:String(page)}).toString();
  return <section className="space-y-5">
    <header className="rounded-2xl bg-bistro-inverse p-5 text-white shadow-sm sm:rounded-[26px] sm:p-8">
      <h2 className="flex items-center gap-3 font-bistro-heading text-2xl font-semibold sm:text-4xl"><Flag className="shrink-0 text-bistro-champagne" aria-hidden="true"/> Reportes Premium</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-bistro-cream">Consultá las denuncias registradas sobre recetas y reseñas. La bandeja es de solo lectura.</p>
    </header>
    {data ? <>
      <section aria-label="Resumen de reportes" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(Object.keys(reportStatuses) as ReportStatus[]).map(key=><article key={key} className="min-w-0 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm">
          <p className="text-sm text-bistro-text-secondary">{reportStatuses[key]}</p><p className="mt-3 font-bistro-heading text-3xl font-bold tabular-nums">{data[key]}</p>
        </article>)}
      </section>
      <form action="/owner/premium-moderation" method="get" className="grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="grid gap-1 text-sm font-semibold">Estado del reporte<select name="estado" defaultValue={status} className="min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base"><option value="">Todos los estados</option>{Object.entries(reportStatuses).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
        <div className="flex gap-2"><button type="submit" className="min-h-11 flex-1 rounded-xl bg-bistro-action-primary px-4 text-sm font-semibold text-white">Filtrar</button><Link href="/owner/premium-moderation" className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-4 text-sm font-semibold">Limpiar</Link></div>
      </form>
      <section aria-label="Bandeja de reportes" className="overflow-hidden rounded-2xl border border-bistro-border bg-white shadow-sm">
        <div className="border-b border-bistro-border p-4 sm:p-5"><h3 className="font-bistro-heading text-xl font-semibold">Reportes registrados</h3><p className="mt-1 text-sm text-bistro-text-secondary">{data.matching} de {data.total} reportes</p></div>
        {!data.reports.length && <p className="p-5 text-sm text-bistro-text-secondary">{data.total?'No hay reportes que coincidan con el filtro.':'Todavía no hay reportes Premium registrados.'}</p>}
        <ul className="divide-y divide-bistro-border">{data.reports.map(report=><li key={report.report_id} className="space-y-3 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="font-semibold">{report.kind==='review'?'Reporte de reseña':'Reporte de receta'}</h4><span className={'rounded-lg px-2.5 py-1 text-xs font-semibold '+(report.status==='open'?'bg-bistro-action-primary text-white':'bg-bistro-surface-warm text-bistro-text-primary')}>{reportStatuses[report.status]}</span></div>
          <p className="whitespace-pre-wrap break-words text-sm">{report.reason || 'Sin motivo registrado'}</p>
          <dl className="grid gap-2 rounded-xl bg-bistro-page p-3 text-xs sm:grid-cols-2"><div className="min-w-0"><dt className="text-bistro-text-secondary">ID del reporte</dt><dd className="break-all font-medium">{report.report_id}</dd></div><div className="min-w-0"><dt className="text-bistro-text-secondary">ID de receta Premium</dt><dd className="break-all font-medium">{report.recipe_id}</dd></div><div><dt className="text-bistro-text-secondary">Registro (UTC)</dt><dd>{date(report.created_at)}</dd></div><div><dt className="text-bistro-text-secondary">Resolución (UTC)</dt><dd>{date(report.resolved_at)}</dd></div></dl>
        </li>)}</ul>
        {data.pages>1 && <nav aria-label="Paginación de reportes" className="flex flex-wrap items-center justify-between gap-2 border-t border-bistro-border p-4 text-sm">{data.page>1&&<Link href={href(data.page-1)} className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-4 font-semibold">Anterior</Link>}<span>Página {data.page} de {data.pages}</span>{data.page<data.pages&&<Link href={href(data.page+1)} className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-4 font-semibold">Siguiente</Link>}</nav>}
      </section>
      <p className="text-xs text-bistro-text-secondary">No se muestran datos de identidad del denunciante. Los motivos se limitan a 2.000 caracteres. Cambiar estados u ocultar recetas requiere permisos adicionales.</p>
    </>:<div role="alert" className="rounded-2xl border border-bistro-border bg-white p-5"><p className="font-semibold">Reportes Premium temporalmente no disponibles.</p><Link href="/owner/premium-moderation" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-bistro-action-primary px-4 font-semibold text-white">Reintentar</Link></div>}
  </section>;
}
