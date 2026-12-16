/* Shared by the public offline shell and service worker. No credentials stored. */
(function (root) {
  'use strict';
  const open = () =>
    new Promise((resolve, reject) => {
      const req = indexedDB.open('cocinacore-offline-shopping-v1', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('state');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error('Storage blocked'));
    });
  const fresh = () => ({
    epoch: crypto.randomUUID(),
    snapshot: null,
    drafts: {},
    queue: [],
    confirmed: 0,
  });
  async function update(fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('state', 'readwrite'),
        store = tx.objectStore('state');
      let result;
      tx.oncomplete = () => {
        db.close();
        resolve(result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error || new Error('Storage transaction failed'));
      };
      tx.onerror = () => {};
      const req = store.get('current');
      req.onsuccess = () => {
        try {
          const current = req.result || fresh();
          result = fn(current);
          store.put(result, 'current');
        } catch {
          tx.abort();
        }
      };
    });
  }
  root.CCOfflineDB = { read: () => update((s) => s), update, clear: () => update(() => fresh()) };
})(globalThis);
