import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import GettingStartedPage from './page';

describe('getting started guide', () => {
  it('explains the dependencies for costs, budgeting and planning in a useful order', () => {
    const html = renderToStaticMarkup(<GettingStartedPage />);
    expect(html).toContain('Empezá con CocinaCore');
    expect(html.indexOf('Registrá precios para conocer costos')).toBeLessThan(html.indexOf('Prepará tu menú y revisá los faltantes'));
    expect(html).toContain('Sin esos datos, el costo puede estar incompleto');
    expect(html).toContain('href="/recipes/inventory"');
    expect(html).toContain('href="/profile"');
    expect(html).toContain('href="/shopping-list"');
    expect(html).toContain('href="/meal-planner"');
    expect(html).toContain('Es opcional');
    expect(html).toContain('href="/library"');
  });
});
