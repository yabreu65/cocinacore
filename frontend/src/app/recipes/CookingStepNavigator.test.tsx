import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import CookingStepNavigator from './CookingStepNavigator';
import CookingTools from './CookingTools';
import GuidedCooking from './GuidedCooking';
import type { CookingIntentPreview } from '@/lib/cooking-intent-preview';

const { hooks } = vi.hoisted(() => ({ hooks: { active: false, cursor: 0, values: [] as unknown[] } }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useState<T>(initial: T | (() => T)): [T, (value: T | ((old: T) => T)) => void] {
      if (!hooks.active) return actual.useState(initial);
      const index = hooks.cursor++;
      if (!(index in hooks.values)) hooks.values[index] = typeof initial === 'function' ? (initial as () => T)() : initial;
      return [hooks.values[index] as T, value => {
        hooks.values[index] = typeof value === 'function' ? (value as (old: T) => T)(hooks.values[index] as T) : value;
      }];
    },
    useRef<T>(initial: T) {
      if (!hooks.active) return actual.useRef(initial);
      const index = hooks.cursor++;
      if (!(index in hooks.values)) hooks.values[index] = { current: initial };
      return hooks.values[index] as { current: T };
    },
    useEffect: (...args: Parameters<typeof actual.useEffect>) => { if (!hooks.active) actual.useEffect(...args); },
  };
});

const steps = [
  { index: 1, title: 'Paso 1', instruction: 'Lavar el arroz.' },
  { index: 2, title: 'Paso 2', instruction: 'Cocinar el arroz.' },
];
const ingredients = [{ name: 'Arroz', quantityLabel: '200 g' }];

function find(node: ReactNode, predicate: (element: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>> | undefined {
  if (!isValidElement<Record<string, unknown>>(node)) return undefined;
  if (predicate(node)) return node;
  const children = node.props.children as ReactNode;
  for (const child of Array.isArray(children) ? children as ReactNode[] : [children]) {
    const match = find(child, predicate);
    if (match) return match;
  }
}
function renderNavigator(): ReactNode {
  hooks.cursor = 0;
  return CookingStepNavigator({ steps, ingredients });
}
function click(node: ReactNode, label: string) {
  const button = find(node, element => element.type === 'button' && element.props.children === label);
  expect(button).toBeDefined();
  (button?.props.onClick as () => void)();
}
afterEach(() => { hooks.active = false; hooks.values = []; vi.unstubAllGlobals(); });

describe('cooking step navigator', () => {
  it('offers an explicit start and preserves the summary without side effects', () => {
    const html = renderToStaticMarkup(<CookingStepNavigator steps={steps} ingredients={ingredients} summary={<p>Preparación completa</p>} />);
    expect(html).toContain('Iniciar modo cocina');
    expect(html).toContain('Preparación completa');
    expect(html).not.toContain('Cocinar el arroz.');
    expect(renderToStaticMarkup(<CookingStepNavigator steps={[]} summary={<p>Sin pasos</p>} />)).toContain('Sin pasos');
  });

  it('moves forward, back, finishes and exits without replacing the timer', () => {
    hooks.active = true;
    vi.stubGlobal('window', { confirm: () => true });
    click(renderNavigator(), 'Iniciar modo cocina');
    let tree = renderNavigator();
    expect(find(tree, node => node.type === CookingTools)).toBeDefined();
    expect(find(tree, node => node.type === 'p' && node.props.children !== undefined && Array.isArray(node.props.children) && node.props.children[0] === 'Paso ')).toBeDefined();
    click(tree, 'Siguiente paso');
    tree = renderNavigator();
    expect(find(tree, node => node.type === CookingTools)).toBeDefined();
    expect(find(tree, node => node.type === 'p' && node.props.children === 'Cocinar el arroz.')).toBeDefined();
    click(tree, 'Paso anterior');
    click(renderNavigator(), 'Siguiente paso');
    click(renderNavigator(), 'Terminar recorrido');
    click(renderNavigator(), 'Volver al último paso');
    click(renderNavigator(), 'Salir del modo cocina');
    expect(find(renderNavigator(), node => node.type === 'button' && node.props.children === 'Iniciar modo cocina')).toBeDefined();
  });

  it('keeps the existing restriction gate for saved recipes', () => {
    const preview = {
      source: 'saved_recipe', status: 'unknown', restrictions: { status: 'unknown', reasons: [] },
      steps, ingredients, portions: { original: 2, requested: 2, source: 'recipe' },
      recipeVersion: { recipeId: 'r', versionId: 'v' }, title: 'Arroz', limitations: [],
    } as unknown as CookingIntentPreview;
    expect(renderToStaticMarkup(createElement(GuidedCooking, { preview }))).toBe('');
    expect(renderToStaticMarkup(createElement(GuidedCooking, {
      preview: { ...preview, status: 'ready', restrictions: { status: 'clear', reasons: [] } },
    }))).toContain('Iniciar modo cocina');
  });
});
