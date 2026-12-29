import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LandingPage from './LandingPage';
import { ExampleAmounts } from './RecipeExample';
import GuidePage, { metadata as guideMetadata } from '../guia/page';
import PlansPage, { metadata as plansMetadata } from '../planes/page';
import sitemap from '../sitemap';

describe('public commercial pages', () => {
  it('links the landing to registration, guidance, plan and legal documents', () => {
    const html = renderToStaticMarkup(<LandingPage />);
    for (const path of [
      '/signup',
      '/login',
      '/guia',
      '/planes',
      '/privacy',
      '/terms',
      '/cookies',
    ]) {
      expect(html).toContain('href="' + path + '"');
    }
    expect(html).toContain('Datos ilustrativos');
    expect(html).toContain('Medidas inteligentes');
    expect(html).toContain('Modo cocina');
  });

  it('provides public instructions and explains the limits of the current plan', () => {
    const guide = renderToStaticMarkup(<GuidePage />);
    const plans = renderToStaticMarkup(<PlansPage />);
    expect(guide).toContain('Preguntas frecuentes');
    expect(guide).toContain('Terminar el recorrido no descuenta inventario');
    expect(plans).toContain('14 días de prueba');
    expect(plans).toContain('pago por transferencia');
    expect(plans).toContain('administrador revisa el comprobante');
    expect(guideMetadata.title).toContain('CocinaCore');
    expect(plansMetadata.title).toContain('CocinaCore');
  });

  it.each([
    [
      2,
      '120 g',
      '1 unidad',
      '15 ml',
      '1 cucharada o 3 cucharaditas',
      'Te alcanza el arroz que tenés.',
    ],
    [
      4,
      '240 g',
      '2 unidades',
      '30 ml',
      '2 cucharadas o 6 cucharaditas',
      'Te faltan 60 g de arroz.',
    ],
    [
      6,
      '360 g',
      '3 unidades',
      '45 ml',
      '3 cucharadas o 9 cucharaditas',
      'Te faltan 180 g de arroz.',
    ],
  ] as const)(
    'shows the recipe and the rice shortfall for %i servings',
    (servings, ...expected) => {
      const html = renderToStaticMarkup(<ExampleAmounts servings={servings} />);
      for (const label of expected) expect(html).toContain(label);
    }
  );

  it('identifies the sample and connects existing users to their private pages', () => {
    const html = renderToStaticMarkup(<LandingPage />);
    expect(html).toContain('aria-pressed="true" aria-label="4 porciones"');
    const guide = renderToStaticMarkup(<GuidePage />);
    const plan = renderToStaticMarkup(<PlansPage />);
    expect(guide).toContain('24 horas');
    expect(guide).toContain('href="/app/guia"');
    expect(plan).toContain('Hasta 5 libros privados en PDF');
    expect(plan).toContain('href="/billing"');
  });

  it('includes both public pages in the sitemap', () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.some((url) => url.endsWith('/guia'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/planes'))).toBe(true);
  });
});
