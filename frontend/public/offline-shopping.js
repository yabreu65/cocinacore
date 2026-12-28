(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const hide = (id, hidden) => {
    $(id).hidden = hidden;
  };
  let state = null,
    verified = false,
    busy = false,
    syncing = false,
    editing = Promise.resolve(),
    invalidated = false;
  let scopeRequest = 0;
  const channel =
    typeof BroadcastChannel === 'function' ? new BroadcastChannel('cc-offline-shopping-v1') : null;
  const db = globalThis.CCOfflineDB;
  if (location.pathname === '/shopping-list' || location.pathname === '/shopping-list/') {
    history.replaceState(null, '', '/offline-shopping.html');
  }
  const validSnapshot = (s) =>
    s &&
    s.version === 1 &&
    /^[a-f0-9]{64}$/.test(s.scope) &&
    Number.isFinite(s.savedAt) &&
    Number.isFinite(s.expiresAt) &&
    Array.isArray(s.products) &&
    s.products.length <= 500;
  const offlineVisible = () =>
    state?.snapshot && (!navigator.onLine ? Date.now() < state.snapshot.expiresAt : verified);
  function message(text, error = false) {
    const id = error ? 'error' : 'notice';
    $(id).textContent = text;
    hide(id, !text);
  }
  function connection() {
    $('connection').textContent = navigator.onLine
      ? 'Con conexión'
      : 'Sin conexión · modo supermercado';
    $('return-link').hidden = !navigator.onLine;
  }
  function resetReview() {
    $('reviewed').checked = false;
  }
  function update(fn) {
    const epoch = state?.epoch,
      savedAt = state?.snapshot?.savedAt;
    editing = editing
      .then(async () => {
        state = await db.update((current) => {
          if (current.epoch !== epoch || current.snapshot?.savedAt !== savedAt || invalidated)
            throw new Error('Session changed');
          return fn(current);
        });
      })
      .catch(() => {
        invalidated = true;
        verified = false;
        state = null;
        render();
        message(
          'No se pudo guardar el cambio. Reabre la lista y revisa los datos del dispositivo.',
          true
        );
      });
    return editing;
  }
  async function request(method = 'GET', body) {
    const res = await fetch('/api/shopping-list/offline', {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = await res.json().catch(() => null);
    return { status: res.status, ok: res.ok, data };
  }
  function workerMessage(worker, type) {
    return new Promise((resolve, reject) => {
      const channel = new MessageChannel();
      const timeout = setTimeout(() => {
        channel.port1.close();
        reject(new Error('Worker unavailable'));
      }, 30000);
      channel.port1.onmessage = (e) => {
        clearTimeout(timeout);
        channel.port1.close();
        resolve(e.data);
      };
      worker.postMessage({ type }, [channel.port2]);
    });
  }
  async function verify() {
    const seq = ++scopeRequest;
    if (!navigator.onLine || invalidated) return false;
    try {
      const res = await request();
      if (seq !== scopeRequest || invalidated) return false;
      if (!res.ok || !validSnapshot(res.data)) {
        verified = false;
        if ([401, 403].includes(res.status))
          message(
            'Inicia sesión para comprobar tu lista. La copia no se mostrará sin verificar tu cuenta.',
            true
          );
        else message('No se pudo verificar la lista. No se enviarán compras todavía.', true);
        render();
        return false;
      }
      if (state?.snapshot && state.snapshot.scope !== res.data.scope) {
        state = await db.clear();
        verified = false;
        message(
          'La copia anterior pertenecía a otra sesión. Prepara la lista de esta cuenta.',
          true
        );
        render();
        return false;
      }
      verified = true;
      render();
      return true;
    } catch {
      if (seq === scopeRequest) {
        verified = false;
        render();
        message('No se pudo verificar la conexión con CocinaCore.', true);
      }
      return false;
    }
  }
  async function prepare() {
    if (busy || syncing || !navigator.onLine || invalidated) return;
    if (state?.queue.length || Object.keys(state?.drafts || {}).length) {
      message('Resuelve las compras pendientes antes de actualizar la copia.', true);
      return;
    }
    if (!confirm('¿Guardar esta lista durante 24 horas en este dispositivo de confianza?')) return;
    busy = true;
    render();
    message('');
    try {
      if (!isSecureContext || !('serviceWorker' in navigator))
        throw new Error('Necesitas HTTPS o localhost y un navegador compatible.');
      const registration = await navigator.serviceWorker.register('/cocinacore-sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      const worker = (await navigator.serviceWorker.ready).active || registration.active;
      if (!worker) throw new Error('No se pudo preparar la aplicación.');
      let ready;
      try {
        ready = await workerMessage(worker, 'PREPARE_OFFLINE_SHOPPING');
      } catch {
        const active = registration.active;
        if (!active || active === worker)
          throw new Error('No se pudo preparar la aplicación. Recarga la página.');
        ready = await workerMessage(active, 'PREPARE_OFFLINE_SHOPPING');
      }
      if (!ready?.ok) throw new Error('No se pudo guardar la pantalla para usarla sin conexión.');
      const res = await request();
      if (!res.ok || !validSnapshot(res.data))
        throw new Error(res.data?.error || 'No se pudo descargar la lista.');
      const epoch = state.epoch;
      state = await db.update((current) => {
        if (
          invalidated ||
          current.epoch !== epoch ||
          current.queue.length ||
          Object.keys(current.drafts).length
        )
          throw new Error('The session or list changed');
        return { ...current, snapshot: res.data, drafts: {}, queue: [], confirmed: 0 };
      });
      verified = true;
      channel?.postMessage('changed');
      resetReview();
      message(ready.smartMeasure
        ? 'Lista y medidas inteligentes preparadas. Puedes abrirlas sin Internet.'
        : 'Lista preparada. Las medidas inteligentes no pudieron guardarse; puedes prepararlas por separado.');
    } catch (error) {
      message(error instanceof Error ? error.message : 'No se pudo preparar la lista.', true);
    } finally {
      busy = false;
      render();
    }
  }
  function validDraft(product, d) {
    if (!d || !product.suggested || !/^[0-9]{1,8}(?:[.,][0-9]{1,4})?$/.test(d.amount.trim()))
      return false;
    const options =
      product.unit === 'g' ? ['g', 'kg'] : product.unit === 'ml' ? ['ml', 'l'] : [product.unit];
    if (!options.includes(d.unit)) return false;
    const n = Number(d.amount.replace(',', '.')) * (d.unit === 'kg' || d.unit === 'l' ? 1000 : 1);
    if (
      !Number.isFinite(n) ||
      n <= 0 ||
      n > 10000000 ||
      n < product.minimum ||
      (['unidad', 'paquete'].includes(product.unit) && !Number.isInteger(n))
    )
      return false;
    const a = d.paidAmount.trim(),
      c = d.currency;
    return (
      (!a && !c) ||
      (/^[0-9]{1,8}(?:[.,][0-9]{1,2})?$/.test(a) &&
        ['ARS', 'USD', 'EUR', 'PEN', 'CLP', 'COP', 'MXN', 'VES'].includes(c))
    );
  }
  function selected() {
    return state?.snapshot?.products.filter((p) => Object.hasOwn(state.drafts, p.key)) || [];
  }
  function updateReview() {
    const products = selected();
    $('review-count').textContent = products.length + ' productos seleccionados';
    const ok =
      products.length > 0 &&
      products.length <= 100 &&
      products.every((p) => validDraft(p, state.drafts[p.key]));
    $('queue').disabled = !ok || !$('reviewed').checked || busy || syncing;
    $('progress').textContent =
      state.snapshot.products.length - state.queue.length - products.length + ' pendientes';
    $('bar').max = Math.max(1, state.snapshot.products.length);
    $('bar').value = state.queue.length + products.length;
  }
  async function toggle(p, checked) {
    resetReview();
    await update((s) => {
      const drafts = { ...s.drafts };
      if (checked) {
        if (
          !p.suggested ||
          Object.keys(drafts).length >= 100 ||
          s.queue.some((q) => q.key === p.key)
        )
          return s;
        drafts[p.key] = {
          amount: p.suggested.amount,
          unit: p.suggested.unit,
          paidAmount: '',
          currency: '',
        };
      } else delete drafts[p.key];
      return { ...s, drafts };
    });
    render();
  }
  function field(label, value, choices, onChange, inputMode) {
    const wrap = el('label', label);
    const input = el(choices ? 'select' : 'input');
    if (choices) {
      for (const choice of choices) {
        const o = el('option', choice || 'Sin moneda');
        o.value = choice;
        input.append(o);
      }
    } else {
      input.type = 'text';
      input.inputMode = inputMode || 'decimal';
      input.maxLength = 20;
    }
    input.value = value;
    input.addEventListener(choices ? 'change' : 'input', () => {
      void onChange(input.value);
    });
    wrap.append(input);
    return wrap;
  }
  async function change(p, key, value) {
    resetReview();
    $('queue').disabled = true;
    await update((s) => {
      if (!Object.hasOwn(s.drafts, p.key)) return s;
      return { ...s, drafts: { ...s.drafts, [p.key]: { ...s.drafts[p.key], [key]: value } } };
    });
    if (state && offlineVisible()) updateReview();
  }
  function productCard(p) {
    const draft = Object.hasOwn(state.drafts, p.key) ? state.drafts[p.key] : null;
    const card = el('article', undefined, 'product' + (draft ? ' selected' : ''));
    const label = el('label', undefined, 'check'),
      check = el('input');
    check.type = 'checkbox';
    check.checked = !!draft;
    check.disabled = busy || syncing || !p.suggested;
    check.addEventListener('change', () => void toggle(p, check.checked));
    label.append(check, el('strong', p.name));
    card.append(label);
    card.append(el('p', 'Necesario: ' + p.required, 'muted'));
    if (p.purchase) card.append(el('p', 'Sugerencia: ' + p.purchase, 'muted'));
    if (p.estimate)
      card.append(
        el('p', 'Referencia guardada: ' + p.estimate.currency + ' ' + p.estimate.amount, 'muted')
      );
    if (!p.suggested) {
      card.append(el('p', 'Requiere revisar la cantidad en la lista en línea.', 'muted'));
      return card;
    }
    if (draft) {
      const fields = el('div', undefined, 'fields');
      fields.append(
        field('Cantidad comprada', draft.amount, null, (v) => change(p, 'amount', v)),
        field(
          'Unidad',
          draft.unit,
          p.unit === 'g' ? ['g', 'kg'] : p.unit === 'ml' ? ['ml', 'l'] : [p.unit],
          (v) => change(p, 'unit', v)
        ),
        field('Precio total (opcional)', draft.paidAmount, null, (v) => change(p, 'paidAmount', v)),
        field(
          'Moneda',
          draft.currency,
          ['', 'ARS', 'USD', 'EUR', 'PEN', 'CLP', 'COP', 'MXN', 'VES'],
          (v) => change(p, 'currency', v)
        )
      );
      card.append(fields);
    }
    return card;
  }
  function renderProducts() {
    const root = $('groups');
    root.replaceChildren();
    const q = $('search').value.trim().toLowerCase();
    const products = state.snapshot.products.filter(
      (p) => !state.queue.some((j) => j.key === p.key) && p.name.toLowerCase().includes(q)
    );
    const grouped = new Map();
    for (const p of products) {
      if (!grouped.has(p.category)) grouped.set(p.category, []);
      grouped.get(p.category).push(p);
    }
    for (const [category, items] of grouped) {
      const section = el('section', undefined, 'category');
      section.append(el('h2', category));
      for (const p of items) section.append(productCard(p));
      root.append(section);
    }
    if (!products.length)
      root.append(
        el('p', q ? 'No hay productos que coincidan.' : 'No quedan productos pendientes.', 'muted')
      );
  }
  function render() {
    connection();
    const shown = !!offlineVisible(),
      has = !!state?.snapshot;
    hide('intro', shown);
    hide('summary', !shown);
    hide('products', !shown);
    hide('review', !shown);
    hide('pending', !shown || !state.queue.length);
    hide('clear', !has);
    $('prepare').disabled = busy || syncing || !navigator.onLine || invalidated || !state;
    $('clear').disabled = busy || syncing;
    if (!shown) {
      $('groups').replaceChildren();
      $('queue-items').replaceChildren();
      resetReview();
      if (has && !navigator.onLine)
        message(
          'La copia ha vencido. Conéctate para verificar la cuenta y recuperar las compras guardadas.',
          true
        );
      return;
    }
    $('state-label').textContent = navigator.onLine ? 'Lista disponible' : 'Sin conexión';
    $('saved-at').textContent =
      'Copia guardada: ' + new Date(state.snapshot.savedAt).toLocaleString('es');
    $('queue-summary').textContent =
      state.queue.length + ' por sincronizar · ' + state.confirmed + ' registradas';
    $('refresh').disabled =
      !navigator.onLine ||
      busy ||
      syncing ||
      state.queue.length > 0 ||
      Object.keys(state.drafts).length > 0;
    $('sync').disabled =
      !navigator.onLine || busy || syncing || !state.queue.some((j) => j.status === 'pending');
    const list = $('queue-items');
    list.replaceChildren();
    for (const job of state.queue) {
      const row = el('div', undefined, 'queue-row');
      row.append(
        el('strong', job.name),
        el(
          'p',
          job.purchase.actualQuantity +
            (job.purchase.purchasePrice
              ? ' · ' +
                job.purchase.purchasePrice.currency +
                ' ' +
                job.purchase.purchasePrice.amount
              : ''),
          'muted'
        ),
        el(
          'p',
          job.status === 'conflict' ? 'Requiere revisión en línea' : 'Pendiente de sincronizar',
          'muted'
        )
      );
      if (job.status === 'conflict') {
        row.append(el('p', job.error, 'muted'));
        const discard = el('button', 'Retirar de la cola');
        discard.disabled = syncing || busy;
        discard.onclick = async () => {
          if (
            confirm(
              '¿Retirar esta compra sin registrarla de nuevo? Revisa primero la lista en línea.'
            )
          ) {
            await update((s) => ({
              ...s,
              queue: s.queue.filter((j) => j.id !== job.id),
              snapshot: {
                ...s.snapshot,
                products: s.snapshot.products.filter((p) => p.key !== job.key),
              },
            }));
            render();
          }
        };
        row.append(discard);
      }
      list.append(row);
    }
    renderProducts();
    updateReview();
  }
  async function queue() {
    if (busy || syncing || !offlineVisible()) return;
    await editing;
    const items = selected();
    if (
      !items.length ||
      !$('reviewed').checked ||
      items.length > 100 ||
      !items.every((p) => validDraft(p, state.drafts[p.key]))
    )
      return;
    busy = true;
    try {
      await update((s) => {
        const jobs = items.map((p) => {
          const d = s.drafts[p.key];
          if (!d || !validDraft(p, d) || s.queue.some((j) => j.key === p.key))
            throw new Error('Invalid selection');
          return {
            id: crypto.randomUUID(),
            key: p.key,
            name: p.name,
            status: 'pending',
            purchase: {
              groupKey: p.key,
              rows: p.rows,
              actualQuantity: d.amount.trim() + ' ' + d.unit,
              ...(d.paidAmount.trim()
                ? { purchasePrice: { amount: d.paidAmount.trim(), currency: d.currency } }
                : {}),
            },
          };
        });
        const drafts = { ...s.drafts };
        for (const p of items) delete drafts[p.key];
        return { ...s, drafts, queue: [...s.queue, ...jobs] };
      });
      if (!invalidated) {
        resetReview();
        message(
          'Compras guardadas en este dispositivo. Todavía no se han registrado en el inventario.'
        );
      }
    } finally {
      busy = false;
      render();
    }
    if (navigator.onLine && !invalidated) void sync();
  }
  async function sync() {
    if (
      busy ||
      syncing ||
      invalidated ||
      !navigator.onLine ||
      !state?.queue.some((j) => j.status === 'pending')
    )
      return;
    syncing = true;
    render();
    try {
      if (!(await verify())) return;
      for (const job of [...state.queue]) {
        if (invalidated || !navigator.onLine || job.status !== 'pending') continue;
        let result;
        try {
          result = await request('POST', { scope: state.snapshot.scope, purchase: job.purchase });
        } catch {
          message('Conexión interrumpida. Las compras sin comprobar se conservan.', true);
          break;
        }
        if (result.ok && ['confirmed', 'already_confirmed'].includes(result.data?.status)) {
          await update((s) => {
            if (!s.queue.some((j) => j.id === job.id)) return s;
            return {
              ...s,
              confirmed: s.confirmed + 1,
              queue: s.queue.filter((j) => j.id !== job.id),
              snapshot: {
                ...s.snapshot,
                products: s.snapshot.products.filter((p) => p.key !== job.key),
              },
            };
          });
          if (invalidated) break;
          message('Compra registrada en CocinaCore. No se duplicó el inventario.');
        } else if ([400, 409].includes(result.status)) {
          await update((s) => ({
            ...s,
            queue: s.queue.map((j) =>
              j.id === job.id
                ? {
                    ...j,
                    status: 'conflict',
                    error: result.data?.error || 'Revisa esta compra en línea.',
                  }
                : j
            ),
          }));
          if (invalidated) break;
          message('Una compra necesita revisión. No se volverá a enviar automáticamente.', true);
        } else {
          if ([401, 403].includes(result.status)) verified = false;
          message('Sincronización detenida. Se conservan las compras pendientes.', true);
          break;
        }
      }
    } finally {
      syncing = false;
      render();
    }
  }
  async function clear() {
    if (
      busy ||
      syncing ||
      !state?.snapshot ||
      !confirm(
        '¿Eliminar la copia local y todas sus compras sin sincronizar? Esta acción no modifica las compras ya registradas.'
      )
    )
      return;
    state = await db.clear();
    verified = false;
    channel?.postMessage('changed');
    resetReview();
    render();
    message('Copia local eliminada.');
  }
  $('prepare').onclick = () => void prepare();
  $('refresh').onclick = () => void prepare();
  $('sync').onclick = () => void sync();
  $('queue').onclick = () => void queue();
  $('clear').onclick = () => void clear();
  $('reviewed').onchange = () => {
    if (offlineVisible()) updateReview();
  };
  $('search').oninput = () => {
    if (offlineVisible()) renderProducts();
  };
  window.addEventListener('offline', () => {
    verified = false;
    scopeRequest++;
    render();
  });
  window.addEventListener('online', async () => {
    connection();
    if (await verify()) void sync();
  });
  window.addEventListener('pageshow', async (e) => {
    if (e.persisted) {
      verified = false;
      state = await db.read();
      render();
      if (navigator.onLine && (await verify())) void sync();
    }
  });
  navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.data?.type === 'OFFLINE_SHOPPING_CLEARED') {
      invalidated = true;
      verified = false;
      state = null;
      render();
      message('La sesión cambió. Abre de nuevo la lista de compras.', true);
    }
  });
  if (channel)
    channel.onmessage = () => {
      invalidated = true;
      verified = false;
      state = null;
      render();
      message('La copia cambió en otra pestaña. Vuelve a abrir la lista.', true);
    };
  setInterval(() => {
    if (!navigator.onLine && state?.snapshot && Date.now() >= state.snapshot.expiresAt) render();
  }, 15000);
  async function start() {
    try {
      state = await db.read();
      if (state.snapshot && !validSnapshot(state.snapshot)) {
        state = await db.clear();
      }
      render();
      if (navigator.onLine && (await verify())) void sync();
    } catch {
      message('El almacenamiento local no está disponible. Usa la lista en línea.', true);
    }
  }
  void start();
})();
