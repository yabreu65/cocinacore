'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  LogOut,
  Menu,
  Building2,
  ChevronDown,
  ChevronRight,
  Database,
  FileText,
  Flag,
  LayoutDashboard,
  Library,
  ShieldCheck,
  Upload,
} from 'lucide-react';

type OwnerNavItem = {
  href: string;
  label: string;
  icon: ReactNode;
  pending?: boolean;
};

const navItems: OwnerNavItem[] = [
  { href: '/owner', label: 'Resumen', icon: <LayoutDashboard size={18} /> },
  { href: '/owner/global-books', label: 'Biblioteca global', icon: <Library size={18} /> },
  { href: '/owner/global-pdfs', label: 'Documentos PDF', icon: <FileText size={18} /> },
  { href: '/owner/global-pdfs/upload', label: 'Cargar PDF', icon: <Upload size={18} /> },
  { href: '/owner/system-health', label: 'Estado del sistema', icon: <Activity size={18} /> },
  { href: '/owner/indexing', label: 'Indexación', icon: <Database size={18} />, pending: true },
  {
    href: '/owner/premium-moderation',
    label: 'Moderación Premium',
    icon: <Flag size={18} />,
    pending: true,
  },
  { href: '/owner/tenants', label: 'Hogares', icon: <Building2 size={18} />, pending: true },
];

export default function OwnerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [logoutError, setLogoutError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const mobileMenuRef = useRef<HTMLDetailsElement>(null);
  const closeMobileMenu = () => {
    if (mobileMenuRef.current) mobileMenuRef.current.open = false;
  };
  const logout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    setLogoutError(false);
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error('logout_failed');
      router.replace('/login');
      router.refresh();
    } catch {
      setLogoutError(true);
    } finally {
      setLoggingOut(false);
    }
  };
  const current = navItems.find((item) => item.href === pathname);
  const currentTitle = current?.label ?? 'Administración';

  return (
    <main className="min-h-screen bg-bistro-page text-bistro-text-primary">
      <div className="mx-auto flex w-full max-w-[1600px] gap-6 px-3 py-4 sm:px-6 lg:gap-8 lg:py-8">
        <aside className="sticky top-6 hidden h-[calc(100vh-3rem)] w-[252px] shrink-0 flex-col overflow-y-auto rounded-[28px] bg-bistro-inverse px-4 py-6 text-white shadow-lg lg:flex">
          <div className="flex items-center gap-3 px-3">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-white/10 text-bistro-champagne">
              <ShieldCheck size={23} aria-hidden="true" />
            </span>
            <div>
              <p className="font-bistro-heading text-xl font-semibold leading-tight">CocinaCore</p>
              <p className="text-xs text-bistro-cream/75">Administración</p>
            </div>
          </div>
          <div className="my-6 h-px bg-white/15" />
          <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-bistro-cream/65">
            Herramientas
          </p>
          <nav aria-label="Administración" className="space-y-1">
            {navItems.map((item, index) => {
              const active = item.href === pathname;
              return (
                <div key={item.href}>
                  {index === 5 ? (
                    <p className="mt-5 px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-bistro-cream/65">
                      En preparación
                    </p>
                  ) : null}
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={
                      'group flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-colors ' +
                      (active
                        ? 'bg-bistro-action-primary text-white shadow-sm'
                        : 'text-bistro-cream hover:bg-white/10 hover:text-white')
                    }
                  >
                    <span className="shrink-0" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="min-w-0 flex-1 font-medium">{item.label}</span>
                    {item.pending ? (
                      <span className="rounded-md border border-white/20 px-1.5 py-0.5 text-[10px] text-bistro-cream">
                        Pendiente
                      </span>
                    ) : active ? (
                      <ChevronRight size={15} aria-hidden="true" />
                    ) : null}
                  </Link>
                </div>
              );
            })}
          </nav>
          <button
            type="button"
            onClick={() => void logout()}
            disabled={loggingOut}
            className="mt-auto flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-3 py-2 text-sm font-semibold text-bistro-cream hover:bg-white/10"
          >
            <LogOut size={16} aria-hidden="true" /> Cerrar sesión
          </button>
        </aside>

        <section className="min-w-0 flex-1">
          <header className="sticky top-0 z-30 mb-4 rounded-2xl border border-bistro-border bg-bistro-inverse px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))] text-white shadow-sm lg:static lg:mb-7 lg:rounded-[26px] lg:bg-white lg:px-7 lg:py-5 lg:text-bistro-text-primary">
            <div className="flex items-center justify-between gap-2 lg:gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-bistro-champagne lg:font-bold lg:uppercase lg:tracking-[0.14em] lg:text-bistro-action-secondary">
                  CocinaCore · Administración
                </p>
                <h1 className="mt-0.5 font-bistro-heading text-lg font-semibold leading-tight lg:mt-2 lg:text-3xl">
                  {currentTitle}
                </h1>
              </div>
              <details
                ref={mobileMenuRef}
                className="group shrink-0 lg:hidden"
                onKeyDown={(event) => {
                  if (event.key !== 'Escape') return;
                  closeMobileMenu();
                  mobileMenuRef.current?.querySelector('summary')?.focus();
                }}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) closeMobileMenu();
                }}
              >
                <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-white/25 px-3 text-sm font-semibold marker:hidden [&::-webkit-details-marker]:hidden">
                  <Menu size={18} aria-hidden="true" />
                  <span>Menú</span>
                  <ChevronDown
                    size={16}
                    aria-hidden="true"
                    className="transition-transform group-open:rotate-180"
                  />
                </summary>
                <div className="absolute inset-x-0 top-full mt-2 max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain rounded-2xl border border-bistro-border bg-white p-2 text-bistro-text-primary shadow-lg">
                  <nav aria-label="Administración móvil" className="grid gap-1 sm:grid-cols-2">
                    {navItems.map((item) => {
                      const active = item.href === pathname;
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          onClick={closeMobileMenu}
                          aria-current={active ? 'page' : undefined}
                          className={
                            'flex min-h-12 min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold ' +
                            (active
                              ? 'bg-bistro-action-primary text-white'
                              : 'bg-bistro-page text-bistro-text-primary hover:bg-bistro-surface-warm')
                          }
                        >
                          <span className="shrink-0" aria-hidden="true">
                            {item.icon}
                          </span>
                          <span className="min-w-0">
                            {item.label}
                            {item.pending ? ' · Pendiente' : ''}
                          </span>
                        </Link>
                      );
                    })}
                  </nav>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    disabled={loggingOut}
                    className="mt-2 flex min-h-11 w-full items-center gap-2 rounded-xl border border-bistro-border px-3 text-sm font-semibold text-bistro-text-secondary"
                  >
                    <LogOut size={16} aria-hidden="true" /> Cerrar sesión
                  </button>
                </div>
              </details>
            </div>
          </header>
          {logoutError && (
            <p role="alert" className="mb-3 text-sm text-bistro-danger">
              No se pudo cerrar la sesión. Volvé a intentar.
            </p>
          )}
          {children}
        </section>
      </div>
    </main>
  );
}
