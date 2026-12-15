'use client';

import {
  AlertCircle,
  Camera,
  CheckCircle2,
  FileImage,
  Pencil,
  Loader2,
  Plus,
  ReceiptText,
  ScanLine,
  Trash2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { safeFetch } from '@/lib/api';
import { INVENTORY_CURRENCIES, isInventoryCurrency } from '@/lib/inventory/inventory-price';
import {
  RECEIPT_MAX_BYTES,
  RECEIPT_MAX_LINES,
  RECEIPT_UNITS,
  receiptDraftSchema,
  validateReceipt,
  type ReceiptDraft,
} from '@/lib/inventory/receipt-import';
import { parsePurchasePrice } from '@/lib/inventory/purchase-price';
import { receiptLineIssues, receiptReviewIssues } from '@/lib/inventory/receipt-review';
import styles from './ReceiptScanner.module.css';

const field =
  'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base text-bistro-text-primary';
const primary =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-bistro-action-primary px-3 py-2 text-center font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50';
const secondary =
  'flex min-h-11 items-center justify-center gap-2 rounded-xl border border-bistro-border bg-white px-3 py-2 text-center font-semibold text-bistro-action-primary disabled:opacity-50';
const blankLine = (): ReceiptDraft['lines'][number] => ({
  name: '',
  quantity: null,
  unit: null,
  amount: null,
  food: true,
});

function needsReview(line: ReceiptDraft['lines'][number]) {
  return Object.values(receiptLineIssues(line)).some(Boolean);
}

function reviewField(invalid: boolean) {
  return {
    className:
      field + (invalid ? ' border-amber-700 bg-amber-50 focus-visible:outline-amber-700' : ''),
    'aria-invalid': invalid || undefined,
  };
}

async function preparePhoto(file: File): Promise<Blob> {
  if (file.size === 0 || file.size > 20 * 1024 * 1024)
    throw new Error('Elige una foto de hasta 20 MB.');
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight || img.naturalWidth * img.naturalHeight > 60000000)
      throw new Error('La foto es demasiado grande.');
    // Strip metadata, retain a useful resolution for small print, limit network size.
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No se pudo preparar la foto.');
    const ratio = Math.min(1, 2600 / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.9, 0.78, 0.65, 0.5]) {
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality)
      );
      if (blob && blob.size <= RECEIPT_MAX_BYTES) return blob;
    }
    throw new Error('Acerca la cámara y vuelve a tomar una foto más pequeña.');
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function ReceiptScanner({
  timeZone,
  onBusyChange,
  onDirtyChange,
  onImported,
  onClose,
}: {
  timeZone?: string;
  onBusyChange: (busy: boolean) => void;
  onDirtyChange: (dirty: boolean) => void;
  onImported: () => Promise<void>;
  onClose: () => void;
}) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState('');
  const [draft, setDraft] = useState<ReceiptDraft | null>(null);
  const [imageHash, setImageHash] = useState('');
  const [busy, setBusy] = useState<'prepare' | 'scan' | 'confirm' | null>(null);
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [editing, setEditing] = useState<number[]>([]);
  const [success, setSuccess] = useState<number | null>(null);
  const [refreshWarning, setRefreshWarning] = useState(false);
  const lock = useRef(false);
  const photoPanel = useRef<HTMLDivElement>(null);
  const reviewPanel = useRef<HTMLDivElement>(null);
  const scanErrorPanel = useRef<HTMLDivElement>(null);
  const controller = useRef<AbortController | null>(null);
  const camera = useRef<HTMLInputElement>(null),
    gallery = useRef<HTMLInputElement>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );
  useEffect(() => () => controller.current?.abort(), []);
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const issues = draft ? receiptReviewIssues(draft, zone) : null;
  useEffect(() => {
    const target =
      busy === 'scan'
        ? photoPanel.current
        : draft
          ? reviewPanel.current
          : error
            ? scanErrorPanel.current
            : null;
    if (!target) return;
    // Do not move focus/scroll on each edit; only scan and initial result trigger this.
    if (busy === 'scan' || (!busy && error && !draft)) {
      target.scrollIntoView({
        block: 'center',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
      });
    }
  }, [busy, draft, error]);
  useEffect(() => {
    if (!imageHash) return;
    reviewPanel.current?.focus({ preventScroll: true });
    reviewPanel.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
  }, [imageHash]);

  function begin(phase: NonNullable<typeof busy>) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(phase);
    onBusyChange(true);
    setError('');
    return true;
  }
  function end() {
    lock.current = false;
    setBusy(null);
    onBusyChange(false);
  }
  function edit(fields: Partial<ReceiptDraft>) {
    setDraft((old) => (old ? { ...old, ...fields } : old));
    setReviewed(false);
    setError('');
  }
  function editLine(index: number, fields: Partial<ReceiptDraft['lines'][number]>) {
    setDraft((old) =>
      old
        ? {
            ...old,
            lines: old.lines.map((line, i) => (i === index ? { ...line, ...fields } : line)),
          }
        : old
    );
    setReviewed(false);
    setError('');
  }
  async function choose(file: File | undefined) {
    if (!file || !begin('prepare')) return;
    setDraft(null);
    setEditing([]);
    setPhoto(null);
    setPreview('');
    setImageHash('');
    setReviewed(false);
    setSuccess(null);
    setRefreshWarning(false);
    onDirtyChange(false);
    try {
      const blob = await preparePhoto(file);
      setPhoto(blob);
      setPreview(URL.createObjectURL(blob));
      onDirtyChange(true);
    } catch {
      setError(
        'No se pudo preparar la imagen. Usa una foto JPEG o PNG nítida, de tamaño razonable.'
      );
    } finally {
      end();
    }
  }
  async function scan() {
    if (!photo || !begin('scan')) return;
    const abort = new AbortController();
    controller.current = abort;
    setDraft(null);
    setImageHash('');
    setReviewed(false);
    try {
      const result = await safeFetch<{ draft: ReceiptDraft; imageHash: string }>(
        '/api/shopping-list/receipt/scan',
        {
          method: 'POST',
          body: photo,
          headers: { 'Content-Type': photo.type },
          credentials: 'same-origin',
          signal: abort.signal,
          cache: 'no-store',
        }
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const parsed = receiptDraftSchema.safeParse(result.data.draft);
      if (!parsed.success || !/^[a-f0-9]{64}$/.test(result.data.imageHash)) {
        setError('La lectura no es válida. Toma otra foto.');
        return;
      }
      setDraft(parsed.data);
      setEditing(parsed.data.lines.flatMap((line, index) => (needsReview(line) ? [index] : [])));
      setImageHash(result.data.imageHash);
    } catch {
      if (!abort.signal.aborted)
        setError(
          'No se pudo conectar con el escáner. Comprueba tu conexión a Internet e inténtalo de nuevo.'
        );
      else setError('Lectura cancelada. Puedes volver a intentarlo.');
    } finally {
      controller.current = null;
      end();
    }
  }
  const confirmInput = draft
    ? { ...draft, imageHash, timeZone: zone, reviewed: true as const }
    : null;
  const validation = confirmInput ? validateReceipt(confirmInput) : null;
  const foodCount = draft?.lines.filter((line) => line.food).length ?? 0;
  let foodTotal: string | null = null;
  if (
    draft?.currency &&
    draft.lines.every(
      (line) => !line.food || parsePurchasePrice({ amount: line.amount, currency: draft.currency })
    )
  ) {
    const cents = draft.lines
      .filter((line) => line.food)
      .reduce(
        (sum, line) =>
          sum +
          BigInt(
            parsePurchasePrice({ amount: line.amount, currency: draft.currency })!.amount.replace(
              '.',
              ''
            )
          ),
        BigInt(0)
      );
    const text = cents.toString().padStart(3, '0');
    foodTotal = text.slice(0, -2) + '.' + text.slice(-2);
  }
  async function confirm() {
    if (!confirmInput || !reviewed || !validation?.ok || !begin('confirm')) return;
    try {
      const result = await safeFetch<{ count: number }>('/api/shopping-list/receipt/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(confirmInput),
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setSuccess(result.data.count);
      setDraft(null);
      setPhoto(null);
      setPreview('');
      setImageHash('');
      setReviewed(false);
      onDirtyChange(false);
      try {
        await onImported();
      } catch {
        setRefreshWarning(true);
      }
    } catch {
      setError(
        'No se pudo verificar el resultado. Consulta tu historial antes de volver a confirmar.'
      );
    } finally {
      end();
    }
  }
  return (
    <section aria-label="Escanear factura del supermercado" className="grid gap-4">
      <div className="rounded-2xl border border-bistro-border bg-white p-4 shadow-sm">
        <div className="flex items-start gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-bistro-surface-warm text-bistro-action-primary">
            <ReceiptText size={26} aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-bistro-heading text-2xl font-semibold">Escanear factura</h2>
            <p className="mt-1 text-sm text-bistro-text-secondary">
              Una foto, una revisión y los alimentos llegan a tu despensa.
            </p>
          </div>
        </div>
        <ol
          aria-label="Pasos de la factura"
          className="mt-4 grid grid-cols-3 gap-1 text-center text-xs font-semibold"
        >
          {['Foto', 'Revisión', 'Confirmación'].map((label, i) => (
            <li
              key={label}
              aria-current={(success !== null ? 2 : draft ? 1 : 0) === i ? 'step' : undefined}
              className={
                'rounded-xl px-1 py-3 ' +
                ((success !== null ? 2 : draft ? 1 : 0) >= i
                  ? 'bg-bistro-inverse text-white'
                  : 'bg-bistro-surface-warm text-bistro-text-secondary')
              }
            >
              {i + 1}. {label}
            </li>
          ))}
        </ol>
      </div>
      {success !== null ? (
        <div className="grid gap-4 rounded-2xl border border-bistro-border bg-white p-5 text-center">
          <CheckCircle2 className="mx-auto text-bistro-success" size={42} aria-hidden="true" />
          <h3 className="font-bistro-heading text-2xl font-semibold">Factura registrada</h3>
          <p role="status">{success} productos ingresados en tu despensa y gastos.</p>
          {refreshWarning && (
            <p role="alert">
              La compra se guardó, pero no se actualizó la lista en pantalla. Recarga para ver los
              cambios.
            </p>
          )}
          <Link href="/recipes/inventory" className={primary}>
            Ver mi despensa
          </Link>
          <button type="button" onClick={onClose} className={secondary}>
            Volver a compras
          </button>
        </div>
      ) : (
        <>
          <div className="grid gap-3 rounded-2xl border border-bistro-border bg-white p-4">
            {!draft && <h3 className="text-base font-semibold">Fotografía el ticket completo</h3>}
            {!draft && (
              <p className="text-sm text-bistro-text-secondary">
                Evita reflejos y cubre los datos personales o de tarjetas. La foto se envía al
                proveedor de reconocimiento; CocinaCore no guarda el archivo.
              </p>
            )}
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                void choose(file);
              }}
            />
            <input
              ref={gallery}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                void choose(file);
              }}
            />
            {!draft && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!!busy}
                  className={secondary}
                  onClick={() => camera.current?.click()}
                >
                  <Camera size={20} aria-hidden="true" /> Tomar foto
                </button>
                <button
                  type="button"
                  disabled={!!busy}
                  className={secondary}
                  onClick={() => gallery.current?.click()}
                >
                  <FileImage size={20} aria-hidden="true" /> Elegir foto
                </button>
              </div>
            )}
            {draft && (
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-semibold">Foto reconocida</p>
                <button
                  type="button"
                  disabled={!!busy}
                  onClick={() => {
                    if (window.confirm('¿Reemplazar la foto y descartar esta revisión?'))
                      gallery.current?.click();
                  }}
                  className="min-h-11 text-sm font-semibold text-bistro-action-primary"
                >
                  Cambiar foto
                </button>
              </div>
            )}
            {preview && (
              <details
                key={busy === 'scan' ? 'scanning' : 'preview'}
                open={!draft}
                className="rounded-xl border border-bistro-border p-2"
              >
                <summary className="cursor-pointer p-2 text-sm font-semibold">
                  Ver foto de la factura
                </summary>
                <div
                  ref={photoPanel}
                  className="relative mx-auto w-fit max-w-full overflow-hidden rounded-lg"
                  aria-busy={busy === 'scan'}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={preview}
                    alt="Foto seleccionada de la factura"
                    className="mx-auto max-h-[420px] max-w-full rounded-lg object-contain"
                  />
                  {busy === 'scan' && (
                    <div className={styles.scanOverlay} aria-hidden="true">
                      <span className={styles.scanBeam} />
                      <span className={styles.scanCorners} />
                    </div>
                  )}
                </div>
              </details>
            )}
            {busy === 'prepare' && (
              <p role="status" className="flex items-center gap-2 text-sm">
                <Loader2 className="animate-spin" aria-hidden="true" /> Preparando foto…
              </p>
            )}
            {photo && !draft && (
              <button
                type="button"
                disabled={!!busy}
                className={primary}
                onClick={() => void scan()}
              >
                {busy === 'scan' ? (
                  <>
                    <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> Leyendo
                    factura…
                  </>
                ) : (
                  <>
                    <ScanLine size={20} aria-hidden="true" /> Leer factura
                  </>
                )}
              </button>
            )}
            {busy === 'scan' && (
              <div className="grid gap-2 rounded-xl bg-bistro-surface-warm p-3 text-center">
                <p role="status" className="text-sm font-semibold">
                  Reconociendo productos, cantidades e importes…
                </p>
                <p className="text-xs text-bistro-text-secondary">
                  No se ha guardado ninguna compra.
                </p>
                <button
                  type="button"
                  className={secondary}
                  onClick={() => controller.current?.abort()}
                >
                  Cancelar lectura
                </button>
              </div>
            )}
            {error && !draft && (
              <div
                ref={scanErrorPanel}
                role="alert"
                className="flex items-start gap-3 rounded-xl border border-bistro-danger/30 bg-white p-3 text-sm text-bistro-danger"
              >
                <AlertCircle size={20} className="shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-semibold">No se pudo completar la lectura</p>
                  <p className="mt-1">{error}</p>
                </div>
              </div>
            )}
          </div>
          {draft && (
            <div
              ref={reviewPanel}
              tabIndex={-1}
              className="grid scroll-mt-20 gap-4 rounded-2xl border border-bistro-border bg-white p-4"
            >
              <div>
                <h3 className="font-bistro-heading text-xl font-semibold">
                  Revisa los datos detectados
                </h3>
                <p className="mt-1 text-sm text-bistro-text-secondary">
                  Corrige nombres, cantidades y precios. Deja fuera productos no alimenticios. Los
                  campos ilegibles no se completan automáticamente.
                </p>
              </div>
              {issues && (
                <div
                  role="status"
                  className={
                    'flex items-start gap-2 rounded-xl p-3 text-sm font-semibold ' +
                    (issues.count || issues.mismatch
                      ? 'border border-amber-300 bg-amber-50 text-amber-900'
                      : 'bg-bistro-surface-warm text-bistro-text-primary')
                  }
                >
                  {issues.count || issues.mismatch ? (
                    <AlertCircle size={20} className="shrink-0" aria-hidden="true" />
                  ) : (
                    <CheckCircle2 size={20} className="shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {issues.count ? issues.count + ' campos por revisar.' : 'Datos completos.'}{' '}
                    {issues.mismatch
                      ? 'Los importes no coinciden con el total.'
                      : issues.count
                        ? 'Completa los campos marcados.'
                        : 'Comprueba que coincidan con tu ticket.'}
                  </span>
                </div>
              )}
              <fieldset disabled={!!busy} className="grid min-w-0 gap-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="grid gap-1 text-sm font-semibold">
                    Comercio
                    <input
                      {...reviewField(!!issues?.fields.merchant)}
                      maxLength={200}
                      value={draft.merchant ?? ''}
                      onChange={(e) => edit({ merchant: e.target.value })}
                    />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold">
                    Número completo de factura
                    <input
                      {...reviewField(!!issues?.fields.number)}
                      maxLength={100}
                      value={draft.number ?? ''}
                      onChange={(e) => edit({ number: e.target.value })}
                    />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold">
                    Fecha de compra
                    <input
                      {...reviewField(!!issues?.fields.date)}
                      type="date"
                      value={draft.date ?? ''}
                      onChange={(e) => edit({ date: e.target.value || null })}
                    />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold">
                    Moneda
                    <select
                      {...reviewField(!!issues?.fields.currency)}
                      value={draft.currency ?? ''}
                      onChange={(e) =>
                        edit({
                          currency: isInventoryCurrency(e.target.value) ? e.target.value : null,
                        })
                      }
                    >
                      <option value="">Seleccionar</option>
                      {INVENTORY_CURRENCIES.map((c) => (
                        <option key={c}>{c}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="grid gap-1 text-sm font-semibold">
                  Total pagado en la factura
                  <input
                    {...reviewField(!!(issues?.fields.total || issues?.mismatch))}
                    inputMode="decimal"
                    value={draft.total ?? ''}
                    onChange={(e) => edit({ total: e.target.value || null })}
                  />
                </label>
                {draft.lines.map((line, i) => (
                  <fieldset
                    key={i}
                    className={
                      'grid min-w-0 gap-2 rounded-xl border p-3 ' +
                      (needsReview(line)
                        ? 'border-amber-500 bg-amber-50/40'
                        : 'border-bistro-border')
                    }
                  >
                    <legend className="px-1 text-xs font-semibold text-bistro-text-secondary">
                      Producto {i + 1}
                    </legend>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-semibold">
                          {line.name.trim() || 'Producto sin identificar'}
                        </p>
                        <p className="text-sm text-bistro-text-secondary">
                          {line.food
                            ? line.quantity && line.unit
                              ? line.quantity + ' ' + line.unit
                              : 'Cantidad por revisar'
                            : 'No alimenticio o excluido'}
                        </p>
                      </div>
                      <strong className="shrink-0 text-right text-sm">
                        {line.amount
                          ? (draft.currency ? draft.currency + ' ' : '') + line.amount
                          : 'Importe pendiente'}
                      </strong>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                        <input
                          type="checkbox"
                          checked={line.food}
                          onChange={(e) => {
                            editLine(i, { food: e.target.checked });
                            if (e.target.checked && needsReview({ ...line, food: true }))
                              setEditing((old) => (old.includes(i) ? old : [...old, i]));
                          }}
                          className="size-5 accent-bistro-action-primary"
                        />{' '}
                        Ingresar a despensa
                      </label>
                      <button
                        type="button"
                        aria-expanded={editing.includes(i)}
                        aria-label={
                          (editing.includes(i) ? 'Cerrar edición de ' : 'Editar ') +
                          (line.name || 'producto ' + (i + 1))
                        }
                        onClick={() =>
                          setEditing((old) =>
                            old.includes(i) ? old.filter((x) => x !== i) : [...old, i]
                          )
                        }
                        className="flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-semibold text-bistro-action-primary"
                      >
                        <Pencil size={16} aria-hidden="true" />
                        {editing.includes(i) ? 'Cerrar' : 'Editar'}
                      </button>
                    </div>
                    {needsReview(line) && (
                      <p className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                        <AlertCircle size={16} aria-hidden="true" /> Revisar datos pendientes
                      </p>
                    )}
                    {editing.includes(i) && (
                      <>
                        <label className="grid gap-1 text-sm font-semibold">
                          Nombre del producto
                          <input
                            {...reviewField(!!issues?.lines[i]?.name)}
                            maxLength={200}
                            value={line.name}
                            onChange={(e) => editLine(i, { name: e.target.value })}
                          />
                        </label>
                        {line.food && (
                          <div className="grid grid-cols-2 gap-2">
                            <label className="grid gap-1 text-sm font-semibold">
                              Cantidad
                              <input
                                {...reviewField(!!issues?.lines[i]?.quantity)}
                                inputMode="decimal"
                                value={line.quantity ?? ''}
                                onChange={(e) => editLine(i, { quantity: e.target.value || null })}
                              />
                            </label>
                            <label className="grid gap-1 text-sm font-semibold">
                              Unidad
                              <select
                                {...reviewField(!!issues?.lines[i]?.unit)}
                                value={line.unit ?? ''}
                                onChange={(e) =>
                                  editLine(i, {
                                    unit: RECEIPT_UNITS.find((u) => u === e.target.value) ?? null,
                                  })
                                }
                              >
                                <option value="">Elegir</option>
                                {RECEIPT_UNITS.map((u) => (
                                  <option key={u}>{u}</option>
                                ))}
                              </select>
                            </label>
                          </div>
                        )}
                        <label className="grid gap-1 text-sm font-semibold">
                          Importe final del producto
                          <input
                            {...reviewField(!!issues?.lines[i]?.amount)}
                            inputMode="decimal"
                            value={line.amount ?? ''}
                            onChange={(e) => editLine(i, { amount: e.target.value || null })}
                          />
                        </label>
                        <button
                          type="button"
                          aria-label={'Eliminar línea ' + (i + 1)}
                          className="flex min-h-11 items-center gap-2 text-sm text-bistro-action-primary"
                          onClick={() => {
                            edit({ lines: draft.lines.filter((_, idx) => idx !== i) });
                            setEditing((old) =>
                              old.filter((x) => x !== i).map((x) => (x > i ? x - 1 : x))
                            );
                          }}
                        >
                          <Trash2 size={18} aria-hidden="true" /> Eliminar línea incorrecta
                        </button>
                      </>
                    )}
                    {!line.food && (
                      <p className="text-xs text-bistro-text-secondary">
                        Excluido de despensa y gastos de alimentación.
                      </p>
                    )}
                  </fieldset>
                ))}
                <button
                  type="button"
                  disabled={draft.lines.length >= RECEIPT_MAX_LINES}
                  className={secondary}
                  onClick={() => {
                    setEditing((old) => [...old, draft.lines.length]);
                    edit({ lines: [...draft.lines, blankLine()] });
                  }}
                >
                  <Plus size={18} aria-hidden="true" /> Añadir producto faltante
                </button>
                <div className="rounded-xl bg-bistro-surface-warm p-3">
                  <p className="text-sm font-semibold">{foodCount} productos para ingresar</p>
                  <p className="mt-1 text-lg font-semibold">
                    {foodTotal === null
                      ? 'Importe de alimentos pendiente'
                      : draft.currency + ' ' + foodTotal}
                  </p>
                  <p className="mt-1 text-xs text-bistro-text-secondary">
                    Los descuentos deben estar repartidos en los importes finales; no se registran
                    diferencias sin revisar.
                  </p>
                </div>
                {validation && !validation.ok && (
                  <p
                    className="rounded-xl border border-bistro-border p-3 text-sm text-bistro-action-primary"
                    role="status"
                  >
                    {validation.error}
                  </p>
                )}
                <label className="flex min-h-11 items-start gap-2 rounded-xl border border-bistro-border p-3 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-5 shrink-0 accent-bistro-action-primary"
                    checked={reviewed}
                    onChange={(e) => setReviewed(e.target.checked)}
                  />
                  <span>
                    He revisado el ticket. Estos alimentos están en casa, no los he registrado antes
                    y los importes son correctos. Entiendo que no se marcarán automáticamente
                    productos pendientes de la lista.
                  </span>
                </label>
              </fieldset>
              <button
                type="button"
                disabled={!!busy || !reviewed || !validation?.ok}
                className={primary}
                onClick={() => void confirm()}
              >
                {busy === 'confirm' ? (
                  <>
                    <Loader2 className="animate-spin" aria-hidden="true" /> Registrando…
                  </>
                ) : (
                  <>Confirmar e ingresar a despensa</>
                )}
              </button>
            </div>
          )}
          {error && draft && (
            <p
              role="alert"
              className="rounded-xl border border-bistro-danger/30 bg-white p-3 text-sm text-bistro-danger"
            >
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
