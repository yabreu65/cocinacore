'use client';

import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  FileImage,
  ScanLine,
  AlertCircle,
  Loader2,
  Plus,
  Trash2,
} from 'lucide-react';
import { safeFetch } from '@/lib/api';
import { preparePhoto } from '@/lib/inventory/prepare-photo';
import {
  foodPhotoDraft,
  validateFoodPhoto,
  PHOTO_UNITS,
  FOOD_PHOTO_MAX_LINES,
  type FoodPhotoLine,
} from '@/lib/inventory/food-photo';
import { ingredientIdentity } from '@/lib/inventory/normalize-inventory';
import { parseInventoryDecimal } from '@/lib/inventory/inventory-input';
import styles from '@/app/shopping-list/ReceiptScanner.module.css';

type Row = FoodPhotoLine & { included: boolean; separateLot: boolean };
const field =
  'min-h-11 w-full min-w-0 rounded-xl border border-bistro-border bg-white px-3 py-2 text-base';
const primary =
  'flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-bistro-action-primary px-4 py-3 font-semibold text-white disabled:opacity-50';
const secondary =
  'flex min-h-11 items-center justify-center gap-2 rounded-xl border border-bistro-border bg-white px-3 py-2 text-sm font-semibold text-bistro-action-primary disabled:opacity-50';
const panel = 'grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm';
const badQuantity = (row: Row) => {
  const n = parseInventoryDecimal(row.quantity);
  return (
    n === null ||
    n <= 0 ||
    (!!row.unit && ['unidad', 'paquete'].includes(row.unit) && !Number.isInteger(n))
  );
};
const marked = (bad: boolean) => ({
  className: field + (bad ? ' border-amber-700 bg-amber-50' : ''),
  'aria-invalid': bad || undefined,
});
export default function FoodPhotoScanner({
  existingNames,
  onClose,
  onImported,
}: {
  existingNames: string[];
  onClose: () => void;
  onImported: () => Promise<void>;
}) {
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [preview, setPreview] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [hash, setHash] = useState('');
  const [busy, setBusy] = useState<'prepare' | 'scan' | 'save' | null>(null);
  const [error, setError] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [success, setSuccess] = useState<number | null>(null);
  const lock = useRef(false);
  const controller = useRef<AbortController | null>(null);
  const camera = useRef<HTMLInputElement>(null),
    gallery = useRef<HTMLInputElement>(null);
  const imagePanel = useRef<HTMLDivElement>(null),
    reviewPanel = useRef<HTMLDivElement>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (busy === 'scan')
      imagePanel.current?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, [busy]);
  useEffect(() => {
    if (hash) {
      reviewPanel.current?.focus({ preventScroll: true });
      reviewPanel.current?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  }, [hash]);
  const identities = new Set(existingNames.map(ingredientIdentity));
  const chosen = rows?.filter((r) => r.included) ?? [];
  const repeated = new Set(
    chosen
      .filter((r, i) =>
        chosen.some(
          (other, j) => j !== i && ingredientIdentity(other.name) === ingredientIdentity(r.name)
        )
      )
      .map((r) => ingredientIdentity(r.name))
  );
  const needsLot = chosen.some((r) => identities.has(ingredientIdentity(r.name)) && !r.separateLot);
  const body = {
    imageHash: hash,
    reviewed: true,
    lines: chosen.map((r) => ({
      name: r.name,
      quantity: r.quantity ?? '',
      unit: r.unit,
      separateLot: r.separateLot,
    })),
  };
  const validation = validateFoodPhoto(body);
  const issueCount = chosen.filter(
    (r) =>
      !r.name.trim() ||
      !r.unit ||
      badQuantity(r) ||
      repeated.has(ingredientIdentity(r.name)) ||
      (identities.has(ingredientIdentity(r.name)) && !r.separateLot)
  ).length;
  function begin(phase: NonNullable<typeof busy>) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(phase);
    setError('');
    return true;
  }
  function end() {
    lock.current = false;
    setBusy(null);
  }
  function change(i: number, fields: Partial<Row>) {
    setRows(
      (old) =>
        old?.map((r, j) =>
          j === i ? { ...r, ...fields, ...('name' in fields ? { separateLot: false } : {}) } : r
        ) ?? null
    );
    setReviewed(false);
    setError('');
  }
  function close() {
    if (lock.current) return;
    if (
      success !== null ||
      !photo ||
      window.confirm('¿Salir y descartar el reconocimiento sin guardar?')
    )
      onClose();
  }
  async function choose(file: File | undefined) {
    if (!file || !begin('prepare')) return;
    setRows(null);
    setHash('');
    setReviewed(false);
    setPhoto(null);
    setPreview('');
    try {
      const blob = await preparePhoto(file);
      setPhoto(blob);
      setPreview(URL.createObjectURL(blob));
    } catch {
      setError('No se pudo preparar la foto. Elige una imagen JPEG o PNG nítida de hasta 20 MB.');
    } finally {
      end();
    }
  }
  async function scan() {
    if (!photo || !begin('scan')) return;
    const abort = new AbortController();
    controller.current = abort;
    try {
      const result = await safeFetch<{ draft: unknown; imageHash: string }>(
        '/api/inventory/photo/scan',
        {
          method: 'POST',
          headers: { 'Content-Type': photo.type },
          body: photo,
          credentials: 'same-origin',
          signal: abort.signal,
        }
      );
      if (!result.ok) {
        setError(result.error);
        return;
      }
      const parsed = foodPhotoDraft.safeParse(result.data.draft);
      if (!parsed.success || !/^[a-f0-9]{64}$/.test(result.data.imageHash)) {
        setError('No se obtuvo una lectura válida. Intenta otra foto.');
        return;
      }
      setRows(parsed.data.lines.map((row) => ({ ...row, included: true, separateLot: false })));
      setHash(result.data.imageHash);
    } catch {
      setError(
        abort.signal.aborted
          ? 'Lectura cancelada. Puedes volver a intentarlo.'
          : 'No se pudo conectar con CocinaCore. Comprueba tu conexión.'
      );
    } finally {
      controller.current = null;
      end();
    }
  }
  async function save() {
    if (!reviewed || !validation.ok || needsLot || !begin('save')) return;
    try {
      const result = await safeFetch<{ count: number }>('/api/inventory/photo/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(body),
      });
      if (!result.ok) {
        setError(result.error);
        if (result.status === 409) {
          setReviewed(false);
          await onImported();
        }
        return;
      }
      setSuccess(result.data.count);
      setRows(null);
      setPhoto(null);
      setPreview('');
      setHash('');
      await onImported();
    } catch {
      setError(
        'No se pudo verificar el resultado. Revisa tu despensa antes de volver a confirmar.'
      );
    } finally {
      end();
    }
  }
  return (
    <section aria-label="Reconocer alimentos por fotografía" className="grid gap-4">
      <button
        type="button"
        className="flex min-h-11 items-center gap-2 text-sm font-semibold text-bistro-action-primary disabled:opacity-50"
        disabled={!!busy}
        onClick={close}
      >
        <ArrowLeft size={18} aria-hidden="true" /> Volver a mi despensa
      </button>
      <div className={panel}>
        <div className="flex items-center gap-3">
          <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-bistro-surface-warm text-bistro-action-primary">
            <Camera size={25} aria-hidden="true" />
          </span>
          <div>
            <h1 className="font-bistro-heading text-2xl font-semibold">Reconocer alimentos</h1>
            <p className="text-sm text-bistro-text-secondary">
              Una foto para agregar varios ingredientes.
            </p>
          </div>
        </div>
        <ol aria-label="Pasos" className="grid grid-cols-3 gap-1 text-center text-xs font-semibold">
          {['Foto', 'Revisión', 'Listo'].map((step, i) => (
            <li
              key={step}
              aria-current={(success !== null ? 2 : rows ? 1 : 0) === i ? 'step' : undefined}
              className={
                'rounded-xl px-1 py-3 ' +
                ((success !== null ? 2 : rows ? 1 : 0) >= i
                  ? 'bg-bistro-inverse text-white'
                  : 'bg-bistro-surface-warm')
              }
            >
              {i + 1}. {step}
            </li>
          ))}
        </ol>
      </div>
      {success !== null ? (
        <div className={panel + ' text-center'}>
          <CheckCircle2 size={44} className="mx-auto text-bistro-success" aria-hidden="true" />
          <h2 className="font-bistro-heading text-2xl font-semibold">Alimentos ingresados</h2>
          <p role="status">
            {success} ingredientes agregados a tu despensa. No se registraron gastos.
          </p>
          <button type="button" className={primary} disabled={!!busy} onClick={onClose}>
            Ver mi despensa
          </button>
        </div>
      ) : (
        <>
          <div className={panel}>
            {!rows && (
              <>
                <h2 className="font-semibold">Fotografía los alimentos</h2>
                <p className="text-sm text-bistro-text-secondary">
                  Separa los productos para que se vean bien. Si están envasados, muestra su
                  etiqueta. La foto se envía al proveedor de reconocimiento; CocinaCore no guarda la
                  imagen.
                </p>
              </>
            )}
            <input
              ref={camera}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void choose(f);
              }}
            />
            <input
              ref={gallery}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                void choose(f);
              }}
            />
            {!rows ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={secondary}
                  disabled={!!busy}
                  onClick={() => camera.current?.click()}
                >
                  <Camera size={20} aria-hidden="true" /> Tomar foto
                </button>
                <button
                  type="button"
                  className={secondary}
                  disabled={!!busy}
                  onClick={() => gallery.current?.click()}
                >
                  <FileImage size={20} aria-hidden="true" /> Elegir foto
                </button>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">Foto reconocida</p>
                <button
                  type="button"
                  className={secondary}
                  disabled={!!busy}
                  onClick={() => {
                    if (window.confirm('¿Cambiar la foto y descartar la revisión?'))
                      gallery.current?.click();
                  }}
                >
                  Cambiar foto
                </button>
              </div>
            )}
            {preview && (
              <details
                key={busy === 'scan' ? 'scan' : rows ? 'review' : 'photo'}
                open={!rows}
                className="rounded-xl border border-bistro-border p-2"
              >
                <summary className="cursor-pointer p-2 text-sm font-semibold">
                  Ver fotografía
                </summary>
                <div
                  ref={imagePanel}
                  aria-busy={busy === 'scan'}
                  className="relative mx-auto w-fit max-w-full overflow-hidden rounded-lg"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={preview}
                    alt="Fotografía de alimentos seleccionada"
                    className="mx-auto max-h-[420px] max-w-full object-contain"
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
            {busy === 'prepare' && <p role="status">Preparando foto…</p>}
            {photo && !rows && (
              <button
                type="button"
                className={primary}
                disabled={!!busy}
                onClick={() => void scan()}
              >
                {busy === 'scan' ? (
                  <>
                    <Loader2 className="motion-safe:animate-spin" aria-hidden="true" /> Reconociendo
                    alimentos…
                  </>
                ) : (
                  <>
                    <ScanLine size={20} aria-hidden="true" /> Reconocer alimentos
                  </>
                )}
              </button>
            )}
            {busy === 'scan' && (
              <div className="grid gap-2 rounded-xl bg-bistro-surface-warm p-3 text-center">
                <p role="status" className="text-sm font-semibold">
                  Identificando los alimentos visibles…
                </p>
                <p className="text-xs">Todavía no se ha guardado nada.</p>
                <button
                  type="button"
                  className={secondary}
                  onClick={() => controller.current?.abort()}
                >
                  Cancelar lectura
                </button>
              </div>
            )}
          </div>
          {rows && (
            <div ref={reviewPanel} tabIndex={-1} className={panel + ' scroll-mt-20'}>
              <h2 className="font-bistro-heading text-xl font-semibold">
                Revisa los alimentos reconocidos
              </h2>
              <p className="text-sm text-bistro-text-secondary">
                Las cantidades sugeridas son orientativas hasta que las confirmes. Pesa los
                alimentos cuando no se conozca su peso. No vuelvas a ingresar alimentos que ya
                registraste.
              </p>
              <div
                role="status"
                className={
                  'rounded-xl p-3 text-sm font-semibold ' +
                  (issueCount
                    ? 'bg-amber-50 text-amber-900 border border-amber-300'
                    : 'bg-bistro-surface-warm')
                }
              >
                {chosen.length} alimentos seleccionados ·{' '}
                {issueCount
                  ? issueCount + ' por revisar'
                  : 'Datos completos, verifica antes de guardar'}
              </div>
              <fieldset disabled={!!busy} className="grid min-w-0 gap-3">
                {rows.map((r, i) => {
                  const same = identities.has(ingredientIdentity(r.name));
                  const repeat = repeated.has(ingredientIdentity(r.name));
                  const pending =
                    r.included &&
                    (!r.name.trim() ||
                      badQuantity(r) ||
                      !r.unit ||
                      repeat ||
                      (same && !r.separateLot));
                  return (
                    <fieldset
                      key={i}
                      className={
                        'grid min-w-0 gap-3 rounded-xl border p-3 ' +
                        (pending ? 'border-amber-500 bg-amber-50/40' : 'border-bistro-border')
                      }
                    >
                      <legend className="px-1 text-xs font-semibold">Alimento {i + 1}</legend>
                      <div className="flex items-center justify-between gap-2">
                        <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
                          <input
                            type="checkbox"
                            checked={r.included}
                            onChange={(e) => change(i, { included: e.target.checked })}
                            className="size-5 accent-bistro-action-primary"
                          />{' '}
                          Ingresar a despensa
                        </label>
                        <button
                          type="button"
                          aria-label={'Eliminar alimento ' + (i + 1)}
                          className="min-h-11 rounded-lg border border-bistro-border px-3"
                          onClick={() => {
                            setRows((old) => old?.filter((_, j) => j !== i) ?? null);
                            setReviewed(false);
                          }}
                        >
                          <Trash2 size={18} aria-hidden="true" />
                        </button>
                      </div>
                      <label className="grid gap-1 text-sm font-semibold">
                        Nombre del alimento
                        <input
                          {...marked(r.included && !r.name.trim())}
                          maxLength={160}
                          value={r.name}
                          onChange={(e) => change(i, { name: e.target.value })}
                        />
                      </label>
                      {r.included && (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <label className="grid gap-1 text-sm font-semibold">
                              Cantidad
                              <input
                                {...marked(badQuantity(r))}
                                inputMode="decimal"
                                value={r.quantity ?? ''}
                                onChange={(e) =>
                                  change(i, {
                                    quantity: e.target.value || null,
                                    evidence: 'unknown',
                                  })
                                }
                              />
                            </label>
                            <label className="grid gap-1 text-sm font-semibold">
                              Unidad
                              <select
                                {...marked(!r.unit)}
                                value={r.unit ?? ''}
                                onChange={(e) =>
                                  change(i, {
                                    unit: PHOTO_UNITS.find((u) => u === e.target.value) ?? null,
                                    evidence: 'unknown',
                                  })
                                }
                              >
                                <option value="">Elegir</option>
                                {PHOTO_UNITS.map((u) => (
                                  <option key={u}>{u}</option>
                                ))}
                              </select>
                            </label>
                          </div>
                          <p className="text-xs text-bistro-text-secondary">
                            {r.evidence === 'count'
                              ? 'Conteo visible sugerido. Verifica las unidades.'
                              : r.evidence === 'label'
                                ? 'Cantidad sugerida por etiqueta. Verifica que sea un envase completo.'
                                : 'Confirma la cantidad real; no se calcula el peso por la imagen.'}
                          </p>
                          {same && (
                            <label className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
                              <input
                                type="checkbox"
                                className="mt-1 size-5 shrink-0"
                                checked={r.separateLot}
                                onChange={(e) => change(i, { separateLot: e.target.checked })}
                              />
                              <span>
                                Ya tienes este alimento. Confirmo que es un lote nuevo, no
                                registrado anteriormente.
                              </span>
                            </label>
                          )}
                          {repeat && (
                            <p className="text-sm text-amber-900">
                              Este alimento está repetido. Agrupa sus cantidades en una línea.
                            </p>
                          )}
                        </>
                      )}
                    </fieldset>
                  );
                })}
                <button
                  type="button"
                  className={secondary}
                  disabled={rows.length >= FOOD_PHOTO_MAX_LINES}
                  onClick={() => {
                    setRows((old) => [
                      ...(old ?? []),
                      {
                        name: '',
                        quantity: null,
                        unit: null,
                        evidence: 'unknown',
                        included: true,
                        separateLot: false,
                      },
                    ]);
                    setReviewed(false);
                  }}
                >
                  <Plus size={18} aria-hidden="true" /> Añadir alimento faltante
                </button>
                <label className="flex items-start gap-2 rounded-xl border border-bistro-border p-3 text-sm">
                  <input
                    type="checkbox"
                    checked={reviewed}
                    className="mt-1 size-5 shrink-0"
                    onChange={(e) => setReviewed(e.target.checked)}
                  />
                  <span>
                    He comprobado los nombres y cantidades. Son alimentos que tengo en casa y aún no
                    he registrado.
                  </span>
                </label>
              </fieldset>
              <button
                type="button"
                className={primary}
                disabled={!!busy || !reviewed || !validation.ok || needsLot}
                onClick={() => void save()}
              >
                {busy === 'save' ? 'Guardando…' : 'Confirmar e ingresar a despensa'}
              </button>
            </div>
          )}
        </>
      )}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-bistro-danger/30 bg-white p-3 text-sm text-bistro-danger"
        >
          <AlertCircle size={20} className="shrink-0" aria-hidden="true" />
          {error}
        </div>
      )}
    </section>
  );
}
