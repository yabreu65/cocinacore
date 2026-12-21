import { BookOpen } from 'lucide-react';
import { getRecipeSourceTrace } from '@/lib/recipes/source-citations';
import type { LibraryScope } from '@/lib/recipes/library-scope';

function describeScope(scope: LibraryScope | undefined, count: number): string | null {
  if (!scope) return null;
  switch (scope.kind) {
    case 'catalog':
      return `Selección del catálogo: ${scope.bookIds.length} ${scope.bookIds.length === 1 ? 'libro seleccionado' : 'libros seleccionados'} · ${count} ${count === 1 ? 'libro consultado' : 'libros consultados'}.`;
    case 'all':
      return 'Búsqueda automática en las bibliotecas disponibles.';
    case 'global':
      return 'Búsqueda limitada al catálogo CocinaCore.';
    case 'private':
      return 'Búsqueda limitada a la biblioteca privada.';
    case 'book':
      return 'Búsqueda limitada a un libro específico.';
  }
}

export function HistoryRecipeSources({ payload }: { payload: unknown }) {
  const trace = getRecipeSourceTrace(payload);
  if (trace.kind !== 'consulted') {
    const message =
      trace.kind === 'free'
        ? 'Propuesta generada sin consultar libros.'
        : trace.kind === 'no-context'
          ? 'No se encontró contexto documental relevante para esta propuesta.'
          : 'No hay fuentes documentales verificables registradas para esta propuesta.';
    return (
      <p className="mt-4 rounded-xl border border-bistro-border bg-bistro-page p-3 text-sm text-bistro-text-secondary">
        {message}
      </p>
    );
  }
  const scope = describeScope(trace.scope, trace.books.length);
  return (
    <section
      className="mt-4 min-w-0 rounded-xl border border-bistro-border bg-bistro-page p-3"
      aria-label="Fuentes del recetario"
    >
      <h3 className="text-sm font-semibold">Fuentes consultadas para la propuesta original</h3>
      <p className="mt-1 text-xs leading-relaxed text-bistro-text-secondary">
        Libros cuyos fragmentos se incluyeron como contexto, no una transcripción ni una
        certificación de los cambios del usuario.
      </p>
      {scope && <p className="mt-2 text-sm font-medium break-words">{scope}</p>}
      <ul className="mt-3 grid gap-2" aria-label="Libros consultados">
        {trace.books.map((book) => (
          <li
            key={JSON.stringify([book.sourceType, book.sourceId])}
            className="flex min-w-0 items-start gap-2 rounded-lg border border-bistro-border bg-white px-3 py-2 text-sm"
          >
            <BookOpen
              className="mt-0.5 h-4 w-4 shrink-0 text-bistro-action-primary"
              aria-hidden="true"
            />
            <div className="min-w-0 break-words [overflow-wrap:anywhere]">
              <p className="font-semibold">{book.title ?? 'Libro sin título registrado'}</p>
              <p className="text-xs text-bistro-text-secondary">{book.label}</p>
              {book.pages.length > 0 && (
                <p className="mt-1 text-sm">
                  {book.pages.length === 1 ? 'Página ' : 'Páginas '}
                  {book.pages.join(', ')}
                </p>
              )}
              {book.hasUnnumberedPages && (
                <p className="mt-1 text-xs text-bistro-text-secondary">
                  {book.pages.length
                    ? 'También hay fragmentos sin página registrada.'
                    : 'Sin página registrada.'}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
