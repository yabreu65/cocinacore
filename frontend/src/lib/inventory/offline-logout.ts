/** A prepared shopping list is local to the current browser. Warn before
 * explicitly ending the session and letting the worker erase it. */
export async function confirmOfflineShoppingLogout(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker?.controller) return true;
  const worker = navigator.serviceWorker.controller;
  const count = await new Promise<number | null>((resolve) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      resolve(null);
    }, 800);
    channel.port1.onmessage = (event) => {
      clearTimeout(timer);
      channel.port1.close();
      const data = event.data as { count?: unknown } | null;
      resolve(typeof data?.count === 'number' ? data.count : null);
    };
    try {
      worker.postMessage({ type: 'OFFLINE_PENDING_COUNT' }, [channel.port2]);
    } catch {
      clearTimeout(timer);
      channel.port1.close();
      resolve(null);
    }
  });
  return (
    !count ||
    window.confirm(
      'Hay compras guardadas en este dispositivo que todavía no se sincronizaron. Si cierras sesión se eliminarán. ¿Cerrar sesión igualmente?'
    )
  );
}
