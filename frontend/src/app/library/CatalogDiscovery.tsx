'use client';

import Image from 'next/image';
import { BookOpen, Check, Globe } from 'lucide-react';
import type { RegionId, SpecialtyId } from '@/lib/library-taxonomy';
import type { CatalogBook } from './library-view';
import { bookCountLabel, catalogFacetCounts } from './catalog-discovery';
import credits from '../../../public/images/library/regions/credits.json';

const chipClass =
  'inline-flex min-h-11 items-center gap-1.5 rounded-xl border px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bistro-action-primary disabled:opacity-60';
const active = 'border-bistro-action-secondary bg-bistro-surface-warm text-bistro-action-secondary';
const idle =
  'border-bistro-border bg-white text-bistro-text-primary hover:border-bistro-action-secondary';

export function CatalogDiscovery({
  catalog,
  region,
  specialty,
  onRegionChange,
  onSpecialtyChange,
}: {
  catalog: readonly CatalogBook[];
  region: RegionId | '';
  specialty: SpecialtyId | '';
  onRegionChange: (next: RegionId | '') => void;
  onSpecialtyChange: (next: SpecialtyId | '') => void;
}) {
  const counts = catalogFacetCounts(catalog);
  const unclassified = counts.regions.find((item) => item.id === 'unclassified');
  return (
    <section
      aria-label="Explorar el catálogo"
      className="space-y-4 rounded-2xl border border-bistro-border bg-white p-4 sm:p-5"
    >
      <div>
        <h2 className="font-bistro-heading text-2xl font-semibold">Explorá cocinas del mundo</h2>
        <p className="mt-1 text-sm text-bistro-text-secondary">
          Elegí una región o especialidad. Un libro puede pertenecer a más de una región.
        </p>
        {counts.total === 0 && (
          <p className="mt-2 text-sm font-semibold text-bistro-text-secondary">
            Aún no hay libros en el catálogo.
          </p>
        )}
      </div>
      <div role="group" aria-label="Explorar por región" className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={region === ''}
            onClick={() => onRegionChange('')}
            className={chipClass + ' ' + (region === '' ? active : idle)}
          >
            <Globe size={16} aria-hidden="true" />
            Todos los libros · {counts.total}
          </button>
          {unclassified && (unclassified.count > 0 || region === 'unclassified') && (
            <button
              type="button"
              aria-pressed={region === 'unclassified'}
              onClick={() => onRegionChange('unclassified')}
              className={chipClass + ' ' + (region === 'unclassified' ? active : idle)}
            >
              <BookOpen size={16} aria-hidden="true" />
              Por clasificar · {unclassified.count}
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {counts.regions.map(({ id, label, count }) => {
            if (id === 'unclassified') return null;
            const selected = region === id;
            return (
              <button
                type="button"
                key={id}
                aria-pressed={selected}
                onClick={() => onRegionChange(id)}
                className={
                  'group flex min-w-0 flex-col overflow-hidden rounded-xl border text-left shadow-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bistro-action-primary ' +
                  (selected
                    ? 'border-bistro-action-secondary ring-2 ring-bistro-action-secondary bg-bistro-surface-warm'
                    : 'border-bistro-border bg-white hover:border-bistro-action-secondary')
                }
              >
                <span className="relative block w-full overflow-hidden bg-bistro-surface-warm">
                  <Image
                    src={'/images/library/regions/' + credits[id].file}
                    alt=""
                    width={640}
                    height={400}
                    unoptimized
                    className="h-24 w-full object-cover sm:h-28 lg:h-32"
                  />
                  {selected && (
                    <span className="absolute right-2 top-2 rounded-full bg-white p-1.5 text-bistro-action-secondary shadow-sm">
                      <Check size={16} aria-hidden="true" />
                    </span>
                  )}
                </span>
                <span className="flex flex-1 flex-col justify-between gap-1 p-3">
                  <strong className="break-words text-sm leading-snug sm:text-base">{label}</strong>
                  <span
                    className={
                      'text-xs font-medium ' +
                      (count ? 'text-bistro-action-primary' : 'text-bistro-text-secondary')
                    }
                  >
                    {bookCountLabel(count)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      <div>
        <h3 className="font-bistro-heading text-xl font-semibold">Por especialidad</h3>
        <p className="mt-1 text-sm text-bistro-text-secondary">
          Combiná una especialidad con cualquier región.
        </p>
        <div
          role="group"
          aria-label="Explorar por especialidad"
          className="mt-3 flex flex-wrap gap-2"
        >
          {counts.specialties.map(({ id, label, count }) => (
            <button
              type="button"
              key={id}
              aria-pressed={specialty === id}
              disabled={count === 0 && specialty !== id}
              onClick={() => onSpecialtyChange(specialty === id ? '' : id)}
              className={chipClass + ' ' + (specialty === id ? active : idle)}
            >
              {specialty === id && <Check size={15} aria-hidden="true" />}
              {label} · {count}
            </button>
          ))}
        </div>
      </div>
      <details className="border-t border-bistro-border pt-3 text-xs text-bistro-text-secondary">
        <summary className="flex min-h-11 cursor-pointer items-center font-semibold underline">
          Créditos de fotografías
        </summary>
        <p>
          Imágenes ilustrativas de Wikimedia Commons, redimensionadas y recortadas visualmente en
          las tarjetas.
        </p>
        <ul className="mt-2 list-disc space-y-2 pl-5">
          {Object.entries(credits).map(([id, credit]) => (
            <li key={id}>
              <a href={credit.sourceUrl} target="_blank" rel="noreferrer" className="underline">
                {credit.title} — {credit.author}
              </a>
              {' · '}
              <a href={credit.licenseUrl} target="_blank" rel="noreferrer" className="underline">
                {credit.license}
              </a>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
