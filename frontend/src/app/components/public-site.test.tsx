import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LandingPage from './LandingPage';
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
    expect(plans).toContain('pagos aún no están disponibles');
    expect(guideMetadata.title).toContain('CocinaCore');
    expect(plansMetadata.title).toContain('CocinaCore');
  });

  it('includes both public pages in the sitemap', () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.some((url) => url.endsWith('/guia'))).toBe(true);
    expect(urls.some((url) => url.endsWith('/planes'))).toBe(true);
  });
});
