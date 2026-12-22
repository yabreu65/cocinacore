import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Building2 } from 'lucide-react';
import { getCurrentUser } from '@/lib/auth/server';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import { getOwnerHouseholds, householdTrialStates, type HouseholdTrialState } from '@/lib/owner/metrics';

export const dynamic = 'force-dynamic';

type Params = { q?: string | string[]; estado?: string | string[]; pagina?: string | string[] };
const fieldClass = 'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base text-bistro-text-primary';
const dateFormat = new Intl.DateTimeFormat('es-AR', { dateStyle: 'medium', timeZone: 'UTC' });
function displayDate(value: string | null) {
  if (!value) return 'Sin fecha';
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? dateFormat.format(date) : 'Sin fecha';
}

export default async function OwnerTenantsPage({ searchParams }: { searchParams: Promise<Params> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!user.tenant || !(await isPlatformOwner(user))) redirect('/app');
  const params = await searchParams;
  const q = typeof params.q === 'string' ? params.q.trim().slice(0, 120) : '';
  const status = householdTrialStates.find((value) => value === params.estado) ?? '';
  const requestedPage = typeof params.pagina === 'string' && /^\d{1,7}$/.test(params.pagina)
    ? Math.min(1000000, Math.max(1, Number(params.pagina))) : 1;
  let report: Awaited<ReturnType<typeof getOwnerHouseholds>> | null = null;
  try {
    report = await getOwnerHouseholds({ q, status, page: requestedPage });
  } catch {
    // Fail closed. Do not substitute counts when the capability is unavailable.
  }
  function href(page: number) {
    return '/owner/tenants?' + new URLSearchParams({ q, estado: status, pagina: String(page) }).toString();
  }
  function stateClass(state: HouseholdTrialState) {
    return state === 'En prueba' ? 'bg-bistro-inverse text-white' :
      state === 'Bloqueo registrado' ? 'bg-bistro-action-primary text-white' : 'bg-bistro-surface-warm text-bistro-text-primary';
  }

  return (
    <section className="space-y-5">
      <header className="rounded-2xl bg-bistro-inverse p-5 text-white shadow-sm sm:rounded-[26px] sm:p-8">
        <h2 className="flex items-center gap-3 font-bistro-heading text-2xl font-semibold sm:text-4xl">
          <Building2 className="shrink-0 text-bistro-champagne" aria-hidden="true" /> Hogares de clientes
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-bistro-cream">Consultá los hogares registrados y el estado de sus períodos de prueba. Esta herramienta es de solo lectura.</p>
      </header>
      {report ? <>
        <section aria-label="Resumen de hogares" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            ['Hogares de clientes', report.total],
            ['En prueba', report.inTrial],
            ['Prueba vencida', report.expired],
            ['Bloqueo registrado', report.blocked],
          ].map(([label, value]) => (
            <article key={label} className="min-w-0 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm">
              <p className="text-sm text-bistro-text-secondary">{label}</p>
              <p className="mt-3 font-bistro-heading text-3xl font-bold tabular-nums">{value}</p>
            </article>
          ))}
        </section>
        <form action="/owner/tenants" method="get" className="grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
          <label className="grid gap-1 text-sm font-semibold">Buscar hogar
            <input type="search" name="q" defaultValue={q} maxLength={120} placeholder="Nombre del hogar" className={fieldClass} /></label>
          <label className="grid gap-1 text-sm font-semibold">Estado de prueba
            <select name="estado" defaultValue={status} className={fieldClass}>
              <option value="">Todos los estados</option>
              {householdTrialStates.map((state) => <option key={state}>{state}</option>)}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="submit" className="min-h-11 flex-1 rounded-xl bg-bistro-action-primary px-4 text-sm font-semibold text-white">Filtrar</button>
            <Link href="/owner/tenants" className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-4 text-sm font-semibold">Limpiar</Link>
          </div>
        </form>
        <section aria-label="Directorio de hogares" className="overflow-hidden rounded-2xl border border-bistro-border bg-white shadow-sm">
          <div className="border-b border-bistro-border p-4 sm:p-5">
            <h3 className="font-bistro-heading text-xl font-semibold">Hogares registrados</h3>
            <p className="mt-1 text-sm text-bistro-text-secondary">{report.matching} de {report.total} hogares</p>
          </div>
          {!report.households.length && <p className="p-5 text-sm text-bistro-text-secondary">{report.total ? 'No hay hogares que coincidan con los filtros.' : 'Todavía no hay hogares de clientes registrados.'}</p>}
          <ul className="divide-y divide-bistro-border">
            {report.households.map((home) => (
              <li key={home.id} className="space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h4 className="min-w-0 break-words font-semibold">{home.name.trim() || 'Hogar sin nombre'}</h4>
                  <span className={'rounded-lg px-2.5 py-1 text-xs font-semibold ' + stateClass(home.trial_status)}>{home.trial_status}</span>
                </div>
                <dl className="grid grid-cols-2 gap-3 rounded-xl bg-bistro-page p-3 sm:grid-cols-4">
                  {[
                    ['Usuarios de clientes', home.customer_count],
                    ['Registro', displayDate(home.created_at)],
                    ['Inicio de prueba', displayDate(home.trial_started_at)],
                    ['Fin de prueba', displayDate(home.trial_ends_at)],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0">
                      <dt className="text-xs text-bistro-text-secondary">{label}</dt>
                      <dd className="mt-1 break-words text-sm font-semibold tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          {report.pages > 1 && <nav aria-label="Paginación de hogares" className="flex flex-wrap items-center justify-between gap-2 border-t border-bistro-border p-4 text-sm">
            {report.page > 1 && <Link href={href(report.page - 1)} className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-4 font-semibold">Anterior</Link>}
            <span>Página {report.page} de {report.pages}</span>
            {report.page < report.pages && <Link href={href(report.page + 1)} className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border px-4 font-semibold">Siguiente</Link>}
          </nav>}
        </section>
        <p className="text-xs text-bistro-text-secondary">Fechas en UTC. Los estados reflejan las fechas y el bloqueo registrado de la prueba; no indican actividad reciente ni suscripciones pagas.</p>
      </> : (
        <div role="alert" className="rounded-2xl border border-bistro-border bg-white p-5">
          <p className="font-semibold">Directorio de hogares temporalmente no disponible.</p>
          <Link href="/owner/tenants" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-bistro-action-primary px-4 font-semibold text-white">Reintentar</Link>
        </div>
      )}
    </section>
  );
}
