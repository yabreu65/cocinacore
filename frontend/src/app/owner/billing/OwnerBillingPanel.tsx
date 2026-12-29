'use client';
import { readBillingResponse } from '@/lib/billing/client-response';
import { useState, type FormEvent } from 'react';
import {
  billingCountries,
  billingPlans,
  currencyFor,
  formatMoney,
  type BillingCountry,
  type BillingPlan,
} from '@/lib/billing/domain';
import type { getOwnerBilling, Offer, Payment } from '@/lib/billing/repository';
type Data = Awaited<ReturnType<typeof getOwnerBilling>>;
const card = 'rounded-2xl border border-bistro-border bg-white p-5 shadow-sm';
const field = 'min-h-11 w-full rounded-xl border border-bistro-border bg-white px-3 py-2 text-base';
const button =
  'min-h-11 rounded-xl bg-bistro-action-primary px-4 font-semibold text-white disabled:opacity-50';
const planName = (p: BillingPlan) => (p === 'home' ? 'Hogar' : 'Profesional');
const countryName = (c: BillingCountry) => (c === 'AR' ? 'Argentina' : 'Venezuela');
const statusName = { pending: 'En revisión', approved: 'Aprobado', rejected: 'Rechazado' };
async function mutate(body: object) {
  const res = await fetch('/api/owner/billing', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-cocina-billing': '1' },
    body: JSON.stringify(body),
  });
  await readBillingResponse<object>(res);
}
function OfferForm({
  plan,
  country,
  offer,
  refresh,
}: {
  plan: BillingPlan;
  country: BillingCountry;
  offer?: Offer;
  refresh: () => Promise<void>;
}) {
  const [price, setPrice] = useState(offer ? (Number(offer.price_minor) / 100).toFixed(2) : '');
  const [bank, setBank] = useState(offer?.bank_instructions ?? '');
  const [enabled, setEnabled] = useState(offer?.enabled ?? false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await mutate({ action: 'offer', plan, country, price, bank, enabled });
      setMessage('Tarifa guardada.');
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Error al guardar.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} className={card + ' space-y-3'}>
      <h3 className="text-lg font-semibold">
        {planName(plan)} · {countryName(country)}
      </h3>
      <label className="grid gap-1 text-sm font-semibold">
        Precio por 30 días ({currencyFor(country)})
        <input
          className={field}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="0.00"
          inputMode="decimal"
          required
          pattern="[0-9]{1,9}([.,][0-9]{1,2})?"
        />
      </label>
      <label className="grid gap-1 text-sm font-semibold">
        Datos bancarios visibles al cliente
        <textarea
          className={field}
          value={bank}
          onChange={(e) => setBank(e.target.value)}
          minLength={5}
          maxLength={1000}
          required
          placeholder="Banco, titular y datos para transferir"
          rows={3}
        />
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />{' '}
        Habilitar esta tarifa
      </label>
      <button className={button} disabled={busy}>
        Guardar tarifa
      </button>
      {message && (
        <p role="status" className="text-sm">
          {message}
        </p>
      )}
    </form>
  );
}
function PaymentReview({
  payment: p,
  refresh,
}: {
  payment: Payment;
  refresh: () => Promise<void>;
}) {
  const [note, setNote] = useState('');
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function decide(decision: 'approved' | 'rejected') {
    setBusy(true);
    setMessage('');
    try {
      await mutate({ action: 'decide', id: p.id, decision, note, bankVerified: verified });
      await refresh();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'No se pudo resolver.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className={card + ' space-y-2'}>
      <h3 className="text-lg font-semibold">
        {p.tenant_name || 'Cuenta'} · {planName(p.plan)}
      </h3>
      <p>
        {formatMoney(p.price_minor, p.country)} · {countryName(p.country)} · {statusName[p.status]}
      </p>
      <p className="text-sm">
        Referencia {p.bank_reference} · {new Date(p.submitted_at).toLocaleDateString('es')}
      </p>
      <a
        href={'/api/owner/billing/receipt/' + p.id}
        className="inline-flex min-h-11 items-center font-semibold text-bistro-action-primary underline"
      >
        Descargar comprobante
      </a>
      {p.status === 'pending' && (
        <div className="space-y-3">
          <label className="grid gap-1 text-sm font-semibold">
            Nota o motivo de rechazo
            <textarea
              className={field}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              rows={2}
            />
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
            />{' '}
            Verifiqué el ingreso y el importe en mi banco.
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              className={button}
              disabled={busy || !verified}
              onClick={() => decide('approved')}
            >
              Aprobar pago
            </button>
            <button
              className="min-h-11 rounded-xl border border-bistro-border px-4 font-semibold disabled:opacity-50"
              disabled={busy || !note.trim()}
              onClick={() => decide('rejected')}
            >
              Rechazar
            </button>
          </div>
        </div>
      )}
      {p.decision_note && <p className="text-sm">{p.decision_note}</p>}
      {message && <p role="status">{message}</p>}
    </article>
  );
}
export default function OwnerBillingPanel({ initial }: { initial: Data }) {
  const [data, setData] = useState(initial);
  async function refresh(page = data.page) {
    const res = await fetch('/api/owner/billing?page=' + page, { cache: 'no-store' });
    if (!res.ok) throw new Error('No se pudo actualizar la lista.');
    setData(await readBillingResponse<Data>(res));
  }
  return (
    <section className="space-y-5">
      <header className="rounded-3xl bg-bistro-inverse p-5 text-white sm:p-8">
        <h1 className="font-bistro-heading text-3xl font-semibold">Suscripciones y pagos</h1>
        <p className="mt-2 text-sm text-bistro-cream">
          Configurá las tarifas y verificá cada transferencia en tu banco antes de aprobarla.
        </p>
      </header>
      <h2 className="text-2xl font-semibold">Tarifas y cuentas bancarias</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {billingPlans.flatMap((plan) =>
          billingCountries.map((country) => (
            <OfferForm
              key={plan + country}
              plan={plan}
              country={country}
              offer={data.offers.find((o) => o.plan === plan && o.country === country)}
              refresh={refresh}
            />
          ))
        )}
      </div>
      <h2 className="text-2xl font-semibold">Comprobantes</h2>
      <p className="text-sm">
        Primero se muestran los pendientes. Página {data.page} de{' '}
        {Math.max(1, Math.ceil(data.total / 50))}.
      </p>
      <div className="flex gap-3">
        <button
          className="rounded-xl border px-4 py-2"
          disabled={data.page <= 1}
          onClick={() => void refresh(data.page - 1)}
        >
          Anterior
        </button>
        <button
          className="rounded-xl border px-4 py-2"
          disabled={data.page * 50 >= data.total}
          onClick={() => void refresh(data.page + 1)}
        >
          Siguiente
        </button>
      </div>
      {!data.payments.length && <p className={card}>Todavía no hay comprobantes.</p>}
      {data.payments.map((p) => (
        <PaymentReview key={p.id} payment={p} refresh={refresh} />
      ))}
    </section>
  );
}
