import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HistoryRecipeSources } from './HistoryRecipeSources';

const a = '00000000-0000-4000-8000-000000000001';
const b = '00000000-0000-4000-8000-000000000002';
const source = {
  sourceType: 'global_pdf',
  globalBookId: a,
  title: 'Cocina mediterránea',
  chunkId: 'fragmento-interno',
  pageNumber: 9,
};

describe('HistoryRecipeSources', () => {
  it('shows one card with distinct pages and honest selection / consulted counts', () => {
    const html = renderToStaticMarkup(
      <HistoryRecipeSources
        payload={{
          mode: 'rag',
          ragContextUsed: true,
          libraryScope: { kind: 'catalog', bookIds: [a, b] },
          sources: [
            source,
            { ...source, chunkId: 'otro', pageNumber: 3 },
            { ...source, chunkId: 'tercero', pageNumber: 9 },
          ],
        }}
      />
    );
    expect(html).toContain('2 libros seleccionados');
    expect(html).toContain('1 libro consultado');
    expect(html).toContain('Páginas 3, 9');
    expect(html.match(/Cocina mediterránea/g)).toHaveLength(1);
    expect(html).not.toContain(a);
    expect(html).not.toContain(b);
    expect(html).not.toContain('fragmento-interno');
    expect(html).toContain('propuesta original');
  });
  it('distinguishes absent page/title, private and legacy information', () => {
    const html = renderToStaticMarkup(
      <HistoryRecipeSources
        payload={{
          mode: 'rag',
          ragContextUsed: true,
          sources: [{ sourceType: 'tenant_pdf', tenantBookId: b, tenantId: 'private-tenant' }],
        }}
      />
    );
    expect(html).toContain('Mi recetario');
    expect(html).toContain('Libro sin título registrado');
    expect(html).toContain('Sin página registrada.');
    expect(html).not.toContain('private-tenant');
    expect(html).not.toContain('seleccionados');
  });
  it.each([
    [
      { mode: 'free', ragContextUsed: false, sources: [source] },
      'Propuesta generada sin consultar libros.',
    ],
    [
      { mode: 'rag', ragContextUsed: false, sources: [] },
      'No se encontró contexto documental relevante',
    ],
    [{ full_recipe: 'Invented book' }, 'No hay fuentes documentales verificables'],
  ])('explains no-source states without fake book cards', (payload, message) => {
    const html = renderToStaticMarkup(<HistoryRecipeSources payload={payload} />);
    expect(html).toContain(message);
    expect(html).not.toContain('Libros consultados');
    expect(html).not.toContain('Cocina mediterránea');
  });
});
