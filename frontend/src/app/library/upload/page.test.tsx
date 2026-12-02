import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LibraryUploadPage from './page';
import { uploadPrivatePdf } from './private-pdf-upload';

const hooks = vi.hoisted(() => ({ active: false, cursor: 0, values: [] as unknown[] }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, useState<T>(initial: T): [T, (value: T | ((previous: T) => T)) => void] {
    if (!hooks.active) return actual.useState(initial);
    const index = hooks.cursor++;
    if (!(index in hooks.values)) hooks.values[index] = initial;
    return [hooks.values[index] as T, (value) => {
      hooks.values[index] = typeof value === 'function' ? (value as (previous: T) => T)(hooks.values[index] as T) : value;
    }];
  } };
});
vi.mock('./private-pdf-upload', () => ({ uploadPrivatePdf: vi.fn() }));

function page() { hooks.cursor = 0; return LibraryUploadPage(); }
function find(node: ReactNode, predicate: (element: ReactElement<Record<string, unknown>>) => boolean): ReactElement<Record<string, unknown>> | undefined {
  if (!isValidElement<Record<string, unknown>>(node)) return undefined;
  if (predicate(node)) return node;
  const children = node.props.children as ReactNode;
  for (const child of Array.isArray(children) ? children as ReactNode[] : [children]) {
    const result = find(child, predicate);
    if (result) return result;
  }
  return undefined;
}
function input(type?: string) { return find(page(), (element) => element.type === 'input' && (type ? element.props.type === type : element.props.required === true && !element.props.type))!; }
function selectFile(name: string) {
  const onChange = input('file').props.onChange as (event: unknown) => void;
  onChange({ target: { files: [new File(['pdf'], name, { type: 'application/pdf' })] } });
}

beforeEach(() => { hooks.active = false; hooks.values = []; vi.mocked(uploadPrivatePdf).mockReset(); });

describe('private PDF upload page', () => {
  it('renders an accessible form with understandable limits and a library return link', () => {
    const markup = renderToStaticMarkup(<LibraryUploadPage />);
    expect(markup).toContain('Título (obligatorio)');
    expect(markup).toContain('Autor (opcional)');
    expect(markup).toContain('accept="application/pdf"');
    expect(markup).toContain('Home: hasta 5 PDF');
    expect(markup).toContain('Professional: hasta 15 PDF');
    expect(markup).toContain('10 MiB');
    expect(markup).toContain('500 páginas');
    expect(markup).toContain('1000 fragmentos');
    expect(markup).toContain('no se aplica OCR');
    expect(markup).toContain('href="/library"');
    expect(markup).not.toContain('cargado e indexado correctamente');
  });

  it('suggests a bounded title from the file name only when the title is empty', () => {
    hooks.active = true;
    selectFile('recetas_de-casa.PDF');
    expect(input().props.value).toBe('recetas de casa');
    (input().props.onChange as (event: unknown) => void)({ target: { value: 'Mi título' } });
    selectFile('otro.pdf');
    expect(input().props.value).toBe('Mi título');
    (input().props.onChange as (event: unknown) => void)({ target: { value: '' } });
    selectFile(`${'a'.repeat(170)}.pdf`);
    expect(input().props.value).toBe('a'.repeat(160));
    hooks.active = false;
  });

  it('keeps the upload contract and offers library and general assistant links after success', async () => {
    hooks.active = true;
    selectFile('recetas.pdf');
    const form = find(page(), (element) => element.type === 'form')!;
    await (form.props.onSubmit as (event: unknown) => Promise<void>)({ preventDefault() {} });
    expect(uploadPrivatePdf).toHaveBeenCalledWith(expect.objectContaining({ name: 'recetas.pdf' }), 'recetas', '', expect.any(Function));
    const result = page();
    hooks.active = false;
    const markup = renderToStaticMarkup(result);
    expect(markup).toContain('href="/library"');
    expect(markup).toContain('href="/recipes/search?source=books"');
    expect(markup).toContain('asistente');
    expect(markup).not.toContain('exclusiva');
  });
});
