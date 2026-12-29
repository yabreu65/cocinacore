import type { PoolClient } from 'pg';
import type { AuthUser } from '@/lib/auth/types';
import { scopedTransaction } from '@/lib/db';
import type { BillingCountry, BillingPlan, PaymentStatus } from './domain';

export type Offer = {
  plan: BillingPlan;
  country: BillingCountry;
  price_minor: string;
  bank_instructions: string;
  enabled: boolean;
  updated_at: string;
};
export type Payment = {
  id: string;
  tenant_id: string;
  tenant_name: string;
  plan: BillingPlan;
  country: BillingCountry;
  price_minor: string;
  bank_reference: string;
  status: PaymentStatus;
  submitted_at: string;
  decided_at: string | null;
  decision_note: string | null;
};
const paymentColumns =
  'id, tenant_id, tenant_name, plan, country, price_minor::text, bank_reference, status, submitted_at, decided_at, decision_note';
function scope(user: AuthUser) {
  if (!user.tenant) throw new Error('BILLING_NO_TENANT');
  return { tenantId: user.tenant.tenantId, userId: user.id };
}
export async function getCustomerBilling(user: AuthUser) {
  const s = scope(user);
  return scopedTransaction(s, async (c) => {
    const [tenant, subscription, offers, payments] = await Promise.all([
      c.query<{ trial_ends_at: string | null; tenant_type: BillingPlan }>(
        'select trial_ends_at, tenant_type from public.tenants where id=$1',
        [s.tenantId]
      ),
      c.query<{ paid_until: string }>(
        'select paid_until from public.billing_subscriptions where tenant_id=$1',
        [s.tenantId]
      ),
      c.query<Offer>(
        'select plan,country,price_minor::text,bank_instructions,enabled,updated_at from public.billing_offers where plan=$1 and enabled order by country',
        [user.tenant!.tenantType]
      ),
      c.query<Payment>(
        'select ' +
          paymentColumns +
          ' from public.billing_payments where tenant_id=$1 order by submitted_at desc limit 100',
        [s.tenantId]
      ),
    ]);
    return {
      trialUntil: tenant.rows[0]?.trial_ends_at ?? null,
      paidUntil: subscription.rows[0]?.paid_until ?? null,
      offers: offers.rows,
      payments: payments.rows,
    };
  });
}
export async function submitPayment(
  user: AuthUser,
  input: {
    country: BillingCountry;
    offerVersion: string;
    reference: string;
    mime: string;
    receipt: Buffer;
  }
) {
  const s = scope(user);
  return scopedTransaction(s, async (c) => {
    const r = await c.query<{ id: string }>(
      `insert into public.billing_payments
      (tenant_id,submitted_by,tenant_name,plan,country,price_minor,trial_until,bank_reference,receipt_type,receipt)
      select t.id,$2,left(t.name,200),t.tenant_type,o.country,o.price_minor,t.trial_ends_at,$4,$5,$6
      from public.tenants t join public.billing_offers o on o.plan=t.tenant_type
      where t.id=$1 and o.country=$3 and o.enabled and o.updated_at=$7::timestamptz
      returning id`,
      [
        s.tenantId,
        user.id,
        input.country,
        input.reference,
        input.mime,
        input.receipt,
        input.offerVersion,
      ]
    );
    return r.rows[0]?.id ?? null;
  });
}
export async function getOwnerBilling(user: AuthUser, page = 1) {
  return scopedTransaction(scope(user), async (c) => {
    const offers = await c.query<Offer>(
      'select plan,country,price_minor::text,bank_instructions,enabled,updated_at from public.billing_offers order by plan,country'
    );
    const count = await c.query<{ count: string }>(
      'select count(*)::text as count from public.billing_payments'
    );
    const payments = await c.query<Payment>(
      'select ' +
        paymentColumns +
        " from public.billing_payments order by (status='pending') desc, submitted_at desc, id desc limit 50 offset $1",
      [(page - 1) * 50]
    );
    return {
      offers: offers.rows,
      payments: payments.rows,
      page,
      total: Number(count.rows[0].count),
    };
  });
}
export async function saveOffer(
  user: AuthUser,
  input: {
    plan: BillingPlan;
    country: BillingCountry;
    price: number;
    bank: string;
    enabled: boolean;
  }
) {
  return scopedTransaction(scope(user), (c) =>
    c.query(
      `insert into public.billing_offers(plan,country,price_minor,bank_instructions,enabled)
    values($1,$2,$3,$4,$5) on conflict(plan,country) do update set
    price_minor=excluded.price_minor,bank_instructions=excluded.bank_instructions,enabled=excluded.enabled,updated_at=clock_timestamp()`,
      [input.plan, input.country, input.price, input.bank, input.enabled]
    )
  );
}
export async function decidePayment(
  user: AuthUser,
  id: string,
  decision: 'approved' | 'rejected',
  note: string | null
) {
  return scopedTransaction(scope(user), async (c) => {
    const r = await c.query<{ tenant_id: string; trial_until: string | null }>(
      `update public.billing_payments
      set status=$2,decided_at=now(),decided_by=$3,decision_note=$4
      where id=$1 and status='pending' returning tenant_id,trial_until`,
      [id, decision, user.id, note]
    );
    if (!r.rows[0]) return false;
    if (decision === 'approved') {
      await extendSubscription(c, r.rows[0].tenant_id, r.rows[0].trial_until);
    }
    return true;
  });
}
async function extendSubscription(c: PoolClient, tenantId: string, trialUntil: string | null) {
  await c.query(
    `insert into public.billing_subscriptions(tenant_id,paid_until)
    values($1,greatest(now(),coalesce($2::timestamptz,now())) + interval '720 hours')
    on conflict(tenant_id) do update set
      paid_until=greatest(now(),public.billing_subscriptions.paid_until,coalesce($2::timestamptz,now())) + interval '720 hours',
      updated_at=now()`,
    [tenantId, trialUntil]
  );
}
export async function getReceipt(user: AuthUser, id: string) {
  return scopedTransaction(scope(user), async (c) => {
    const r = await c.query<{ receipt_type: string; receipt: Buffer }>(
      'select receipt_type,receipt from public.billing_payments where id=$1',
      [id]
    );
    return r.rows[0] ?? null;
  });
}

export async function getBillingAccess(user: AuthUser) {
  const s = scope(user);
  const { billingAccessState } = await import('./access');
  return scopedTransaction(s, async (c) => {
    const result = await c.query<{
      trial_until: string | null;
      paid_until: string | null;
      pending_at: string | null;
    }>(
      `
      select t.trial_ends_at as trial_until, s.paid_until,
        (select max(p.submitted_at) from public.billing_payments p
          where p.tenant_id=t.id and p.status='pending') as pending_at
      from public.tenants t left join public.billing_subscriptions s on s.tenant_id=t.id
      where t.id=$1`,
      [s.tenantId]
    );
    if (!result.rows[0]) throw new Error('BILLING_TENANT_NOT_FOUND');
    const r = result.rows[0];
    return billingAccessState({
      trialUntil: r.trial_until,
      paidUntil: r.paid_until,
      pendingAt: r.pending_at,
    });
  });
}
