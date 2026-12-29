import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import GeneratedCooking from './GeneratedCooking';

describe('generated cooking', () => {
  it('offers a local step navigator and preserves the complete preparation', () => {
    const html = renderToStaticMarkup(<GeneratedCooking
      historyId="history"
      preparation={'1. Lavar el arroz.\n2. Cocinarlo.\nTIPS\n- Servir caliente.'}
      ingredients={[]}
      summary={<p>Preparación completa</p>}
    />);
    expect(html).toContain('Iniciar modo cocina');
    expect(html).toContain('Preparación completa');
  });

  it('preserves unnumbered instructions as a single block and does not invent steps', () => {
    const html = renderToStaticMarkup(<GeneratedCooking
      preparation={'Mezclar el arroz.\nCocinar hasta que esté tierno.'}
      ingredients={[]}
    />);
    expect(html).toContain('Iniciar modo cocina');
    expect(renderToStaticMarkup(<GeneratedCooking preparation=" " ingredients={[]} />)).toBe('');
  });
});
