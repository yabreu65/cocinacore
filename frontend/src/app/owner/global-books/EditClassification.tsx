'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { REGIONS, SPECIALTIES, type BookClassification } from '@/lib/library-taxonomy';

export function EditClassification({
  id,
  initial,
  revision,
}: {
  id: string;
  initial: BookClassification;
  revision: number;
}) {
  const router = useRouter();
  const [regions, setRegions] = useState(initial.regions);
  const [country, setCountry] = useState(initial.country ?? '');
  const [specialties, setSpecialties] = useState(initial.specialties);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [currentRevision, setCurrentRevision] = useState(revision);
  const [conflict, setConflict] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch('/api/owner/global-books/classification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bookId: id,
          expectedRevision: currentRevision,
          regions,
          country: country.trim() || null,
          specialties,
        }),
      });
      const data: unknown = await response.json();
      const payload = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
      if (!response.ok) {
        if (response.status === 409) setConflict(true);
        setMessage(typeof payload.error === 'string' ? payload.error : 'No se pudo guardar.');
        return;
      }
      if (
        typeof payload.revision !== 'number' ||
        !Number.isInteger(payload.revision) ||
        payload.revision !== currentRevision + 1
      ) {
        setConflict(true);
        setMessage('No se pudo confirmar la revisión guardada. Actualizá la página.');
        return;
      }
      setCurrentRevision(payload.revision);
      setMessage('Clasificación guardada.');
      router.refresh();
    } catch {
      setMessage('No se pudo guardar. Revisá la conexión.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="rounded-xl border border-bistro-border p-3 md:col-span-3">
      <summary className="cursor-pointer text-sm font-semibold text-bistro-action-primary">
        Editar clasificación
      </summary>
      <form onSubmit={save} className="mt-4 space-y-4">
        <fieldset disabled={saving || conflict} className="space-y-4">
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Regiones culinarias</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {REGIONS.map((option) => (
                <label key={option.id} className="flex min-h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={regions.includes(option.id)}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setRegions((prev) =>
                        checked
                          ? option.id === 'unclassified'
                            ? ['unclassified']
                            : [...prev.filter((r) => r !== 'unclassified'), option.id]
                          : prev.filter((r) => r !== option.id)
                      );
                    }}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="grid gap-1 text-sm font-semibold">
            País (opcional)
            <input
              value={country}
              maxLength={120}
              onChange={(event) => setCountry(event.target.value)}
              className="min-h-11 rounded-xl border border-bistro-border px-3 font-normal"
              placeholder="Ej. Venezuela"
            />
          </label>
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">Especialidades</legend>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {SPECIALTIES.map((option) => (
                <label key={option.id} className="flex min-h-9 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={specialties.includes(option.id)}
                    onChange={(event) => {
                      const checked = event.target.checked;
                      setSpecialties((prev) =>
                        checked ? [...prev, option.id] : prev.filter((s) => s !== option.id)
                      );
                    }}
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <button
            type="submit"
            disabled={saving || conflict || regions.length === 0}
            className="min-h-11 rounded-xl bg-bistro-action-primary px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
          >
            {saving ? 'Guardando…' : 'Guardar clasificación'}
          </button>
        </fieldset>
        {message && (
          <p role="status" className="text-sm text-bistro-text-secondary">
            {message}
          </p>
        )}
        {conflict && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="text-sm font-semibold text-bistro-action-primary"
          >
            Actualizar página
          </button>
        )}
      </form>
    </details>
  );
}
