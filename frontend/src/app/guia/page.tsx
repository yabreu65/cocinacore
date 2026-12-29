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
    title: 'Contá qué tenés en casa',
    text: 'En Mi despensa, agregá algunos ingredientes con sus cantidades. En Perfil, indicá para cuántas personas cocinás y qué alimentos querés evitar.',
  },
  {
    title: 'Pedí una idea para hoy',
    text: 'En Asistente de recetas, probá con «Tengo arroz y tomate, ¿qué puedo preparar para cuatro?». Elegí ideas de CocinaCore o buscá en tus libros de cocina. Guardá la receta que te guste.',
  },
  {
    title: 'Ajustá la receta a tu mesa',
    text: 'Abrí Mi recetario, elegí la receta y cambiá las porciones. Consultá las equivalencias de los ingredientes y revisá las cantidades que figuran en el texto original de los pasos.',
  },
  {
    title: 'Seguí la preparación',
    text: 'Tocá Cocinar ahora y luego Iniciar modo cocina. Marcá los ingredientes preparados, avanzá paso a paso y usá el temporizador. Terminar el recorrido no descuenta inventario.',
  },
];

const questions = [
  {
    title: '¿Cómo preparo un menú y la lista de compras?',
    text: 'En Planificador elegí 7, 14 o 30 días. Revisá las comidas, las fechas y las porciones antes de confirmar. Compará lo que falta con tu despensa y revisá las cantidades antes de llevar los productos a Compras.',
  },
  {
    title: '¿Cómo uso mis libros de cocina?',
    text: 'Subí un libro en PDF a Biblioteca. Cuando esté disponible, abrí el Asistente de recetas y elegí Libros de cocina (PDF) como fuente. Podés seleccionar un libro concreto o buscar entre los disponibles.',
  },
  {
    title: '¿Cómo mido sin balanza?',
    text: 'En Medidas inteligentes elegí la unidad y el tamaño de tus medidas. Por ejemplo, 30 ml de vinagre equivalen a 2 cucharadas de 15 ml o 6 cucharaditas de 5 ml. Para convertir gramos a tazas necesitás una referencia del ingrediente y de su preparación.',
  },
  {
    title: '¿Por qué no aparece el costo?',
    text: 'En Mi despensa, abrí Actualizar precios. Revisá la moneda y la cantidad de referencia de cada precio. Si falta un precio o las unidades son incompatibles, el costo puede aparecer incompleto o no estar disponible.',
  },
  {
    title: '¿Cómo controlo mi presupuesto?',
    text: 'En Compras, entrá en Economía familiar y elegí Presupuesto familiar. Definí un límite semanal, de 14 días desde una fecha elegida o mensual. El presupuesto compara las compras registradas. El costo de una receta es una estimación.',
  },
  {
    title: '¿Puedo usar la lista en el súper sin señal?',
    text: 'Antes de salir, abrí Compras sin conexión y tocá Preparar lista en este dispositivo. La copia dura 24 horas en ese navegador. Guardá las compras para sincronizarlas al recuperar internet. Evitá cerrar sesión o borrar datos hasta que se hayan enviado.',
  },
  {
    title: '¿Cómo registro lo que compré?',
    text: 'En Compras, revisá las cantidades y los precios y confirmá la compra. Si preferís usar el ticket, elegí Escanear factura y revisá los datos leídos antes de confirmar. Usá una sola opción para cada compra.',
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
            Después de crear tu cuenta, podés empezar con una receta. No hace falta cargar toda la
            despensa para probar el asistente.
          </p>
        </header>
        <section className="mt-9" aria-labelledby="pasos">
          <h2 id="pasos" className="font-bistro-heading text-3xl font-semibold">
            De los ingredientes a tu primera comida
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
                className="group rounded-2xl border border-bistro-border bg-bistro-surface px-4 py-2"
              >
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-semibold">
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
            href="/app/guia"
            prefetch={false}
            className="inline-flex min-h-12 items-center rounded-xl border border-bistro-border px-5 font-semibold"
          >
            Abrir la guía de mi hogar
          </Link>
        </div>
      </main>
    </PublicSiteShell>
  );
}
