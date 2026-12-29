import Link from 'next/link';
import { getCurrentUser } from '@/lib/auth/server';
import { getCustomerBilling } from '@/lib/billing/repository';
import BillingPanel from './BillingPanel';
export const dynamic = 'force-dynamic';
export default async function BillingPage() {
  const user = await getCurrentUser();
  const billing = user?.tenant ? await getCustomerBilling(user).catch(() => null) : null;
  return (
    <main className="texture-paper min-h-screen bg-bistro-page px-4 py-6 text-bistro-text-primary md:px-6">
      <section className="mx-auto max-w-4xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl bg-bistro-inverse p-5 text-white sm:p-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-bistro-champagne">
              Tu suscripción
            </p>
            <h1 className="mt-2 font-bistro-heading text-3xl font-semibold">Mi plan</h1>
          </div>
          <Link
            href={user?.tenant ? '/app' : '/login'}
            className="rounded-xl border border-white/40 px-4 py-2 font-semibold"
          >
            {user?.tenant ? 'Volver' : 'Iniciar sesión'}
          </Link>
        </header>
        {user?.tenant && billing ? (
          <BillingPanel
            initial={billing}
            plan={user.tenant.tenantType}
            canPay={['owner', 'admin'].includes(user.tenant.role)}
          />
        ) : (
          <p className="rounded-2xl bg-white p-5">
            {user?.tenant
              ? 'La gestión de pagos no está disponible en este entorno.'
              : 'Iniciá sesión para consultar tu plan.'}
          </p>
        )}
      </section>
    </main>
  );
}
