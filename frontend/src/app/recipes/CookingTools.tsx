'use client';

import { useEffect, useState } from 'react';
import { emptyCookingTimer, formatCookingTime, pauseCookingTimer, remainingCookingTime, resumeCookingTimer, startCookingTimer } from '@/lib/cooking-timer';

export default function CookingTools() {
  const [minutes, setMinutes] = useState('5');
  const [timer, setTimer] = useState(emptyCookingTimer);
  const [now, setNow] = useState(0);
  const [keepAwake, setKeepAwake] = useState(false);
  const [wakeStatus, setWakeStatus] = useState('');
  const [supported, setSupported] = useState(false);

  useEffect(() => { setSupported('wakeLock' in navigator && window.isSecureContext); }, []);
  useEffect(() => {
    if (timer.deadline === null) return;
    const deadline = timer.deadline;
    const tick = () => {
      const instant = Date.now();
      setNow(instant);
      if (instant >= deadline) window.clearInterval(interval);
    };
    const interval = window.setInterval(tick, 250);
    tick();
    document.addEventListener('visibilitychange', tick);
    return () => { window.clearInterval(interval); document.removeEventListener('visibilitychange', tick); };
  }, [timer.deadline]);

  useEffect(() => {
    if (!keepAwake || !supported) return;
    let active = true;
    let requestPending = false;
    let lock: WakeLockSentinel | null = null;
    const release = () => {
      const current = lock;
      lock = null;
      if (current && !current.released) void current.release().catch(() => undefined);
    };
    const acquire = async () => {
      if (!active || requestPending || document.visibilityState !== 'visible' || (lock && !lock.released)) return;
      requestPending = true;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (!active || document.visibilityState !== 'visible') {
          await next.release();
          return;
        }
        lock = next;
        setWakeStatus('Pantalla activa mientras el navegador lo permita.');
        next.addEventListener('release', () => {
          if (!active || lock !== next) return;
          lock = null;
          setWakeStatus('El navegador liberó la pantalla activa.');
        });
      } catch {
        if (active) {
          setWakeStatus('No se pudo mantener la pantalla activa. Revisá los ajustes del teléfono.');
          setKeepAwake(false);
        }
      } finally { requestPending = false; }
    };
    const visibility = () => {
      if (document.visibilityState === 'visible') void acquire();
      else { release(); setWakeStatus('Pantalla activa suspendida mientras la página está oculta.'); }
    };
    void acquire();
    document.addEventListener('visibilitychange', visibility);
    return () => { active = false; document.removeEventListener('visibilitychange', visibility); release(); };
  }, [keepAwake, supported]);

  const remaining = remainingCookingTime(timer, now);
  const running = timer.deadline !== null && remaining > 0;
  const paused = timer.deadline === null && remaining > 0;
  const finished = timer.deadline !== null && remaining === 0;
  const validMinutes = Number.isInteger(Number(minutes)) && Number(minutes) >= 1 && Number(minutes) <= 240;

  return <section aria-label="Herramientas de cocina" className="grid gap-3 rounded-xl border border-bistro-border bg-white p-3">
    <h3 className="font-semibold">Temporizador de cocina</h3>
    <p className="text-xs text-bistro-text-secondary">Elegí los minutos según tu receta. El aviso no confirma que un alimento esté listo o sea seguro.</p>
    <div className="flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-sm font-semibold">Minutos
        <input type="number" min={1} max={240} step={1} value={minutes} disabled={running || paused} onChange={(event) => setMinutes(event.target.value)} className="min-h-11 w-24 rounded-lg border border-bistro-border px-2 text-base" />
      </label>
      {[5, 10, 15].map((value) => <button key={value} type="button" disabled={running || paused} onClick={() => setMinutes(String(value))} className="min-h-11 rounded-lg border border-bistro-border px-3 text-sm">{value} min</button>)}
    </div>
    <p aria-label="Tiempo restante" className="text-3xl font-bold tabular-nums">{formatCookingTime(remaining)}</p>
    {finished && <p aria-live="polite" className="font-semibold text-bistro-success">Tiempo cumplido. Revisá la preparación.</p>}
    <div className="flex flex-wrap gap-2">
      {!running && !paused && <button type="button" disabled={!validMinutes} onClick={() => { const instant = Date.now(); const next = startCookingTimer(minutes, instant); if (next) { setNow(instant); setTimer(next); } }} className="min-h-11 rounded-lg bg-bistro-action-primary px-3 font-semibold text-white disabled:opacity-50">Iniciar temporizador</button>}
      {running && <button type="button" onClick={() => { const instant = Date.now(); setNow(instant); setTimer(pauseCookingTimer(timer, instant)); }} className="min-h-11 rounded-lg border border-bistro-border px-3 font-semibold">Pausar temporizador</button>}
      {paused && <button type="button" onClick={() => { const instant = Date.now(); setNow(instant); setTimer(resumeCookingTimer(timer, instant)); }} className="min-h-11 rounded-lg bg-bistro-action-primary px-3 font-semibold text-white">Reanudar temporizador</button>}
      {(running || paused || finished) && <button type="button" onClick={() => setTimer(emptyCookingTimer)} className="min-h-11 rounded-lg border border-bistro-border px-3">Reiniciar temporizador</button>}
    </div>
    <label className="flex min-h-11 items-center gap-2 text-sm font-semibold">
      <input type="checkbox" disabled={!supported} checked={keepAwake} onChange={(event) => { setKeepAwake(event.target.checked); setWakeStatus(''); }} className="size-5 accent-bistro-action-primary" /> Mantener pantalla encendida
    </label>
    {!supported ? <p className="text-xs text-bistro-text-secondary">No disponible en este navegador o conexión. Podés ajustar el bloqueo de pantalla del dispositivo.</p> : wakeStatus && <p aria-live="polite" className="text-xs text-bistro-text-secondary">{wakeStatus}</p>}
    <p className="text-xs text-bistro-text-secondary">El temporizador es local. No hay alarma garantizada con la página cerrada, bloqueada o en segundo plano. No sustituye un control de cocción.</p>
  </section>;
}
