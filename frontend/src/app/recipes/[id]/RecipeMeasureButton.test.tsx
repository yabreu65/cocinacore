import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import RecipeMeasureButton from './RecipeMeasureButton';

describe('RecipeMeasureButton', () => {
  it('offers a read-only estimate for a scaled volume and defers the panel', () => {
    const original = { name: 'Harina', quantity: '1', unit: 'taza' };
    const html = renderToStaticMarkup(<RecipeMeasureButton original={original} scaled={{ ...original, quantity: '1.5' }} />);
    expect(html).toContain('Estimar gramos de Harina');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('Porción USDA');
  });

  it('offers kitchen measures for mass and skips ambiguous units', () => {
    const original = { name: 'Harina', quantity: '1', unit: 'kg' };
    expect(renderToStaticMarkup(<RecipeMeasureButton original={original} scaled={original} />))
      .toContain('Cómo medir sin balanza de Harina');
    const ambiguous = { ...original, unit: 'pizca' };
    expect(renderToStaticMarkup(<RecipeMeasureButton original={ambiguous} scaled={ambiguous} />)).toBe('');
  });
});
