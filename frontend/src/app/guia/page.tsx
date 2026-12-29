import type { Metadata } from 'next';
import Link from 'next/link';
import PublicSiteShell from '../components/PublicSiteShell';

export const metadata: Metadata = {
  title: 'Guía para empezar | CocinaCore',
  description:
    'Aprendé a organizar tu despensa, ajustar porciones, planificar comidas y preparar compras con CocinaCore.',
};

const steps = [
  {
    title: 'Creá tu cuenta',
    text: 'Registrate con tu correo y contraseña. Después de crear la cuenta vas a entrar al inicio de tu hogar.',
  },
  {
    title: 'Registrá tu despensa',
    text: 'En Mi despensa agregá los ingredientes que tenés, con sus cantidades y unidades. Podés cargar precios de referencia para estimar costos.',
  },
  {
    title: 'Elegí una receta',
    text: 'Buscá ideas en el Asistente de recetas o abrí tu recetario. Ajustá las porciones y consultá las medidas inteligentes cuando estén disponibles.',
  },
  {
    title: 'Cociná paso a paso',
    text: 'Abrí una receta y elegí Cocinar ahora. Podés marcar ingredientes y avanzar por los pasos con el temporizador. Terminar el recorrido no descuenta inventario.',
  },
  {
    title: 'Planificá y comprá',
    text: 'En Planificador elegí el período para organizar tus comidas. Revisá la lista de compras y lo que ya tenés en la despensa antes de salir.',
  },
];

const questions = [
  {
    title: '¿Necesito una balanza?',
    text: 'Podés consultar equivalencias en Medidas inteligentes. Para convertir entre gramos y tazas o cucharas se necesita una referencia del alimento y su preparación. Las cucharas domésticas pueden variar de tamaño.',
  },
  {
    title: '¿Por qué no aparece el costo?',
    text: 'El cálculo necesita cantidades compatibles y precios de referencia en la moneda del hogar. Revisá los ingredientes y sus precios en Mi despensa.',
  },
  {
    title: '¿Puedo cambiar la cantidad de porciones?',
    text: 'En la ficha de una receta elegí las porciones deseadas. Se ajustan las cantidades que tienen una unidad reconocible. Los pasos conservan su texto original, así que revisá las indicaciones que mencionen cantidades concretas.',
  },
  {
    title: '¿Cómo registro lo que compré?',
    text: 'Revisá la lista de compras y actualizá las cantidades en Mi despensa. Verificá siempre los datos antes de guardar.',
  },
];

export default function GuidePage() {
  return (
    <PublicSiteShell current="/guia">
      <main className="mx-auto max-w-4xl px-4 py-8 text-bistro-text-primary sm:px-6 md:py-12">
        <header className="rounded-3xl bg-bistro-inverse p-6 text-bistro-cream sm:p-9">
          <p className="text-xs font-bold uppercase tracking-widest text-bistro-champagne">
            Ayuda de CocinaCore
          </p>
          <h1 className="mt-3 font-bistro-heading text-4xl font-semibold text-white sm:text-5xl">
            Guía para empezar
          </h1>
          <p className="mt-3 max-w-2xl leading-relaxed">
            Conocé los pasos básicos para organizar las comidas de tu hogar. Podés seguirlos en el
            orden que te resulte útil.
          </p>
        </header>
        <section className="mt-9" aria-labelledby="pasos">
          <h2 id="pasos" className="font-bistro-heading text-3xl font-semibold">
            Tus primeros pasos
          </h2>
          <ol className="mt-4 grid gap-3">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="flex gap-4 rounded-2xl border border-bistro-border bg-bistro-surface p-4 sm:p-5"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-bistro-surface-warm font-bold text-bistro-action-primary">
                  {index + 1}
                </span>
                <div>
                  <h3 className="font-bistro-heading text-xl font-semibold">{step.title}</h3>
                  <p className="mt-1 leading-relaxed text-bistro-text-secondary">{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section className="mt-9" aria-labelledby="preguntas">
          <h2 id="preguntas" className="font-bistro-heading text-3xl font-semibold">
            Preguntas frecuentes
          </h2>
          <div className="mt-4 grid gap-3">
            {questions.map((item) => (
              <details
                key={item.title}
                className="rounded-2xl border border-bistro-border bg-bistro-surface px-4 py-2"
              >
                <summary className="group flex min-h-11 cursor-pointer items-center justify-between gap-3 font-semibold">
                  {item.title}
                  <span
                    aria-hidden="true"
                    className="text-xl text-bistro-action-primary group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="pb-3 leading-relaxed text-bistro-text-secondary">{item.text}</p>
              </details>
            ))}
          </div>
        </section>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="inline-flex min-h-12 items-center rounded-xl bg-bistro-action-primary px-5 font-bold text-bistro-action-primary-text"
          >
            Crear cuenta
          </Link>
          <Link
            href="/login"
            className="inline-flex min-h-12 items-center rounded-xl border border-bistro-border px-5 font-semibold"
          >
            Ingresar a mi cuenta
          </Link>
        </div>
      </main>
    </PublicSiteShell>
  );
}
