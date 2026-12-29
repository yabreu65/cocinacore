'use client';

import Link from 'next/link';
import { Clock, ChevronRight, PartyPopper } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { safeFetch } from '@/lib/api';
import { GuideWelcome } from './guia/welcome';
import { isFirstHouseholdVisit } from './dashboard-start';
import { serializeTodayHandoff } from '@/lib/recipes/today-handoff';
import TodayRecommendations, {
  suggestedTodaySlot,
  type TodayOptionIntent,
} from './today-recommendations';
import MealPlanCoverageCard from './meal-plan-coverage-card';
import WastePreventionCard from './waste-prevention-card';
import { DashboardDailySnapshot } from './dashboard-daily-snapshot';
import {
  DashboardFirstRunActions,
  DashboardQuickActions,
} from './dashboard-home-setup';

type DashboardData = {
  userId: string | null;
  fullName: string;
  onboardingCompleted: boolean;
  tenantId: string | null;
  tenantType: 'home' | 'professional';
  trialEndsAt: string | null;
  inventory: Array<{ id: string; name: string; quantity: string | null }>;
  hasSavedRecipes: boolean;
  recentRecipes: Array<{
    id: string;
    title: string;
    createdAt: string;
    feedback: 'accepted' | 'discarded' | null;
  }>;
  pdfCount: number;
  latestPdfs: unknown[];
  tenantBooks: Array<{ id: string; title: string }>;
  culinaryProfile: {
    level: string | null;
    identity: string[];
    preferred: string[];
    avoid: string[];
    goals: string[];
  };
  activity: string[];
};

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showInsights, setShowInsights] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const result = await safeFetch<DashboardData>('/api/dashboard', {
          credentials: 'same-origin',
        });
        if (!result.ok) throw new Error(result.error);
        setData(result.data);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Error desconocido.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [loadAttempt]);

  const firstVisit = isFirstHouseholdVisit(data);

  const handleChooseTodayOption = (option: TodayOptionIntent) => {
    router.push(serializeTodayHandoff(option));
  };

  return (
    <main className="min-w-0 flex-1 px-4 py-6 md:px-6">
      <section className="mx-auto w-full max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-3 py-2">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-bistro-action-secondary">
              Tu cocina, hoy
            </p>
            <h1 className="mt-1 break-words font-bistro-heading text-3xl font-semibold text-bistro-text-primary">
              Hola, {data?.fullName || 'bienvenido'}
            </h1>
            <p className="mt-1 text-sm text-bistro-text-secondary">
              Organizá tu cocina a tu ritmo.
            </p>
          </div>
          {data && !firstVisit && <Link
            href="/recipes/search"
            className="inline-flex min-h-11 items-center rounded-xl border border-bistro-border bg-white px-3 py-2 text-sm font-semibold text-bistro-action-primary"
          >
            Cocinar ahora
          </Link>}
        </header>
        {loading ? (
          <p
            role="status"
            className="mt-4 rounded-xl bg-white p-4 text-sm text-bistro-text-secondary"
          >
            Cargando los datos de tu cocina…
          </p>
        ) : null}
        {error ? (
          <div role="alert" className="mt-4 rounded-xl border border-bistro-danger/30 bg-bistro-danger/10 px-3 py-2 text-sm text-bistro-danger">
            <p>{error}</p>
            <button type="button" className="min-h-11 font-semibold underline" onClick={() => setLoadAttempt(value => value + 1)}>Volver a intentar</button>
          </div>
        ) : null}

        {firstVisit ? <DashboardFirstRunActions /> : data ? <>
        <Link href="/app/guia" className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-bistro-border bg-white px-3 text-sm font-semibold text-bistro-action-primary">
          Guía para empezar <ChevronRight size={18} aria-hidden />
        </Link>
        {data && data.tenantType === 'professional' && data.userId && data.tenantId && (
          <GuideWelcome key={data.userId + ':' + data.tenantId} userId={data.userId} tenantId={data.tenantId} />
        )}
        {data && <Link href="/recipes/quick" className="mt-3 flex min-h-16 items-center gap-3 rounded-2xl bg-bistro-inverse px-4 py-3 text-white">
          <Clock size={25} className="shrink-0" aria-hidden/>
          <span className="min-w-0 flex-1"><strong className="block">¿Poco tiempo para cocinar?</strong><span className="text-sm text-bistro-cream">Encuentra una comida en 10, 15, 20 o 30 min</span></span>
          <ChevronRight size={20} aria-hidden/>
        </Link>}
        {data && <Link href="/recipes/events" className="mt-3 flex min-h-16 items-center gap-3 rounded-2xl border border-bistro-border bg-white px-4 py-3 text-bistro-action-primary">
          <PartyPopper size={25} className="shrink-0" aria-hidden/>
          <span className="min-w-0 flex-1"><strong className="block">¿Tenés una reunión?</strong><span className="text-sm text-bistro-text-secondary">Armá el menú y la lista de compras</span></span>
          <ChevronRight size={20} aria-hidden/>
        </Link>}
        {data && (
          <TodayRecommendations
            initialSlot={suggestedTodaySlot(new Date().getHours())}
            onChoose={handleChooseTodayOption}
          />
        )}
        <nav aria-label="Accesos de cocina" className={data.tenantType === 'home' ? "mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5" : "mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4"}>
          {[
            { href: '/recipes/inventory', title: 'Mi despensa', description: 'Ver lo que tengo' },
            ...(data.tenantType === 'home' ? [{ href: '/recipes', title: 'Mi recetario', description: 'Ver recetas guardadas' }] : []),
            {
              href: '/recipes/search?source=books',
              title: 'Recetas de libros',
              description: 'Consultar mi biblioteca',
            },
            { href: '/meal-planner', title: 'Mi menú', description: 'Ver planificación' },
            { href: '/shopping-list', title: 'Compras', description: 'Ver lista pendiente' },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="flex min-h-14 flex-col justify-center rounded-xl border border-bistro-border bg-white px-3 py-2 hover:bg-bistro-surface-warm"
            >
              <span className="text-sm font-bold text-bistro-action-primary">{item.title}</span>
              <span className="text-xs text-bistro-text-secondary">{item.description}</span>
            </Link>
          ))}
        </nav>

        {data && (data.onboardingCompleted || data.inventory.length > 0 || data.hasSavedRecipes) ? (
          <DashboardDailySnapshot />
        ) : null}


        {data?.onboardingCompleted && data.inventory.length > 0 ? (
          <div className="mt-8">
            <h2 className="text-xl font-semibold text-bistro-text-primary">Tu cocina en marcha</h2>
            <p className="mt-1 text-sm text-bistro-text-secondary">
              Ideas, planificación y aprovechamiento a partir de tus datos.
            </p>
            <div className="mt-6">
              <button
                type="button"
                aria-expanded={showInsights}
                aria-controls="household-insights"
                onClick={() => setShowInsights((previous) => !previous)}
                className="min-h-11 rounded-xl border border-bistro-action-secondary px-4 py-2 text-sm font-semibold text-bistro-action-secondary hover:bg-bistro-surface-warm"
              >
                {showInsights ? 'Ocultar análisis de mi cocina' : 'Ver análisis de mi cocina'}
              </button>
              {showInsights ? (
                <div id="household-insights">
                  <MealPlanCoverageCard />
                  <WastePreventionCard />
                </div>
              ) : null}
            </div>
          </div>
        ) : null}

        {data?.tenantType === 'professional' ? <DashboardQuickActions /> : null}

        {data &&
        (data.onboardingCompleted || data.inventory.length > 0 || data.recentRecipes.length > 0) ? (
          <div className="mt-6 grid gap-4 md:grid-cols-2">
            <div className="rounded-2xl border border-bistro-border bg-white/80 p-4">
              <h2 className="font-semibold text-bistro-text-primary">Inventario reciente</h2>
              <ul className="mt-2 grid gap-1 text-sm">
                {data.inventory.length > 0 ? (
                  data.inventory.map((item) => (
                    <li key={item.id} className="text-bistro-text-secondary">
                      {item.name} {item.quantity ? `— ${item.quantity}` : ''}
                    </li>
                  ))
                ) : (
                  <li className="text-bistro-text-secondary">Sin ingredientes todavía.</li>
                )}
              </ul>
              <Link
                href="/recipes/inventory"
                className="mt-3 inline-block text-sm font-semibold text-bistro-action-primary"
              >
                Ver inventario
              </Link>
            </div>

            <div className="rounded-2xl border border-bistro-border bg-white/80 p-4">
              <h2 className="font-semibold text-bistro-text-primary">
                Ideas generadas recientemente
              </h2>
              <ul className="mt-2 grid gap-1 text-sm">
                {data.recentRecipes.length > 0 ? (
                  data.recentRecipes.map((recipe) => (
                    <li key={recipe.id} className="text-bistro-text-secondary">
                      {recipe.title}
                    </li>
                  ))
                ) : (
                  <li className="text-bistro-text-secondary">Sin recetas generadas.</li>
                )}
              </ul>
              <Link
                href={data.recentRecipes.length > 0 ? '/recipes/history' : '/recipes/search'}
                className="mt-3 inline-block text-sm font-semibold text-bistro-action-primary"
              >
                {data.recentRecipes.length > 0 ? 'Ver historial e importar' : 'Buscar una receta'}
              </Link>
            </div>
          </div>
        ) : null}
        </> : null}
      </section>
    </main>
  );
}
