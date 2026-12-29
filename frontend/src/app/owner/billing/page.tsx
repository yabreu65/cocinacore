import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth/server';
import { isPlatformOwner } from '@/lib/db/repositories/platformOwnerRepository';
import { getOwnerBilling } from '@/lib/billing/repository';
import OwnerBillingPanel from './OwnerBillingPanel';
export const dynamic = 'force-dynamic';
export default async function OwnerBillingPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  if (!(await isPlatformOwner(user))) redirect('/app');
  const billing = await getOwnerBilling(user).catch(() => null);
  if (!billing)
    return (
      <p className="rounded-2xl bg-white p-5">
        La gestión de pagos no está disponible en este entorno.
      </p>
    );
  return <OwnerBillingPanel initial={billing} />;
}
