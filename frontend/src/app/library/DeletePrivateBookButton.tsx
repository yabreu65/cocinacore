'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { safeFetch } from '@/lib/api';

export function DeletePrivateBookButton({ id, title }: { id: string; title: string }) {
  const router = useRouter();
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState('');

  const remove = async () => {
    if (busyRef.current || deleted) return;
    if (!window.confirm('¿Eliminar "' + title + '" de tu biblioteca? Dejará de estar disponible para tus recetas.')) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await safeFetch<{ ok: boolean }>('/api/library/pdfs/' + encodeURIComponent(id), {
        method: 'DELETE',
        credentials: 'same-origin',
      });
      if (!result.ok || result.data.ok !== true) {
        setError('No se pudo eliminar el libro. Actualizá la biblioteca y volvé a intentarlo.');
        return;
      }
      setDeleted(true);
      router.refresh();
    } catch {
      setError('No se pudo comprobar la eliminación. Actualizá la biblioteca antes de reintentar.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="mt-3">
      {deleted ? (
        <p role="status" className="text-sm text-bistro-action-primary">Libro eliminado.</p>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => void remove()}
          aria-label={'Eliminar libro: ' + title}
          className="min-h-11 rounded-lg border border-bistro-danger/30 px-3 text-sm font-semibold text-bistro-danger disabled:opacity-50"
        >
          {busy ? 'Eliminando…' : 'Eliminar libro'}
        </button>
      )}
      {error && <p role="alert" className="mt-2 text-sm text-bistro-danger">{error}</p>}
    </div>
  );
}
