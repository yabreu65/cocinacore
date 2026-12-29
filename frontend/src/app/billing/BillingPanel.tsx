'use client';
import { readBillingResponse } from '@/lib/billing/client-response';
import { billingAccessState } from '@/lib/billing/access';
import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { currencyFor, formatMoney, type BillingCountry } from '@/lib/billing/domain';
import type { getCustomerBilling } from '@/lib/billing/repository';
type Data = Awaited<ReturnType<typeof getCustomerBilling>>;
const card = 'rounded-2xl border border-bistro-border bg-white p-5 shadow-sm';
const field = 'min-h-11 w-full rounded-xl border border-bistro-border bg-white px-3 py-2 text-base';
const labels = { pending: 'En revisión', approved: 'Aprobado', rejected: 'Rechazado' };
const date = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString('es', { dateStyle: 'medium', timeZone: 'UTC' })
    : 'Sin fecha';

export default function BillingPanel({
  initial,
  plan,
  canPay,
}: {
  initial: Data;
  plan: 'home' | 'professional';
  canPay: boolean;
}) {
  const [data, setData] = useState(initial);
  const [now] = useState(() => Date.now());
  const [country, setCountry] = useState<BillingCountry | ''>('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const offer = data.offers.find((o) => o.country === country);
  const pending = data.payments.some((p) => p.status === 'pending');
  const until =
    data.paidUntil && (!data.trialUntil || Date.parse(data.paidUntil) > Date.parse(data.trialUntil))
      ? data.paidUntil
      : data.trialUntil;
  const active = until !== null && Date.parse(until) > now;
  const pendingAt = data.payments.find((p) => p.status === 'pending')?.submitted_at ?? null;
  const grace =
    billingAccessState({
      trialUntil: data.trialUntil,
      paidUntil: data.paidUntil,
      pendingAt,
      now,
    }) === 'grace';
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!offer || busy) return;
    const form = e.currentTarget;
    const body = new FormData(form);
    body.set('country', offer.country);
    body.set('version', offer.updated_at);
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch('/api/billing', {
        method: 'POST',
        headers: { 'x-cocina-billing': '1' },
        body,
      });
      await readBillingResponse<object>(res);
      setMessage('Comprobante enviado. El administrador revisará la transferencia.');
      form.reset();
      setCountry('');
      const fresh = await fetch('/api/billing', { cache: 'no-store' });
      if (fresh.ok) setData(await readBillingResponse<Data>(fresh));
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'No se pudo enviar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-4">
      <section className={card}>
        <p className="text-sm text-bistro-text-secondary">Plan actual</p>
        <h2 className="font-bistro-heading text-2xl font-semibold">
          {plan === 'home' ? 'Hogar' : 'Profesional'}
        </h2>
        <p className="mt-2">
          {grace
            ? 'Acceso temporal mientras se revisa el pago'
            : active
              ? 'Vigente hasta el ' + date(until)
              : until
                ? 'Vigencia finalizada el ' + date(until)
                : 'Sin fecha de vigencia registrada'}
        </p>
        {data.trialUntil && (
          <p className="text-sm text-bistro-text-secondary">
            Fin de prueba {date(data.trialUntil)}
          </p>
        )}
      </section>
      <section className={card}>
        <h2 className="text-xl font-semibold">Pagar por transferencia</h2>
        <p className="mt-2 text-sm text-bistro-text-secondary">
          Elegí tu país, transferí el importe indicado y adjuntá el comprobante. Cada pago aprobado
          agrega 30 días de servicio.
        </p>
        {!canPay ? (
          <p className="mt-3">El titular o administrador del hogar debe enviar el comprobante.</p>
        ) : pending ? (
          <p className="mt-3 rounded-xl bg-bistro-surface-warm p-3">
            Ya hay un comprobante en revisión.
          </p>
        ) : !data.offers.length ? (
          <p className="mt-3 rounded-xl bg-bistro-surface-warm p-3">
            Los datos de pago todavía no están disponibles para este plan.
          </p>
        ) : (
          <form className="mt-4 space-y-4" onSubmit={submit}>
            <label className="grid gap-1 font-semibold">
              País y moneda
              <select
                className={field}
                value={country}
                onChange={(e) => setCountry(e.target.value as BillingCountry | '')}
                required
              >
                <option value="">Seleccioná un país</option>
                {data.offers.map((o) => (
                  <option key={o.country} value={o.country}>
                    {o.country === 'AR' ? 'Argentina' : 'Venezuela'} · {currencyFor(o.country)}
                  </option>
                ))}
              </select>
            </label>
            {offer && (
              <>
                <div className="rounded-xl bg-bistro-surface-warm p-4">
                  <p className="text-lg font-bold">
                    {formatMoney(offer.price_minor, offer.country)} por 30 días
                  </p>
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm">
                    {offer.bank_instructions}
                  </p>
                </div>
                <label className="grid gap-1 font-semibold">
                  Referencia de transferencia
                  <input
                    className={field}
                    name="reference"
                    minLength={4}
                    maxLength={80}
                    required
                    placeholder="Número de operación bancaria"
                  />
                </label>
                <label className="grid gap-1 font-semibold">
                  Comprobante
                  <input
                    className={field}
                    name="receipt"
                    type="file"
                    accept="image/png,image/jpeg"
                    required
                  />
                  <span className="text-xs font-normal text-bistro-text-secondary">
                    PNG o JPG, hasta 2 MB.
                  </span>
                </label>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" required className="mt-1" /> Confirmo que transferí el
                  importe indicado.
                </label>
                <button
                  disabled={busy}
                  className="min-h-11 rounded-xl bg-bistro-action-primary px-5 font-semibold text-white disabled:opacity-50"
                >
                  {busy ? 'Enviando…' : 'Enviar comprobante'}
                </button>
              </>
            )}
          </form>
        )}
        {message && (
          <p role="status" className="mt-3 text-sm font-semibold">
            {message}
          </p>
        )}
      </section>
      <section className={card}>
        <h2 className="text-xl font-semibold">Historial de pagos</h2>
        {!data.payments.length ? (
          <p className="mt-2 text-sm">Todavía no hay comprobantes.</p>
        ) : (
          <ul className="mt-3 divide-y divide-bistro-border">
            {data.payments.map((p) => (
              <li key={p.id} className="py-3">
                <p className="font-semibold">
                  {formatMoney(p.price_minor, p.country)} · {labels[p.status]}
                </p>
                <p className="text-sm text-bistro-text-secondary">
                  {date(p.submitted_at)} · Ref. {p.bank_reference}
                </p>
                {p.decision_note && <p className="text-sm">{p.decision_note}</p>}
                <a
                  href={'/api/billing/receipt/' + p.id}
                  className="text-sm font-semibold underline"
                >
                  Descargar comprobante
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Link
        href={plan === 'home' ? '/profile' : '/members'}
        className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border bg-white px-4 font-semibold"
      >
        {plan === 'home' ? 'Mis comensales' : 'Gestionar miembros'}
      </Link>
    </div>
  );
}
