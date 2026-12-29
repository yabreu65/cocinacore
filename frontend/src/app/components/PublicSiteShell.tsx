import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChefHat } from 'lucide-react';
import styles from './LandingPage.module.css';

type PublicPage = '/' | '/guia' | '/planes';
const navigation: { href: PublicPage; label: string }[] = [
  { href: '/', label: 'Inicio' },
  { href: '/guia', label: 'Guía' },
  { href: '/planes', label: 'Plan Hogar' },
];

export default function PublicSiteShell({
  current,
  children,
}: {
  current: PublicPage;
  children: ReactNode;
}) {
  return (
    <div className={styles.page}>
      <header className="border-b border-bistro-border bg-bistro-surface">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5 text-bistro-text-primary"
          >
            <span className="grid size-10 place-items-center rounded-xl bg-bistro-inverse text-bistro-champagne">
              <ChefHat aria-hidden="true" size={23} />
            </span>
            <span className="font-bistro-heading text-2xl font-semibold tracking-tight">
              CocinaCore
            </span>
          </Link>
          <nav
            aria-label="Navegación pública"
            className="order-3 flex w-full flex-wrap gap-2 sm:order-none sm:w-auto"
          >
            {navigation.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={current === item.href ? 'page' : undefined}
                className={
                  current === item.href
                    ? 'inline-flex min-h-11 items-center rounded-xl bg-bistro-surface-warm px-3 text-sm font-bold text-bistro-action-primary'
                    : 'inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-semibold text-bistro-text-secondary hover:bg-bistro-surface-warm'
                }
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-bistro-text-primary"
            >
              Ingresar
            </Link>
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center rounded-xl bg-bistro-action-primary px-3 text-sm font-bold text-bistro-action-primary-text sm:px-5"
            >
              Crear cuenta
            </Link>
          </div>
        </div>
      </header>
      {children}
      <footer className="mt-12 border-t border-white/15 bg-bistro-inverse px-4 py-8 text-bistro-cream sm:px-6">
        <div className="mx-auto flex max-w-[1200px] flex-col justify-between gap-5 md:flex-row md:items-center">
          <div>
            <p className="font-bistro-heading text-xl font-semibold text-white">CocinaCore</p>
            <p className="mt-1 text-sm">Tu cocina organizada, día a día.</p>
          </div>
          <nav
            aria-label="Enlaces del sitio"
            className="flex flex-wrap gap-x-5 gap-y-2 text-sm font-semibold"
          >
            {navigation
              .filter((item) => item.href !== '/')
              .map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="inline-flex min-h-11 items-center text-bistro-champagne hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            {[
              ['/privacy', 'Privacidad'],
              ['/terms', 'Términos'],
              ['/cookies', 'Cookies'],
            ].map(([href, label]) => (
              <Link
                key={href}
                href={href}
                className="inline-flex min-h-11 items-center text-bistro-champagne hover:text-white"
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
      </footer>
    </div>
  );
}
