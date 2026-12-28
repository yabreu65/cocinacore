import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const source = readFileSync(new URL('../../../public/cocinacore-sw.js', import.meta.url), 'utf8');
const origin = 'https://cocinacore.test';

function worker() {
  const handlers: Record<string, (event: unknown) => void> = {};
  const entries = new Map<string, Response>();
  const requests: Request[] = [];
  const names = new Set<string>();
  let online = true,
    failAsset = false,
    cleared = 0;
  class LocalRequest extends Request {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(typeof input === 'string' ? new URL(input, origin) : input, init);
    }
  }
  const fetchMock = async (input: RequestInfo | URL) => {
    if (!online) throw new Error('offline');
    const req = input instanceof Request ? input : new LocalRequest(input);
    requests.push(req);
    if (failAsset && new URL(req.url).pathname.endsWith('engine.js')) throw new Error('failed');
    return new Response(new URL(req.url).pathname);
  };
  const key = (name: string, req: Request | string) =>
    name + ':' + new URL(typeof req === 'string' ? req : req.url, origin).pathname;
  const caches = {
    open: async (name: string) => {
      names.add(name);
      return {
        addAll: async (reqs: Request[]) => {
          const responses = await Promise.all(reqs.map(fetchMock));
          reqs.forEach((req, i) => entries.set(key(name, req), responses[i]));
        },
        put: async (req: Request | string, res: Response) => {
          entries.set(key(name, req), res);
        },
      };
    },
    match: async (req: Request | string, options: { cacheName: string }) =>
      entries.get(key(options.cacheName, req))?.clone(),
    keys: async () => [...names],
    delete: async (name: string) => {
      for (const k of entries.keys()) if (k.startsWith(name + ':')) entries.delete(k);
      return names.delete(name);
    },
  };
  const self = {
    location: { origin },
    navigator: { onLine: true },
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      handlers[type] = fn;
    },
    skipWaiting: async () => {},
    clients: { claim: async () => {}, matchAll: async () => [] },
  };
  runInNewContext(source, {
    self,
    caches,
    Request: LocalRequest,
    Response,
    URL,
    fetch: fetchMock,
    setTimeout,
    clearTimeout,
    AbortController,
    importScripts: () => {},
    CCOfflineDB: {
      clear: async () => {
        cleared++;
      },
    },
  });
  return {
    handlers,
    names,
    seedPrevious: () => {
      const name = 'cc-smartmeasure-offline-v1-previous';
      names.add(name);
      entries.set(key(name, '/smartmeasure-offline.html'), new Response('previous'));
      return name;
    },
    entries,
    requests,
    setOnline: (v: boolean) => {
      online = v;
    },
    fail: () => {
      failAsset = true;
    },
    cleared: () => cleared,
  };
}

async function message(w: ReturnType<typeof worker>, type: string) {
  let pending: Promise<unknown> | undefined;
  let reply: { ok?: boolean; smartMeasure?: boolean } = {};
  w.handlers.message({
    data: { type },
    ports: [
      {
        postMessage: (v: typeof reply) => {
          reply = v;
        },
      },
    ],
    waitUntil: (p: Promise<unknown>) => {
      pending = p;
    },
  });
  await pending;
  return reply;
}
async function request(w: ReturnType<typeof worker>, path: string, method = 'GET') {
  let response: Promise<Response> | undefined;
  w.handlers.fetch({
    request: new Request(origin + path, { method }),
    respondWith: (p: Promise<Response>) => {
      response = p;
    },
  });
  return response ? await response : undefined;
}

describe('SmartMeasure offline worker', () => {
  it('caches only public assets without credentials and serves them offline', async () => {
    const w = worker();
    expect((await message(w, 'PREPARE_OFFLINE_SMARTMEASURE')).ok).toBe(true);
    expect(w.requests).toHaveLength(4);
    expect(
      w.requests.every(
        (r) => r.credentials === 'omit' && r.cache === 'no-store' && r.redirect === 'error'
      )
    ).toBe(true);
    expect(
      w.requests.every((r) => new URL(r.url).pathname.startsWith('/smartmeasure-offline'))
    ).toBe(true);
    w.setOnline(false);
    expect((await request(w, '/smartmeasure-offline.html'))?.status).toBe(200);
    expect(await request(w, '/api/shopping-list/offline')).toBeUndefined();
    expect(await request(w, '/api/shopping-list/offline', 'POST')).toBeUndefined();
    expect(w.cleared()).toBe(0);
  });

  it('reports failed preparation without caching a partial bundle', async () => {
    const w = worker();
    w.fail();
    expect((await message(w, 'PREPARE_OFFLINE_SMARTMEASURE')).ok).toBe(false);
    expect(w.entries.size).toBe(0);
  });

  it('keeps shopping preparation usable when SmartMeasure cannot be prepared', async () => {
    const w = worker();
    w.fail();
    const reply = await message(w, 'PREPARE_OFFLINE_SHOPPING');
    expect(reply.ok).toBe(true);
    expect(reply.smartMeasure).toBe(false);
    expect(w.cleared()).toBe(0);
  });
});

describe('SmartMeasure cache upgrades', () => {
  it('preserves the previous complete cache on failed preparation', async () => {
    const w = worker();
    const previous = w.seedPrevious();
    w.fail();
    expect((await message(w, 'PREPARE_OFFLINE_SMARTMEASURE')).ok).toBe(false);
    expect(w.names.has(previous)).toBe(true);
    w.setOnline(false);
    expect(await (await request(w, '/smartmeasure-offline.html'))?.text()).toBe('previous');
  });

  it('removes the old cache only after a successful replacement', async () => {
    const w = worker();
    const previous = w.seedPrevious();
    expect((await message(w, 'PREPARE_OFFLINE_SMARTMEASURE')).ok).toBe(true);
    expect(w.names.has(previous)).toBe(false);
    w.setOnline(false);
    expect(await (await request(w, '/smartmeasure-offline.html'))?.text()).toBe(
      '/smartmeasure-offline.html'
    );
  });
});
