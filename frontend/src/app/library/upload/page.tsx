'use client';

import Link from 'next/link';
import { FileText, CheckCircle2, ArrowLeft } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { uploadPrivatePdf } from './private-pdf-upload';
import { PRIVATE_PDF_MAX_MIB, PRIVATE_PDF_MAX_BYTES, PRIVATE_PDF_MAX_PAGES, PRIVATE_PDF_MAX_CHUNKS, PRIVATE_PDF_REQUEST_MAX_MIB } from '@/lib/private-pdf/validation';

type Progress = {
  stage: 'extract' | 'embed' | 'wait' | 'upload';
  completed: number;
  total: number;
  seconds?: number;
};

export default function LibraryUploadPage() {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    setError('');
    setSuccess(false);
    if (!file) {
      setError('Seleccioná un archivo PDF.');
      return;
    }
    setWorking(true);
    try {
      await uploadPrivatePdf(file, title, author, setProgress);
      setSuccess(true);
    } catch (caught) {
      setError(
        caught instanceof Error && (caught.name === 'TimeoutError' || caught.name === 'AbortError')
          ? 'La preparación del libro tardó demasiado. Revisá tu biblioteca antes de volver a intentarlo.'
          : caught instanceof Error
            ? caught.message
            : 'No se pudo procesar el PDF.'
      );
    } finally {
      setWorking(false);
      setProgress(null);
    }
  }

  return (
    <main className="texture-paper min-h-screen bg-bistro-page px-4 py-6 text-bistro-text-primary md:px-6">
      <section className="mx-auto max-w-3xl space-y-5">
        <header className="rounded-3xl bg-bistro-inverse p-6 text-white sm:p-8">
          <h1 className="font-bistro-heading text-3xl font-semibold">Subir libro PDF</h1>
          <p className="mt-2 text-sm text-bistro-cream">
            Agregá un libro como fuente privada de tu hogar, separado del catálogo global.
          </p>
        </header>
        {success ? (
          <div
            role="status"
            className="rounded-2xl border border-bistro-action-secondary/30 bg-white p-5"
          >
            <CheckCircle2 size={36} aria-hidden="true" className="mb-3 text-bistro-success" />
            <p className="font-semibold">Libro PDF cargado e indexado correctamente.</p>
            <Link
              href="/library"
              className="mt-3 flex min-h-11 items-center font-semibold text-bistro-action-secondary underline"
            >
              Volver a la biblioteca
            </Link>
            <Link
              href="/recipes/search?source=books"
              className="mt-3 flex min-h-11 items-center font-semibold text-bistro-action-secondary underline"
            >
              Buscar recetas en el asistente
            </Link>
          </div>
        ) : (
          <form
            onSubmit={submit}
            className="space-y-5 rounded-2xl border border-bistro-border bg-white p-5 shadow-sm sm:p-7"
          >
            <p className="text-sm text-bistro-text-secondary">
              Podés guardar libros PDF privados según tu plan: Home: hasta 5 PDF · Professional:
              hasta 15 PDF. El límite se comprueba al guardar.
            </p>
            <label className="grid gap-2 rounded-xl border-2 border-dashed border-bistro-border bg-bistro-page p-4 text-sm font-semibold">
              <FileText size={30} aria-hidden="true" /> Archivo PDF
              <input
                required
                type="file"
                accept="application/pdf"
                onChange={(event) => {
                  const selected = event.target.files?.[0] ?? null;
                  setError('');
                  if (selected && selected.size > PRIVATE_PDF_MAX_BYTES) {
                    setFile(null);
                    event.target.value = '';
                    setError(`El PDF supera el máximo de ${PRIVATE_PDF_MAX_MIB} MiB.`);
                    return;
                  }
                  setFile(selected);
                  if (selected)
                    setTitle((current) =>
                      current.trim()
                        ? current
                        : selected.name
                            .replace(/\.pdf$/i, '')
                            .replace(/[_-]+/g, ' ')
                            .trim()
                            .slice(0, 160)
                    );
                }}
                disabled={working}
                aria-describedby="pdf-requirements"
                className="block min-h-11 w-full min-w-0 text-base file:mr-2 file:rounded-lg file:border-0 file:bg-bistro-surface-warm file:px-3 file:py-3 file:font-semibold"
              />
              {file && (
                <span className="break-all text-sm font-normal text-bistro-text-secondary">
                  {file.name} ·{' '}
                  {(file.size / 1024).toLocaleString('es-AR', { maximumFractionDigits: 1 })} KiB
                </span>
              )}
            </label>
            <p id="pdf-requirements" className="text-sm text-bistro-text-secondary">
              Máximo {PRIVATE_PDF_MAX_MIB} MiB, {PRIVATE_PDF_MAX_PAGES} páginas y {PRIVATE_PDF_MAX_CHUNKS} fragmentos. El PDF y su índice juntos no pueden superar {PRIVATE_PDF_REQUEST_MAX_MIB} MiB. El PDF debe contener texto extraíble; no se aplica OCR.
            </p>
            <label className="block space-y-1.5 text-sm font-semibold">
              Título (obligatorio)
              <input
                required
                maxLength={160}
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={working}
                className="min-h-11 w-full rounded-xl border border-bistro-border px-3 text-base"
              />
            </label>
            <label className="block space-y-1.5 text-sm font-semibold">
              Autor (opcional)
              <input
                maxLength={160}
                value={author}
                onChange={(event) => setAuthor(event.target.value)}
                disabled={working}
                className="min-h-11 w-full rounded-xl border border-bistro-border px-3 text-base"
              />
            </label>
            {progress ? (
              <div
                role="status"
                aria-live="polite"
                className="rounded-xl bg-bistro-page p-4 text-sm"
              >
                <p>
                  {progress.stage === 'extract'
                    ? `Extrayendo texto: ${progress.completed} de ${progress.total || '…'} páginas`
                    : progress.stage === 'embed'
                      ? `Preparando tu libro: ${progress.completed} de ${progress.total} fragmentos`
                      : progress.stage === 'wait'
                        ? `Pausa temporal: ${progress.seconds} segundos. ${progress.completed} de ${progress.total} fragmentos.`
                        : 'Guardando el PDF y su índice en el servidor…'}
                </p>
                {progress.total > 0 ? (
                  <progress
                    aria-label="Progreso de procesamiento"
                    value={progress.completed}
                    max={progress.total}
                    className="mt-2 w-full"
                  />
                ) : null}
                <p className="mt-2">Mantené esta página abierta hasta que termine el proceso.</p>
              </div>
            ) : null}
            {error ? (
              <p
                role="alert"
                className="rounded-xl bg-bistro-danger/10 p-3 text-sm text-bistro-danger"
              >
                {error}
              </p>
            ) : null}
            <button
              type="submit"
              disabled={working}
              className="min-h-12 w-full rounded-xl bg-bistro-action-primary px-5 font-semibold text-white disabled:opacity-60"
            >
              {working ? 'Procesando…' : 'Subir e indexar PDF'}
            </button>
          </form>
        )}
        {!success ? (
          <Link
            href="/library"
            className="inline-flex min-h-11 items-center gap-2 font-semibold text-bistro-action-secondary underline"
          >
            <ArrowLeft size={18} aria-hidden="true" />
            Volver a la biblioteca
          </Link>
        ) : null}
      </section>
    </main>
  );
}
