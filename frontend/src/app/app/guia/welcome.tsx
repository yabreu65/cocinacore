'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { loadGuideProgress, type GuideProgress } from './progress';

export function GuideWelcome({ userId, tenantId }: { userId: string; tenantId: string }) {
  const key = 'cocinacore:guide-dismissed:v1:' + tenantId + ':' + userId;
  const [dismissed, setDismissed] = useState(true);
  const [progress, setProgress] = useState<GuideProgress | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    try { setDismissed(localStorage.getItem(key) === '1'); }
    catch { setDismissed(false); }
    void loadGuideProgress(controller.signal).then(value => {
      if (!controller.signal.aborted) setProgress(value);
    });
    return () => controller.abort();
  }, [key]);
  if (dismissed || !progress || !progress.steps.some(value => value === false)) return null;
  const count = progress.steps.filter(value => value === true).length;
  return (
    <section aria-labelledby="guide-welcome-title" className="mt-4 rounded-2xl border border-bistro-border bg-bistro-surface-warm p-4">
      <h2 id="guide-welcome-title" className="font-bistro-heading text-xl font-semibold">Prepará tu cocina</h2>
      <p className="mt-2 text-sm text-bistro-text-secondary">Organizá tu familia, despensa y compras a tu ritmo. No necesitás completar todo para cocinar.</p>
      <p className="mt-3 text-sm font-semibold">{count} de {progress.steps.length} pasos confirmados</p>
      <progress aria-label="Progreso de la guía" className="mt-2 h-3 w-full accent-bistro-action-primary" max={progress.steps.length} value={count} />
      <Link href="/app/guia" className="mt-3 flex min-h-12 items-center justify-center rounded-xl bg-bistro-action-primary px-3 text-sm font-semibold text-white">Continuar preparando mi cocina</Link>
      <button type="button" className="mt-2 min-h-11 text-sm underline" onClick={() => {
        setDismissed(true);
        try { localStorage.setItem(key, '1'); } catch { /* dismissal remains valid for this visit */ }
      }}>Ahora no, quiero explorar</button>
    </section>
  );
}
