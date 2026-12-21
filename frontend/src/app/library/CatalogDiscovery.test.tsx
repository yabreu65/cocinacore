import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { classifyBook } from '@/lib/library-taxonomy';
import { CatalogDiscovery } from './CatalogDiscovery';
import { catalogFacetCounts } from './catalog-discovery';
import type { CatalogBook } from './library-view';
import credits from '../../../public/images/library/regions/credits.json';

const catalog: CatalogBook[] = [
  {
    id: 'one',
    title: 'Example',
    author: null,
    description: null,
    classification: classifyBook({ region: 'Europa', country: 'Italia', style: 'Salsas' }),
  },
  { id: 'two', title: 'Other', author: null, description: null, classification: classifyBook({}) },
];
const onRegionChange = vi.fn();
const onSpecialtyChange = vi.fn();

describe('visual customer catalog', () => {
  it('renders nine local illustrative photos, validated credits and honest availability', () => {
    const html = renderToStaticMarkup(
      <CatalogDiscovery
        counts={catalogFacetCounts(catalog, {
          query: '',
          region: 'europe',
          country: '',
          specialty: 'sauces',
        })}
        region="europe"
        specialty="sauces"
        onRegionChange={onRegionChange}
        onSpecialtyChange={onSpecialtyChange}
      />
    );
    expect(html.match(/<img /g)).toHaveLength(9);
    for (const credit of Object.values(credits)) {
      expect(html).toContain('src="/images/library/regions/' + credit.file + '"');
      expect(html).toContain(credit.author);
      expect(html).toContain(credit.license);
    }
    expect(html).toContain('Todas las regiones · 1');
    expect(html).toContain('Por clasificar · 0');
    expect(html).toContain('Sin coincidencias');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
    expect(html).toContain('Salsas y fondos · 1');
    expect(html.match(/ disabled=""/g)).toHaveLength(8);
    expect(html).toContain('Créditos de fotografías');
  });
  it('renders the empty catalog explicitly and leaves all specialties unavailable', () => {
    const html = renderToStaticMarkup(
      <CatalogDiscovery
        counts={catalogFacetCounts([])}
        region=""
        specialty=""
        onRegionChange={onRegionChange}
        onSpecialtyChange={onSpecialtyChange}
      />
    );
    expect(html).toContain('Aún no hay libros en el catálogo.');
    expect(html).toContain('Todas las regiones · 0');
    expect(html).not.toContain('Por clasificar ·');
    expect(html.match(/ disabled=""/g)).toHaveLength(9);
  });
  it('keeps selected choices removable when a search yields no matches', () => {
    const html = renderToStaticMarkup(
      <CatalogDiscovery
        counts={catalogFacetCounts(catalog, {
          query: 'inexistente',
          region: 'europe',
          country: 'italia',
          specialty: 'sauces',
        })}
        region="europe"
        specialty="sauces"
        onRegionChange={onRegionChange}
        onSpecialtyChange={onSpecialtyChange}
      />
    );
    expect(html).toContain('Todas las regiones · 0');
    expect(html).toContain('Salsas y fondos · 0');
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
    expect(html.match(/ disabled=""/g)).toHaveLength(8);
    expect(html).not.toContain('Aún no hay libros en el catálogo.');
  });
});
