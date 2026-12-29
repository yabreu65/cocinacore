import type { Metadata } from 'next';
import Link from 'next/link';
import { Check } from 'lucide-react';
import PublicSiteShell from '../components/PublicSiteShell';

export const metadata: Metadata = {
  title: 'Plan Hogar | CocinaCore',
  description:
    'Conocé el plan Hogar de CocinaCore, su período de prueba y cómo consultar el estado de tu cuenta.',
};

const included = [
  'Una cuenta para organizar la cocina del hogar y sus comensales.',
  'Recetario, asistente y modo cocina paso a paso.',
  'Despensa, precios de referencia y costos estimados cuando hay datos suficientes.',
  'Planificación de comidas y lista de compras.',
  'Medidas inteligentes y ajuste de porciones.',
];

export default function PlansPage() {
  return (
    <PublicSiteShell current="/planes">
      <main className="mx-auto max-w-4xl px-4 py-8 text-bistro-text-primary sm:px-6 md:py-12">
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-bistro-action-secondary">
            Información del plan
          </p>
          <h1 className="mt-3 font-bistro-heading text-4xl font-semibold sm:text-5xl">
            Plan Hogar
          </h1>
          <p className="mt-3 max-w-2xl text-lg leading-relaxed text-bistro-text-secondary">
            Un espacio para organizar recetas, ingredientes y comidas de tu hogar.
          </p>
        </header>
        <section className="mt-7 rounded-3xl border border-bistro-border bg-bistro-surface p-6 shadow-sm sm:p-8">
          <p className="inline-flex rounded-full bg-bistro-surface-warm px-3 py-1 text-sm font-bold text-bistro-action-primary">
            Prueba inicial
          </p>
          <h2 className="mt-3 font-bistro-heading text-3xl font-semibold">14 días de prueba</h2>
          <p className="mt-2 leading-relaxed text-bistro-text-secondary">
            Al crear una cuenta Hogar se inicia el período de prueba. El formulario de registro no
            solicita tarjeta.
          </p>
          <h3 className="mt-6 text-lg font-bold">Herramientas del hogar</h3>
          <ul className="mt-3 grid gap-3">
            {included.map((item) => (
              <li key={item} className="flex items-start gap-3">
                <Check
                  aria-hidden="true"
                  size={20}
                  className="mt-0.5 shrink-0 text-bistro-action-primary"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <Link
            href="/signup"
            className="mt-6 inline-flex min-h-12 items-center rounded-xl bg-bistro-action-primary px-5 font-bold text-bistro-action-primary-text"
          >
            Crear cuenta Hogar
          </Link>
        </section>
        <section className="mt-5 rounded-2xl border border-bistro-border bg-bistro-surface-warm p-5">
          <h2 className="font-bistro-heading text-xl font-semibold">Estado y pagos</h2>
          <p className="mt-2 leading-relaxed text-bistro-text-secondary">
            Si ya tenés cuenta, consultá las fechas de tu prueba en Mi plan. Los precios y la
            gestión de pagos aún no están disponibles desde esta página.
          </p>
          <Link
            href="/login"
            className="mt-2 inline-flex min-h-11 items-center font-semibold text-bistro-action-primary underline"
          >
            Ingresar a mi cuenta
          </Link>
        </section>
      </main>
    </PublicSiteShell>
  );
}
