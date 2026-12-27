import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import FilledSpoonCalculator from './FilledSpoonCalculator';

describe('FilledSpoonCalculator', () => {
  it('offers all fill types and waits for an ingredient', () => {
    const html = renderToStaticMarkup(<FilledSpoonCalculator />);
    expect(html).toContain('Rasa');
    expect(html).toContain('Redondeada');
    expect(html).toContain('Colmada');
    expect(html).toContain('Gramos a cucharas');
    expect(html).toContain('Elegí un alimento para calcular.');
    expect(html).not.toContain('≈');
  });
});
