import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import QuickPriceEditor from './QuickPriceEditor';

describe('quick price editor', () => {
  it('shows explicit currency, reference basis and current price without writing', () => {
    const html = renderToStaticMarkup(<QuickPriceEditor
      items={[{ id: 'lot-123', ingredient_name: 'Arroz', unit: 'kg', quantity: '2', expiration_date: null, revision: '1:1' }]}
      currency="ARS" onSaved={() => {}} onReloaded={() => {}} onClose={() => {}}
    />);
    expect(html).toContain('Actualizar precios');
    expect(html).toContain('Arroz');
    expect(html).toContain('Sin precio confirmado');
    expect(html).toContain('Cantidad de referencia');
    expect(html).toContain('No registra compras ni cambia existencias');
    expect(html).toContain('disabled=""');
  });
});
