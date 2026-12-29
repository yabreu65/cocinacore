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
  'Una cuenta por hogar. Configurá los gustos y las preferencias de tus comensales desde Perfil.',
  'Hasta 5 libros privados en PDF para buscar recetas con el asistente.',
  'Menús de 7, 14 o 30 días y lista de compras que podés preparar para usar sin conexión.',
  'Registro de compras con el ticket del súper y actualización de la despensa al confirmar.',
  'Presupuesto familiar y estimaciones por receta y por porción según los precios que cargues.',
  'Medidas inteligentes, ajuste de porciones y modo cocina con temporizador.',
];

export default function PlansPage() {
  return (
    <PublicSiteShell current="/planes">
      <main className="mx-auto max-w-4xl px-4 py-8 text-bistro-text-primary sm:px-6 md:py-12">
        <header>
          <p className="text-xs font-bold uppercase tracking-widest text-bistro-action-secondary">
            CocinaCore
          </p>
          <h1 className="mt-3 font-bistro-heading text-4xl font-semibold sm:text-5xl">
            Plan Hogar
          </h1>
          <p className="mt-3 max-w-2xl text-lg leading-relaxed text-bistro-text-secondary">
            Organizá el menú de tu familia, calculá las cantidades y revisá qué comprar antes de
            salir de casa.
          </p>
        </header>
        <section className="mt-7 rounded-3xl border border-bistro-border bg-bistro-surface p-6 shadow-sm sm:p-8">
          <p className="inline-flex rounded-full bg-bistro-surface-warm px-3 py-1 text-sm font-bold text-bistro-action-primary">
            Sin tarjeta
          </p>
          <h2 className="mt-3 font-bistro-heading text-3xl font-semibold">14 días de prueba</h2>
          <p className="mt-2 leading-relaxed text-bistro-text-secondary">
            La prueba gratuita empieza cuando creás tu cuenta. Podés consultar la fecha de
            finalización en Mi plan.
          </p>
          <h3 className="mt-6 text-lg font-bold">Qué incluye</h3>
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
            Empezar mi prueba gratis
          </Link>
        </section>
        <section className="mt-5 rounded-2xl border border-bistro-border bg-bistro-surface-warm p-5">
          <h2 className="font-bistro-heading text-xl font-semibold">¿Hay cobros automáticos?</h2>
          <p className="mt-2 leading-relaxed text-bistro-text-secondary">
            El registro no activa cobros automáticos. Cuando el pago por transferencia esté habilitado para tu país, encontrarás el precio y los datos bancarios en Mi plan. El administrador revisa el comprobante antes de extender la vigencia.
          </p>
          <Link
            href="/billing"
            prefetch={false}
            className="mt-2 inline-flex min-h-11 items-center font-semibold text-bistro-action-primary underline"
          >
            Consultar Mi plan
          </Link>
        </section>
      </main>
    </PublicSiteShell>
  );
}
