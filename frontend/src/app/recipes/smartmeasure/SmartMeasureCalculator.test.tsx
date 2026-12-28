import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import SmartMeasurePage from './page';

describe('SmartMeasure page', () => {
  it('starts with accessible controls and no fabricated estimate', () => {
    const html = renderToStaticMarkup(<SmartMeasurePage />);
    expect(html).toContain('Medidas inteligentes');
    expect(html).toContain('tazas, cucharadas y otras medidas de cocina a gramos');
    expect(html).toContain('El peso es una estimación según el alimento.');
    expect(html).toContain('Buscar alimento');
    expect(html).toContain('Porción de referencia');
    expect(html).toContain('Unidad de cocina');
    expect(html).toContain('Perfil de medidas');
    expect(html).toContain('Medida a gramos');
    expect(html).toContain('Gramos a medida');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('Elegí un alimento y su referencia para calcular.');
    expect(html).not.toContain('≈');
  });
});
