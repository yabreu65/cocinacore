import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  CookingPot,
  ShoppingBasket,
  Wallet,
  Scale,
} from 'lucide-react';
import PublicSiteShell from './PublicSiteShell';
import RecipeExample from './RecipeExample';

const features = [
  {
    icon: BookOpen,
    title: 'Ideas para cocinar hoy',
    text: 'Pedile al asistente una receta con lo que tenés, buscá en tus libros PDF o aprovechá las sobras de ayer.',
  },
  {
    icon: CalendarDays,
    title: 'Menú para tu familia',
    text: 'Elegí 7, 14 o 30 días y cuántas personas comen. Revisá las porciones y compará el menú con tu despensa.',
  },
  {
    icon: ShoppingBasket,
    title: 'Compras sin olvidos',
    text: 'Revisá qué te falta y prepará la lista para usarla sin conexión. Al volver, podés escanear el ticket y confirmar la compra.',
  },
  {
    icon: Wallet,
    title: 'Costo por porción',
    text: 'Cargá precios en Mi despensa para estimar cuánto cuesta cada plato. Compará tus compras registradas con el presupuesto familiar.',
  },
  {
    icon: Scale,
    title: 'Medidas inteligentes',
    text: 'Pasá de mililitros a cucharadas o tazas. Para medir en gramos sin balanza, elegí un alimento con una equivalencia disponible.',
  },
  {
    icon: CookingPot,
    title: 'Modo cocina',
    text: 'Ajustá las porciones en tu recetario. Marcá los ingredientes que ya preparaste y seguí cada paso con el temporizador a mano.',
  },
];

export default function LandingPage() {
  return (
    <PublicSiteShell current="/">
      <main className="mx-auto max-w-[1200px] px-4 pt-7 sm:px-6 md:pt-12">
        <section className="grid items-center gap-7 lg:grid-cols-[1.04fr_1fr] lg:gap-12">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-bistro-action-secondary">
              CocinaCore para tu hogar
            </p>
            <h1 className="mt-4 max-w-xl font-bistro-heading text-[clamp(2.45rem,4.95vw,4.45rem)] font-semibold leading-[1.06] tracking-tight">
              ¿Qué cocino <span className="text-bistro-action-primary">con lo que tengo?</span>
            </h1>
            <p className="mt-5 max-w-lg text-lg leading-relaxed text-bistro-text-secondary">
              CocinaCore te sugiere recetas según tu despensa y los gustos de tu familia. Armá el
              menú, estimá cuánto cuesta y llevá al súper la lista de lo que falta.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/signup"
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-bistro-action-primary px-5 font-bold text-bistro-action-primary-text hover:bg-bistro-action-primary-hover"
              >
                Probar gratis 14 días <ArrowRight aria-hidden="true" size={18} />
              </Link>
              <Link
                href="/guia"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-bistro-border bg-bistro-surface px-4 font-semibold text-bistro-text-primary hover:bg-bistro-surface-warm"
              >
                Ver la guía
              </Link>
            </div>
            <p className="mt-3 text-sm text-bistro-text-secondary">
              Sin tarjeta.{' '}
              <Link
                href="/planes"
                className="font-semibold text-bistro-action-primary underline underline-offset-4"
              >
                Conocé el plan Hogar
              </Link>
            </p>
          </div>
          <RecipeExample />
        </section>
        <section id="funciones" className="mt-12 border-t border-bistro-border pt-8">
          <h2 className="font-bistro-heading text-3xl font-semibold sm:text-4xl">
            De la despensa a la mesa
          </h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map(({ icon: Icon, title, text }) => (
              <article
                key={title}
                className="rounded-2xl border border-bistro-border bg-bistro-surface p-5 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-bistro-surface-warm text-bistro-action-primary">
                    <Icon aria-hidden="true" size={22} />
                  </span>
                  <h3 className="font-bistro-heading text-xl font-semibold">{title}</h3>
                </div>
                <p className="mt-3 text-[0.96rem] leading-relaxed text-bistro-text-secondary">
                  {text}
                </p>
              </article>
            ))}
          </div>
        </section>
        <section className="mt-9 flex flex-wrap items-center justify-between gap-5 rounded-3xl bg-bistro-inverse p-6 text-bistro-cream sm:p-8">
          <div>
            <h2 className="font-bistro-heading text-2xl font-semibold text-white sm:text-3xl">
              ¿Ya sabés qué vas a cocinar hoy?
            </h2>
            <p className="mt-2">Empezá con los ingredientes que tenés a mano.</p>
          </div>
          <Link
            href="/signup"
            className="inline-flex min-h-12 items-center rounded-xl bg-bistro-champagne px-5 font-bold text-bistro-text-primary"
          >
            Crear mi cuenta
          </Link>
        </section>
      </main>
    </PublicSiteShell>
  );
}
