'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { loadGuideProgress, type GuideProgress } from './progress';
import { ArrowLeft, ArrowRight, BookOpen } from 'lucide-react';

const steps = [
  {
    title: 'Contanos cómo cocina tu familia',
    description: 'Completá el perfil culinario, la cantidad de personas y los alimentos o ingredientes que necesitás evitar. Así las sugerencias tendrán en cuenta tus preferencias.',
    action: 'Revisar mi perfil', href: '/profile',
  },
  {
    title: 'Cargá lo que tenés en la despensa',
    description: 'Agregá los ingredientes con sus cantidades y unidades. CocinaCore podrá considerarlos al preparar recetas, menús y listas de compras.',
    action: 'Ir a mi despensa', href: '/recipes/inventory',
  },
  {
    title: 'Registrá precios para conocer costos',
    description: 'En la despensa, agregá el precio, la moneda y la cantidad de referencia de los ingredientes que quieras costear. Por ejemplo: ARS 2.000 por 1 kg de arroz. Sin esos datos, el costo puede estar incompleto o no estar disponible.',
    action: 'Revisar precios de la despensa', href: '/recipes/inventory',
  },
  {
    title: 'Definí tu presupuesto si querés cuidar el gasto',
    description: 'En Compras, abrí Economía familiar y elegí Presupuesto familiar. Podés guardar límites semanales, de 14 días desde una fecha elegida o mensuales. Son independientes y comparan compras registradas.',
    action: 'Ir a Compras', href: '/shopping-list',
  },
  {
    title: 'Prepará tu menú y revisá los faltantes',
    description: 'Planificá tus comidas y comprobá las porciones. Si querés ajustar el menú al presupuesto, primero guardá un presupuesto activo y registrá precios de referencia.',
    action: 'Ir a mi menú', href: '/meal-planner',
  },
  {
    title: 'Usá la lista durante la compra',
    description: 'Revisá los productos y cantidades antes de comprar. Confirmá las compras para que puedan reflejarse en la despensa y en los gastos registrados.',
    action: 'Abrir mi lista', href: '/shopping-list',
  },
] as const;

export default function GettingStartedPage() {
  const [progress, setProgress] = useState<GuideProgress | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void loadGuideProgress(controller.signal).then(value => {
      if (!controller.signal.aborted) setProgress(value);
    });
    return () => controller.abort();
  }, [attempt]);
  const completed = progress?.steps.filter(value => value === true).length ?? 0;
  const next = progress?.steps.findIndex(value => value === false) ?? -1;
  const uncertain = progress?.steps.some(value => value === null);
  return <main className="min-w-0 flex-1 bg-bistro-page px-4 py-4 text-bistro-text-primary md:px-6">
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/app" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-bistro-action-primary"><ArrowLeft size={18} aria-hidden /> Inicio</Link>
      <header className="rounded-2xl bg-bistro-inverse p-5 text-white sm:p-7">
        <BookOpen size={26} aria-hidden />
        <h1 className="mt-3 font-bistro-heading text-3xl font-semibold">Empezá con CocinaCore</h1>
        <p className="mt-2 text-sm leading-relaxed text-bistro-cream">Una guía para preparar tu cocina y obtener mejores resultados. Podés hacer los pasos a tu ritmo y volver cuando lo necesites.</p>
      </header>
      <section className="rounded-2xl border border-bistro-border bg-white p-4" aria-label="Tu progreso">
        <h2 className="font-bistro-heading text-xl font-semibold">Tu progreso</h2>
        {!progress ? <p role="status" className="mt-2 text-sm">Consultando tu cocina…</p> : <>
          <p className="mt-2 text-sm font-semibold">{completed} de {steps.length} pasos confirmados</p>
          <progress className="mt-2 h-3 w-full accent-bistro-action-primary" max={steps.length} value={completed} aria-label="Pasos confirmados" />
          {uncertain && <p role="status" className="mt-2 text-sm">Algunos datos no se pudieron comprobar. <button type="button" className="min-h-11 underline" onClick={() => { setProgress(null); setAttempt(value => value + 1); }}>Volver a consultar</button></p>}
          {next >= 0 && <Link href={steps[next].href} className="mt-3 flex min-h-12 items-center justify-center rounded-xl bg-bistro-action-primary px-3 text-center font-bold text-white">Continuar: {steps[next].action}</Link>}
          {completed === steps.length && <p className="mt-2 text-sm">¡Tu cocina está preparada! Podés volver a esta guía cuando quieras.</p>}
        </>}
        <Link href="/app" className="mt-2 inline-flex min-h-11 items-center text-sm underline">Explorar CocinaCore por mi cuenta</Link>
      </section>
      <ol className="grid gap-3">
        {steps.map((step, index) => <li key={step.title} className="rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-5">
          <div className="flex items-start gap-3">
            <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full bg-bistro-surface-warm font-bold text-bistro-action-primary">{progress?.steps[index] === true ? "✓" : index + 1}</span>
            <div className="min-w-0"><h2 className="font-bistro-heading text-xl font-semibold">{step.title}</h2>
              <p className="mt-1 text-xs font-semibold text-bistro-action-primary">{!progress ? 'Consultando' : progress.steps[index] === true ? 'Confirmado' : progress.steps[index] === false ? 'Por hacer · a tu ritmo' : 'Sin comprobar'}</p>
              <p className="mt-2 text-sm leading-relaxed text-bistro-text-secondary">{step.description}</p>
              {index === 2 && progress?.prices && <p className="mt-2 text-sm">{progress.prices.known} de {progress.prices.total} ingredientes con referencia de precio válida.</p>}
              <Link href={step.href} className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-bold text-bistro-action-primary underline">{step.action}<ArrowRight size={16} aria-hidden /></Link>
            </div>
          </div>
        </li>)}
      </ol>
      <section className="rounded-2xl border border-bistro-border bg-white p-4 sm:p-5">
        <h2 className="font-bistro-heading text-xl font-semibold">¿Querés usar tus libros?</h2>
        <p className="mt-2 text-sm text-bistro-text-secondary">Es opcional. En tu biblioteca podés consultar y cargar libros para usarlos como fuente cuando busques recetas.</p>
        <Link href="/library" className="mt-3 inline-flex min-h-11 items-center text-sm font-bold text-bistro-action-primary underline">Ir a mis libros</Link>
      </section>
      <section className="rounded-2xl bg-bistro-surface-warm p-4 sm:p-5">
        <h2 className="font-bistro-heading text-xl font-semibold">Si no aparece un resultado</h2>
        <ul className="mt-2 list-disc space-y-2 pl-5 text-sm text-bistro-text-secondary">
          <li><strong>Costo de una receta:</strong> revisá porciones, cantidades, precios y moneda de los ingredientes en la despensa.</li>
          <li><strong>Sustituciones:</strong> cargá los alimentos disponibles para que se puedan considerar como alternativas.</li>
          <li><strong>Menú con presupuesto:</strong> guardá un límite activo y cargá precios. Sin datos suficientes, la estimación puede quedar incompleta.</li>
        </ul>
      </section>
    </div>
  </main>;
}
