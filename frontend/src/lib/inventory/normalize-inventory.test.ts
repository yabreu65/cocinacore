import { describe, expect, it, vi } from 'vitest';
import {
  normalizeInventoryName,
  ingredientIdentity,
  detectInventoryCategory,
  getStockBadge,
  isExpiringSoon,
} from './normalize-inventory';

// ---------------------------------------------------------------------------
// normalizeInventoryName
// ---------------------------------------------------------------------------

describe('normalizeInventoryName', () => {
  it('lowercases the input', () => {
    expect(normalizeInventoryName('Pollo')).toBe('pollo');
  });

  it('trims whitespace', () => {
    expect(normalizeInventoryName('  arroz  ')).toBe('arroz');
  });

  it('collapses multiple spaces', () => {
    expect(normalizeInventoryName('aceite   de   oliva')).toBe('aceite de oliva');
  });

  it('removes diacritics', () => {
    expect(normalizeInventoryName('jamón')).toBe('jamon');
    expect(normalizeInventoryName('azúcar')).toBe('azucar');
    expect(normalizeInventoryName('plátano')).toBe('platano');
  });

  it('returns empty string for empty input', () => {
    expect(normalizeInventoryName('')).toBe('');
  });

  it('returns empty string for whitespace-only input', () => {
    expect(normalizeInventoryName('   ')).toBe('');
  });
});

// ---------------------------------------------------------------------------
// detectInventoryCategory
// ---------------------------------------------------------------------------

describe('detectInventoryCategory', () => {
  it('detects Proteínas', () => {
    expect(detectInventoryCategory('pollo')).toBe('Aves');
    expect(detectInventoryCategory('carne')).toBe('Carnes');
    expect(detectInventoryCategory('res')).toBe('Carnes');
    expect(detectInventoryCategory('cerdo')).toBe('Carnes');
    expect(detectInventoryCategory('pescado')).toBe('Pescados y mariscos');
    expect(detectInventoryCategory('atún')).toBe('Pescados y mariscos');
    expect(detectInventoryCategory('huevo')).toBe('Huevos');
    expect(detectInventoryCategory('jamón')).toBe('Carnes');
  });

  it('detects Verduras', () => {
    expect(detectInventoryCategory('tomate')).toBe('Verduras y hortalizas');
    expect(detectInventoryCategory('cebolla')).toBe('Verduras y hortalizas');
    expect(detectInventoryCategory('pimentón')).toBe('Verduras y hortalizas');
    expect(detectInventoryCategory('zanahoria')).toBe('Verduras y hortalizas');
    expect(detectInventoryCategory('lechuga')).toBe('Verduras y hortalizas');
    expect(detectInventoryCategory('ajo')).toBe('Verduras y hortalizas');
    expect(detectInventoryCategory('brócoli')).toBe('Verduras y hortalizas');
    expect(detectInventoryCategory('pepino')).toBe('Verduras y hortalizas');
  });

  it('detects Frutas', () => {
    expect(detectInventoryCategory('manzana')).toBe('Frutas');
    expect(detectInventoryCategory('banana')).toBe('Frutas');
    expect(detectInventoryCategory('plátano')).toBe('Frutas');
    expect(detectInventoryCategory('fresa')).toBe('Frutas');
    expect(detectInventoryCategory('uva')).toBe('Frutas');
    expect(detectInventoryCategory('naranja')).toBe('Frutas');
    expect(detectInventoryCategory('limón')).toBe('Frutas');
  });

  it('detects Lácteos', () => {
    expect(detectInventoryCategory('leche')).toBe('Lácteos');
    expect(detectInventoryCategory('queso')).toBe('Lácteos');
    expect(detectInventoryCategory('mantequilla')).toBe('Aceites y grasas');
    expect(detectInventoryCategory('yogur')).toBe('Lácteos');
    expect(detectInventoryCategory('yogurt')).toBe('Lácteos');
    expect(detectInventoryCategory('crema')).toBe('Lácteos');
  });

  it('detects Granos', () => {
    expect(detectInventoryCategory('arroz')).toBe('Cereales y derivados');
    expect(detectInventoryCategory('avena')).toBe('Cereales y derivados');
    expect(detectInventoryCategory('quinoa')).toBe('Cereales y derivados');
    expect(detectInventoryCategory('maíz')).toBe('Cereales y derivados');
    expect(detectInventoryCategory('pasta')).toBe('Cereales y derivados');
    expect(detectInventoryCategory('harina')).toBe('Cereales y derivados');
    expect(detectInventoryCategory('lenteja')).toBe('Legumbres');
    expect(detectInventoryCategory('garbanzo')).toBe('Legumbres');
    expect(detectInventoryCategory('frijol')).toBe('Legumbres');
  });

  it('detects Especias', () => {
    expect(detectInventoryCategory('sal')).toBe('Hierbas y especias');
    expect(detectInventoryCategory('pimienta')).toBe('Hierbas y especias');
    expect(detectInventoryCategory('comino')).toBe('Hierbas y especias');
    expect(detectInventoryCategory('orégano')).toBe('Hierbas y especias');
    expect(detectInventoryCategory('cilantro')).toBe('Hierbas y especias');
    expect(detectInventoryCategory('perejil')).toBe('Hierbas y especias');
    expect(detectInventoryCategory('canela')).toBe('Hierbas y especias');
    expect(detectInventoryCategory('romero')).toBe('Hierbas y especias');
    expect(detectInventoryCategory('tomillo')).toBe('Hierbas y especias');
  });

  it('detects Despensa', () => {
    expect(detectInventoryCategory('aceite')).toBe('Aceites y grasas');
    expect(detectInventoryCategory('vinagre')).toBe('Conservas y salsas');
    expect(detectInventoryCategory('azúcar')).toBe('Azúcares y endulzantes');
    expect(detectInventoryCategory('salsa')).toBe('Conservas y salsas');
    expect(detectInventoryCategory('caldo')).toBe('Conservas y salsas');
    expect(detectInventoryCategory('conserva')).toBe('Conservas y salsas');
  });

  it('returns Otros for unknown ingredients', () => {
    expect(detectInventoryCategory('chocolate')).toBe('Otros');
    expect(detectInventoryCategory('miel')).toBe('Azúcares y endulzantes');
    expect(detectInventoryCategory('café')).toBe('Bebidas');
  });

  it('is case-insensitive', () => {
    expect(detectInventoryCategory('POLLO')).toBe('Aves');
    expect(detectInventoryCategory('Arroz')).toBe('Cereales y derivados');
  });

  it('handles input with diacritics', () => {
    expect(detectInventoryCategory('jamón')).toBe('Carnes');
    expect(detectInventoryCategory('plátano')).toBe('Frutas');
    expect(detectInventoryCategory('limón')).toBe('Frutas');
  });
});

// ---------------------------------------------------------------------------
// getStockBadge
// ---------------------------------------------------------------------------

describe('getStockBadge', () => {
  it('returns "suficiente" when quantity is above threshold', () => {
    expect(getStockBadge('10', 5)).toBe('suficiente');
    expect(getStockBadge('100', 5)).toBe('suficiente');
  });

  it('returns "bajo stock" when quantity is at or below threshold', () => {
    expect(getStockBadge('5', 5)).toBe('bajo stock');
    expect(getStockBadge('3', 5)).toBe('bajo stock');
    expect(getStockBadge('1', 5)).toBe('bajo stock');
  });

  it('returns "suficiente" when quantity is above threshold for small values', () => {
    expect(getStockBadge('6', 5)).toBe('suficiente');
  });

  it('returns "sin cantidad" when quantity is null', () => {
    expect(getStockBadge(null, 5)).toBe('sin cantidad');
  });

  it('returns "sin cantidad" when quantity is empty string', () => {
    expect(getStockBadge('', 5)).toBe('sin cantidad');
  });

  it('returns "suficiente" when threshold is null', () => {
    expect(getStockBadge('3', null)).toBe('suficiente');
  });

  it('returns "sin cantidad" when quantity is not a number', () => {
    expect(getStockBadge('abc', 5)).toBe('sin cantidad');
  });

  it('handles decimal quantities', () => {
    expect(getStockBadge('1.5', 5)).toBe('bajo stock');
    expect(getStockBadge('5.1', 5)).toBe('suficiente');
  });

  it('handles comma as decimal separator', () => {
    expect(getStockBadge('1,5', 5)).toBe('bajo stock');
  });

  it('handles quantities with units (extracts leading number)', () => {
    expect(getStockBadge('3 kg', 5)).toBe('bajo stock');
    expect(getStockBadge('10 unidades', 5)).toBe('suficiente');
  });

  it('handles zero quantity', () => {
    expect(getStockBadge('0', 5)).toBe('bajo stock');
  });
});

// ---------------------------------------------------------------------------
// isExpiringSoon
// ---------------------------------------------------------------------------

describe('isExpiringSoon', () => {
  it('keeps date-only and stored UTC-midnight expiry on the intended calendar day', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2026, 10, 12, 12));
      expect(isExpiringSoon('2026-11-12')).toBe(true);
      expect(isExpiringSoon('2026-11-12T00:00:00.000Z')).toBe(true);
      expect(isExpiringSoon('2026-11-11')).toBe(false);
      expect(isExpiringSoon('2026-11-17')).toBe(true);
      expect(isExpiringSoon('2026-11-18')).toBe(false);
      expect(isExpiringSoon('2026-02-30')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
  it('returns false for null date', () => {
    expect(isExpiringSoon(null)).toBe(false);
  });

  it('returns false for empty string', () => {
    expect(isExpiringSoon('')).toBe(false);
  });

  it('returns false for invalid date string', () => {
    expect(isExpiringSoon('not-a-date')).toBe(false);
    expect(isExpiringSoon('2024-13-45')).toBe(false);
  });

  it('returns true for a date within the default 5-day window', () => {
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(today.getDate() + 1);

    expect(isExpiringSoon(tomorrow.toISOString())).toBe(true);
  });

  it('returns true for today', () => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    expect(isExpiringSoon(today.toISOString())).toBe(true);
  });

  it('returns true for a date exactly at the boundary', () => {
    const today = new Date();
    const boundary = new Date(today);
    boundary.setDate(today.getDate() + 5);

    expect(isExpiringSoon(boundary.toISOString())).toBe(true);
  });

  it('returns false for a date beyond the default window', () => {
    const today = new Date();
    const future = new Date(today);
    future.setDate(today.getDate() + 6);

    expect(isExpiringSoon(future.toISOString())).toBe(false);
  });

  it('returns false for a past date', () => {
    const today = new Date();
    const past = new Date(today);
    past.setDate(today.getDate() - 1);

    expect(isExpiringSoon(past.toISOString())).toBe(false);
  });

  it('respects a custom day window', () => {
    const today = new Date();
    const future = new Date(today);
    future.setDate(today.getDate() + 10);

    expect(isExpiringSoon(future.toISOString(), 14)).toBe(true);
    expect(isExpiringSoon(future.toISOString(), 5)).toBe(false);
  });

  it('handles date strings without time component', () => {
    const today = new Date();
    const nextWeek = new Date(today);
    nextWeek.setDate(today.getDate() + 7);

    // Format as YYYY-MM-DD
    const dateString = nextWeek.toISOString().split('T')[0];

    expect(isExpiringSoon(dateString, 14)).toBe(true);
  });
});

describe('ingredient identity', () => {
  it('matches only explicit grammatical variants while preserving persisted normalization', () => {
    expect(ingredientIdentity(' HUEVOS ')).toBe(ingredientIdentity('Huevo'));
    expect(ingredientIdentity('Tomates')).toBe(ingredientIdentity('Tomate'));
    expect(ingredientIdentity('Limones')).toBe(ingredientIdentity('Limón'));
    expect(normalizeInventoryName('Huevos')).toBe('huevos');
    for (const distinct of [
      'Huevo de codorniz',
      'Huevo en polvo',
      'Clara de huevo',
      'Huevo cocido',
    ]) {
      expect(ingredientIdentity(distinct)).not.toBe(ingredientIdentity('Huevo'));
    }
    expect(ingredientIdentity('Papas fritas')).not.toBe(ingredientIdentity('Papa'));
  });
});
