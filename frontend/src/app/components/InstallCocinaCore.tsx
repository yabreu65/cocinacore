'use client';

import { useEffect, useRef, useState } from 'react';

type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export default function InstallCocinaCore() {
  const deferred = useRef<InstallPrompt | null>(null);
  const busy = useRef(false);
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [available, setAvailable] = useState(false);
  const [secure, setSecure] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    let active = true;
    const onPrompt = (event: Event) => {
      event.preventDefault();
      deferred.current = event as InstallPrompt;
      setAvailable(true);
    };
    const onInstalled = () => {
      deferred.current = null;
      setAvailable(false);
      setInstalled(true);
      setMessage('');
    };
    const standalone = window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setInstalled(standalone);
    const supported = window.isSecureContext && 'serviceWorker' in navigator;
    setSecure(supported);
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('appinstalled', onInstalled);
    if (supported) {
      void navigator.serviceWorker.register('/cocinacore-sw.js', { scope: '/', updateViaCache: 'none' })
        .then(() => { if (active) setReady(true); })
        .catch(() => { if (active) setMessage('No se pudo preparar la instalación. Podés volver a abrir esta página para intentarlo.'); });
    }
    return () => {
      active = false;
      deferred.current = null;
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    if (busy.current || !deferred.current) return;
    busy.current = true;
    const prompt = deferred.current;
    deferred.current = null;
    setAvailable(false);
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      setMessage(choice.outcome === 'accepted' ? 'El navegador aceptó la instalación. Buscá CocinaCore en tu pantalla de inicio.' : 'Instalación cancelada. Podés usar el menú de tu navegador.');
    } catch {
      setMessage('No se pudo abrir el instalador. Usá el menú del navegador.');
    } finally { busy.current = false; }
  };

  return <section aria-labelledby="install-cocinacore-title" className="mt-5 rounded-2xl border border-bistro-border bg-white p-4">
    <h2 id="install-cocinacore-title" className="font-bistro-heading text-xl font-semibold">CocinaCore en tu teléfono</h2>
    <p className="mt-2 text-sm text-bistro-text-secondary">Agregá un acceso directo y abrí CocinaCore como aplicación, sin descargarla de una tienda.</p>
    {installed ? <p className="mt-3 font-semibold text-bistro-action-primary">Estás usando CocinaCore como aplicación.</p> : <>
      {!secure ? <p className="mt-3 text-sm">La instalación requiere un navegador compatible y una conexión HTTPS (o localhost en este dispositivo).</p> : <>
        {available && <button type="button" onClick={() => void install()} className="mt-3 min-h-12 rounded-xl bg-bistro-action-primary px-4 font-semibold text-white">Instalar CocinaCore</button>}
        {ready && <p className="mt-2 text-xs text-bistro-text-secondary">Acceso de aplicación preparado.</p>}
      </>}
      <div className="mt-3 grid gap-2 text-sm">
        <p><strong>Android:</strong> abrí CocinaCore en Chrome, tocá el menú ⋮ y elegí «Instalar aplicación» o «Añadir a pantalla de inicio», si está disponible.</p>
        <p><strong>iPhone:</strong> abrí CocinaCore en Safari, tocá Compartir y elegí «Añadir a pantalla de inicio».</p>
      </div>
    </>}
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    <p className="mt-3 text-xs text-bistro-text-secondary">Tus recetas, perfil e inventario requieren Internet y no se guardan en la caché. En Compras puedes preparar una lista sin conexión en un dispositivo de confianza; las compras revisadas se sincronizan al recuperar Internet.</p>
  </section>;
}
