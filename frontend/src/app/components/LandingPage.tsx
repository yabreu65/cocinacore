import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Check,
  ChefHat,
  ClipboardList,
  CookingPot,
  Package,
  Scale,
  ShoppingCart,
  Wallet,
} from 'lucide-react';
import PublicSiteShell from './PublicSiteShell';
import styles from './LandingPage.module.css';

const features = [
  {
    icon: BookOpen,
    title: 'Recetario y asistente',
    text: 'Encontrá ideas y guardá tus preparaciones favoritas.',
  },
  {
    icon: Package,
    title: 'Mi despensa',
    text: 'Registrá ingredientes y precios de referencia para saber qué tenés en casa.',
  },
  {
    icon: CalendarDays,
    title: 'Planificador',
    text: 'Organizá las comidas de la semana, quincena o mes.',
  },
  {
    icon: ShoppingCart,
    title: 'Lista de compras',
    text: 'Prepará una lista con lo que necesitás comprar para tu menú.',
  },
  {
    icon: Scale,
    title: 'Medidas inteligentes',
    text: 'Consultá equivalencias entre gramos, mililitros, tazas y cucharas cuando hay referencias disponibles.',
  },
  {
    icon: Wallet,
    title: 'Presupuesto y costos',
    text: 'Con precios cargados, consultá el costo estimado de una receta y sus porciones.',
  },
  {
    icon: CookingPot,
    title: 'Modo cocina',
    text: 'Seguí los pasos de una receta, marcá ingredientes preparados y usá el temporizador.',
  },
  {
    icon: ClipboardList,
    title: 'Porciones ajustables',
    text: 'Elegí cuántas porciones necesitás y revisá las cantidades calculables.',
  },
];

function RecipeExample() {
  return (
    <div className="dark-panel-shadow relative overflow-hidden rounded-[2rem] bg-bistro-inverse p-4 text-bistro-cream sm:p-6">
      <div className={styles.mockupGlow} aria-hidden="true" />
      <div className="relative rounded-2xl border border-white/15 bg-white/5 p-4 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-widest text-bistro-champagne">
            Ejemplo de receta
          </span>
          <ChefHat aria-hidden="true" className="size-5 text-bistro-champagne" />
        </div>
        <h2 className="mt-3 font-bistro-heading text-2xl font-semibold text-white sm:text-3xl">
          Arroz con verduras
        </h2>
        <p className="mt-2 text-sm">Ajustá las cantidades para tu mesa.</p>
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-black/15 p-3 text-sm font-semibold">
          <span className="rounded-lg bg-white/10 px-3 py-2">3 porciones</span>
          <ArrowRight aria-hidden="true" size={18} />
          <span className="rounded-lg bg-bistro-champagne px-3 py-2 text-bistro-text-primary">
            6 porciones
          </span>
        </div>
        <ul className="mt-4 divide-y divide-white/15 text-sm">
          {[
            ['Arroz', '600 g'],
            ['Zanahoria', '2 unidades'],
            ['Aceite de oliva', '4 cucharadas'],
          ].map(([name, amount]) => (
            <li key={name} className="flex items-center justify-between gap-3 py-3">
              <span>{name}</span>
              <span className="font-semibold text-bistro-champagne">{amount}</span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex items-center gap-2 text-xs text-bistro-cream">
          <Check aria-hidden="true" size={15} /> Datos ilustrativos
        </p>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <PublicSiteShell current="/">
      <main className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 md:py-14">
        <section className="grid items-center gap-8 lg:grid-cols-[1fr_0.9fr] lg:gap-14">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-bistro-action-secondary">
              Cocina para tu hogar
            </p>
            <h1 className="mt-4 font-bistro-heading text-[clamp(2.5rem,5vw,4.5rem)] font-semibold leading-[1.08] tracking-tight text-bistro-text-primary">
              Organizá tus comidas con{' '}
              <span className="text-bistro-action-primary">CocinaCore</span>
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-bistro-text-secondary">
              Guardá recetas, organizá lo que tenés en la despensa y prepará el menú y las compras
              de tu hogar.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/signup"
                className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-bistro-action-primary px-5 font-bold text-bistro-action-primary-text"
              >
                Empezar prueba de 14 días <ArrowRight aria-hidden="true" size={18} />
              </Link>
              <Link
                href="/guia"
                className="inline-flex min-h-12 items-center rounded-xl border border-bistro-border bg-bistro-surface px-5 font-semibold text-bistro-text-primary"
              >
                Ver la guía
              </Link>
            </div>
            <p className="mt-4 text-sm text-bistro-text-secondary">
              El registro del plan Hogar no solicita tarjeta.
            </p>
          </div>
          <RecipeExample />
        </section>
        <section id="funciones" className="mt-14 border-t border-bistro-border pt-9">
          <h2 className="font-bistro-heading text-3xl font-semibold text-bistro-text-primary sm:text-4xl">
            Herramientas para el día a día
          </h2>
          <p className="mt-2 text-bistro-text-secondary">Usá las que te sirvan en cada momento.</p>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map(({ icon: Icon, title, text }) => (
              <article
                key={title}
                className="rounded-2xl border border-bistro-border bg-bistro-surface p-5 shadow-sm"
              >
                <span className="grid size-11 place-items-center rounded-xl bg-bistro-surface-warm text-bistro-action-primary">
                  <Icon aria-hidden="true" size={23} />
                </span>
                <h3 className="mt-4 font-bistro-heading text-xl font-semibold text-bistro-text-primary">
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-bistro-text-secondary">{text}</p>
              </article>
            ))}
          </div>
        </section>
        <section className="mt-10 rounded-3xl bg-bistro-inverse p-6 text-bistro-cream sm:p-9">
          <h2 className="font-bistro-heading text-3xl font-semibold text-white">
            Empezá a tu ritmo
          </h2>
          <p className="mt-2 max-w-2xl">
            Creá tu cuenta y seguí la guía para registrar ingredientes, elegir una receta y
            planificar tus comidas.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/guia"
              className="inline-flex min-h-11 items-center rounded-xl bg-bistro-champagne px-4 font-bold text-bistro-text-primary"
            >
              Cómo empezar
            </Link>
            <Link
              href="/planes"
              className="inline-flex min-h-11 items-center rounded-xl border border-white/40 px-4 font-semibold text-white"
            >
              Información del plan Hogar
            </Link>
          </div>
        </section>
      </main>
    </PublicSiteShell>
  );
}
