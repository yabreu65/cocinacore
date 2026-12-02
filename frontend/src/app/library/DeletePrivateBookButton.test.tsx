import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeletePrivateBookButton } from './DeletePrivateBookButton';

const mocks = vi.hoisted(() => ({
  values: [] as unknown[],
  cursor: 0,
  refresh: vi.fn(),
  fetch: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('@/lib/api', () => ({ safeFetch: mocks.fetch }));
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useRef<T>(value: T) {
      const index = mocks.cursor++;
      if (!(index in mocks.values)) mocks.values[index] = { current: value };
      return mocks.values[index] as { current: T };
    },
    useState<T>(value: T): [T, (next: T) => void] {
      const index = mocks.cursor++;
      if (!(index in mocks.values)) mocks.values[index] = value;
      return [mocks.values[index] as T, (next) => { mocks.values[index] = next; }];
    },
  };
});

function render() {
  mocks.cursor = 0;
  return DeletePrivateBookButton({ id: 'book/id', title: 'Recetas de casa' });
}

function findButton(node: ReactNode): ReactElement<{ onClick: () => void; disabled: boolean }> | undefined {
  if (Array.isArray(node)) {
    for (const child of node as ReactNode[]) {
      const button = findButton(child);
      if (button) return button;
    }
    return undefined;
  }
  if (!isValidElement<{ children?: ReactNode; onClick: () => void; disabled: boolean }>(node)) return undefined;
  return node.type === 'button' ? node : findButton(node.props.children);
}

beforeEach(() => {
  mocks.values = [];
  vi.resetAllMocks();
  vi.stubGlobal('window', { confirm: mocks.confirm });
});
afterEach(() => vi.unstubAllGlobals());

describe('eliminación explícita de un libro privado', () => {
  it('no envía ninguna petición si se cancela', () => {
    mocks.confirm.mockReturnValue(false);
    findButton(render())!.props.onClick();
    expect(mocks.fetch).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it('envía una sola petición y actualiza la biblioteca solo cuando confirma el servidor', async () => {
    mocks.confirm.mockReturnValue(true);
    let finish: (value: unknown) => void = () => undefined;
    mocks.fetch.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const click = findButton(render())!.props.onClick;
    click();
    click();
    expect(findButton(render())!.props.disabled).toBe(true);
    expect(mocks.fetch).toHaveBeenCalledExactlyOnceWith('/api/library/pdfs/book%2Fid', {
      method: 'DELETE', credentials: 'same-origin',
    });
    expect(mocks.refresh).not.toHaveBeenCalled();
    finish({ ok: true, data: { ok: true } });
    await vi.waitFor(() => expect(mocks.refresh).toHaveBeenCalledTimes(1));
    expect(renderToStaticMarkup(render())).toContain('Libro eliminado.');
    expect(findButton(render())).toBeUndefined();
  });

  it.each(['forbidden', 'network'])('conserva el botón y no muestra éxito ante %s', async (kind) => {
    mocks.confirm.mockReturnValue(true);
    if (kind === 'network') mocks.fetch.mockRejectedValue(new Error('private/internal/path'));
    else mocks.fetch.mockResolvedValue({ ok: false, status: 403, error: 'private/internal/path' });
    findButton(render())!.props.onClick();
    await vi.waitFor(() => expect(renderToStaticMarkup(render())).toContain('role="alert"'));
    const markup = renderToStaticMarkup(render());
    expect(markup).not.toContain('Libro eliminado.');
    expect(markup).not.toContain('private/internal/path');
    expect(mocks.refresh).not.toHaveBeenCalled();
    expect(findButton(render())!.props.disabled).toBe(false);
  });
});
