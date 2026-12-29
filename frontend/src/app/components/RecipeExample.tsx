'use client';

import { useState } from 'react';
import { Scale, ShoppingBasket } from 'lucide-react';
import { volumeEquivalents } from '@/lib/smartmeasure/volume-equivalents';
import styles from './LandingPage.module.css';

const options = [2, 4, 6] as const;
type Servings = (typeof options)[number];
const riceInPantry = 180;

export function ExampleAmounts({ servings }: { servings: Servings }) {
  // Illustration only. The fixed recipe uses 60 g of raw rice per person.
  const rice = servings * 60;
  const tomatoes = servings / 2;
  const vinegar = tomatoes * 15;
  const missing = Math.max(0, rice - riceInPantry);
  const [tablespoons, teaspoons] = volumeEquivalents(
    { amount: String(vinegar), unit: 'ml' },
    'us-kitchen'
  );
  return (
    <div aria-live="polite" aria-atomic="true">
      <dl className="mt-3 divide-y divide-white/20">
        {[
          ['Arroz crudo', rice + ' g'],
          ['Tomate', tomatoes + (tomatoes === 1 ? ' unidad' : ' unidades')],
          ['Vinagre', vinegar + ' ml'],
        ].map(([name, amount]) => (
          <div key={name} className="flex justify-between gap-3 py-2.5">
            <dt>{name}</dt>
            <dd className="font-bold tabular-nums text-white">{amount}</dd>
          </div>
        ))}
      </dl>
      <p className="flex items-start gap-2 text-sm text-bistro-champagne">
        <Scale size={18} aria-hidden="true" className="shrink-0" />
        <span>
          {vinegar} ml de vinagre = {tablespoons} o {teaspoons}
        </span>
      </p>
      <div className="mt-5 flex items-start gap-3 rounded-2xl bg-bistro-cream p-4 text-bistro-text-primary">
        <ShoppingBasket
          aria-hidden="true"
          className="mt-0.5 shrink-0 text-bistro-action-primary"
          size={22}
        />
        <div>
          <p className="text-sm">En la despensa hay {riceInPantry} g de arroz.</p>
          <p className="mt-1 font-bold">
            {missing ? 'Te faltan ' + missing + ' g de arroz.' : 'Te alcanza el arroz que tenés.'}
          </p>
        </div>
      </div>
    </div>
  );
}

export default function RecipeExample() {
  const [servings, setServings] = useState<Servings>(4);
  return (
    <section
      id="ejemplo"
      aria-labelledby="ejemplo-titulo"
      className="dark-panel-shadow relative min-w-0 overflow-hidden rounded-[1.75rem] bg-bistro-inverse p-5 text-bistro-cream sm:p-7"
    >
      <div className={styles.mockupGlow} aria-hidden="true" />
      <div className="relative">
        <p className="text-xs font-bold uppercase tracking-[0.15em] text-bistro-champagne">
          Probá sin registrarte
        </p>
        <h2
          id="ejemplo-titulo"
          className="mt-2 font-bistro-heading text-2xl font-semibold text-white sm:text-3xl"
        >
          Ensalada de arroz y tomate
        </h2>
        <div
          role="group"
          aria-label="Elegí las porciones del ejemplo"
          className="mt-5 flex flex-wrap items-center justify-between gap-2"
        >
          <span className="text-sm font-bold">Porciones</span>
          <div className="flex gap-2">
            {options.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setServings(n)}
                aria-pressed={servings === n}
                aria-label={n + ' porciones'}
                className="min-h-11 min-w-12 cursor-pointer rounded-xl border border-white/40 px-3 font-bold text-white hover:border-bistro-champagne aria-pressed:border-bistro-champagne aria-pressed:bg-bistro-champagne aria-pressed:text-bistro-text-primary"
              >
                {n}
              </button>
            ))}
          </div>
        </div>
        <ExampleAmounts servings={servings} />
        <p className="mt-3 text-xs leading-relaxed text-bistro-cream">
          Datos ilustrativos · Cucharada de 15 ml y cucharadita de 5 ml.
        </p>
      </div>
    </section>
  );
}
