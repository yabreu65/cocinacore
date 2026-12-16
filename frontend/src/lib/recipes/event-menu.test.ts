import { describe, it, expect } from 'vitest';
import { eventMenuRequestSchema, parseEventMenu, eventMenuText } from './event-menu';

const input = { occasion: 'meal' as const, guests: 8, restrictions: [] };
const ingredient = (
  name: string,
  quantity: string | null,
  unit: string | null,
  quantityNote: string | null = null
) => ({ name, quantity, unit, quantityNote });
const recipe = (title: string, ingredients: ReturnType<typeof ingredient>[], steps: string[]) => ({
  outcome: 'recipe',
  title,
  servings: 8,
  ingredients,
  steps,
});
const fixture = () => ({
  outcome: 'menu',
  dishes: [
    recipe(
      'Tostadas de tomate',
      [ingredient('tomate', '500', 'g'), ingredient('pan', '8', 'unidad')],
      ['Tuesta el pan y corta el tomate.']
    ),
    recipe(
      'Pollo al horno',
      [ingredient('pollo', '1', 'kg'), ingredient('tomate', '1', 'kg')],
      ['Hornea el pollo con el tomate.']
    ),
    recipe(
      'Compota de manzana',
      [ingredient('manzana', '1', 'kg')],
      ['Cocina la manzana hasta ablandarla.']
    ),
  ],
});
const lot = (
  ingredient_name: string,
  quantity: string,
  unit: string,
  expiration_date: string | null = null
) => ({ ingredient_name, quantity, unit, expiration_date });
const parse = (
  value = fixture(),
  restrictions: string[] = [],
  lots: ReturnType<typeof lot>[] = []
) => parseEventMenu(JSON.stringify(value), input, restrictions, lots);

describe('event menu', () => {
  it('validates scope and boundaries', () => {
    expect(eventMenuRequestSchema.safeParse(input).success).toBe(true);
    for (const guests of [1, 51, 2.5, '8'])
      expect(eventMenuRequestSchema.safeParse({ ...input, guests }).success).toBe(false);
    expect(eventMenuRequestSchema.safeParse({ ...input, tenantId: 'another' }).success).toBe(false);
    expect(
      eventMenuRequestSchema.safeParse({ ...input, restrictions: Array(11).fill('maní') }).success
    ).toBe(false);
  });
  it('aggregates across dishes before subtracting usable stock once', () => {
    const menu = parse(
      fixture(),
      [],
      [lot('tomate', '1', 'kg'), lot('tomate', '8', 'kg', '2000-01-01'), lot('pan', '10', 'unidad')]
    );
    expect(menu?.dishes.map((d) => d.course)).toEqual(['Entrada', 'Plato principal', 'Postre']);
    expect(menu?.shopping).toEqual(
      expect.arrayContaining([
        { name: 'tomate', required: '1.5 kg', status: 'short', missing: '500 g' },
        { name: 'pan', required: '8 unidad', status: 'covered' },
        expect.objectContaining({ name: 'pollo', status: 'review' }),
      ])
    );
    expect(eventMenuText(menu!)).toContain('tomate · 500 g');
    expect(eventMenuText(menu!)).not.toContain('pan · 8 unidad\n\nCompras');
  });
  it('does not pretend incompatible or unknown quantities are covered', () => {
    const value = fixture();
    value.dishes[0].ingredients[0] = ingredient('tomate', '2', 'unidad');
    value.dishes[2].ingredients.push(ingredient('canela', null, null, 'al gusto'));
    const menu = parse(value, [], [lot('tomate', '10', 'kg')]);
    expect(menu?.shopping).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'tomate', status: 'review' }),
        expect.objectContaining({ name: 'canela', status: 'review', required: 'al gusto' }),
      ])
    );
  });
  it('rejects unsafe matches, wrong portions, duplicate or incomplete menu and malformed JSON', () => {
    expect(parse(fixture(), ['sin tomate'])).toBeNull();
    expect(parse(fixture(), ['pollo'])).toBeNull();
    const wrong = fixture();
    wrong.dishes[0].servings = 2;
    expect(parse(wrong)).toBeNull();
    const duplicate = fixture();
    duplicate.dishes[1].title = duplicate.dishes[0].title;
    expect(parse(duplicate)).toBeNull();
    const incomplete = fixture();
    incomplete.dishes.pop();
    expect(parse(incomplete)).toBeNull();
    const adulterated = fixture();
    adulterated.dishes[1].steps.push('Añade huevo.');
    expect(parse(adulterated)).toBeNull();
    expect(parseEventMenu('not JSON', input, [], [])).toBeNull();
  });
});
