'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Activity,
  LogOut,
  Menu,
  Building2,
  ChevronRight,
  Database,
  FileText,
  Flag,
  LayoutDashboard,
  Library,
  ShieldCheck,
  Upload,
  X,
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

const mobileTabs = [
  { href: '/owner', label: 'Resumen', icon: LayoutDashboard },
  { href: '/owner/global-books', label: 'Biblioteca', icon: Library },
  { href: '/owner/global-pdfs', label: 'PDF', icon: FileText },
  { href: '/owner/global-pdfs/upload', label: 'Cargar', icon: Upload },
  { href: '/owner/system-health', label: 'Estado', icon: Activity },
] as const;

export default function OwnerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [logoutError, setLogoutError] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const trigger = triggerRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const desktop = window.matchMedia('(min-width: 1024px)');
    const onResize = () => {
      if (desktop.matches) setMenuOpen(false);
    };
    desktop.addEventListener('change', onResize);
    dialogRef.current
      ?.querySelector<HTMLButtonElement>('[aria-label="Cerrar menú de administración"]')
      ?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;
      const controls = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]):not([tabindex="-1"]), a[href]'
        ) ?? []
      );
      if (controls.length === 0) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', onResize);
      document.body.style.overflow = previousOverflow;
      if (!desktop.matches) trigger?.focus();
    };
  }, [menuOpen]);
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
      setMenuOpen(false);
      router.replace('/login');
      router.refresh();
    } catch {
      setMenuOpen(false);
      setLogoutError(true);
    } finally {
      setLoggingOut(false);
    }
  };
  const current = navItems.find((item) => item.href === pathname);
  const currentTitle = current?.label ?? 'Administración';

  return (
    <main className="min-h-screen bg-bistro-page text-bistro-text-primary">
      <div
        inert={menuOpen || undefined}
        className="mx-auto flex w-full max-w-[1600px] gap-6 px-3 py-4 pb-[calc(6rem+env(safe-area-inset-bottom))] sm:px-6 lg:gap-8 lg:py-8"
      >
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
              <button
                ref={triggerRef}
                type="button"
                aria-label="Abrir menú de administración"
                aria-expanded={menuOpen}
                aria-controls={menuOpen ? 'mobile-owner-menu' : undefined}
                onClick={() => setMenuOpen(true)}
                className="flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-white/25 px-3 text-sm font-semibold text-bistro-cream focus-visible:outline-2 focus-visible:outline-bistro-champagne lg:hidden"
              >
                <Menu size={18} aria-hidden="true" />
                <span>Menú</span>
              </button>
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
      {menuOpen ? (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Menú de administración"
          className="fixed inset-0 z-50 lg:hidden"
        >
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            className="absolute inset-0 bg-black/45"
            onClick={() => setMenuOpen(false)}
          />
          <aside
            id="mobile-owner-menu"
            className="bistro-focus-dark absolute inset-y-0 left-0 flex w-[min(85vw,19rem)] flex-col overflow-y-auto overscroll-contain border-r border-white/15 bg-bistro-inverse p-5 pt-[max(1.25rem,env(safe-area-inset-top))] pb-[max(1.25rem,env(safe-area-inset-bottom))] text-bistro-cream shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bistro-heading text-xl font-bold text-bistro-champagne">
                  CocinaCore
                </p>
                <p className="text-xs text-bistro-cream/75">Administración</p>
              </div>
              <button
                type="button"
                aria-label="Cerrar menú de administración"
                onClick={() => setMenuOpen(false)}
                className="grid size-11 shrink-0 place-items-center rounded-xl text-bistro-cream hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-bistro-champagne"
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <nav aria-label="Administración móvil" className="grid gap-1">
              {navItems.map((item) => {
                const active = item.href === pathname;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-11 min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-bistro-champagne ${active ? 'bg-bistro-champagne text-bistro-text-primary' : 'text-bistro-cream hover:bg-white/10 hover:text-white'}`}
                  >
                    <span className="shrink-0" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="min-w-0 flex-1">{item.label}</span>
                    {item.pending ? (
                      <span
                        className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[10px] ${active ? 'border-current' : 'border-white/20 text-bistro-cream'}`}
                      >
                        Pendiente
                      </span>
                    ) : null}
                  </Link>
                );
              })}
            </nav>
            <button
              type="button"
              onClick={() => void logout()}
              disabled={loggingOut}
              className="mt-auto flex min-h-11 items-center gap-2 rounded-xl border border-white/20 px-3 py-2 text-left text-sm font-semibold text-bistro-cream hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-bistro-champagne"
            >
              <LogOut size={16} aria-hidden="true" /> Cerrar sesión
            </button>
          </aside>
        </div>
      ) : null}
      <nav
        aria-label="Navegación rápida de administración"
        inert={menuOpen || undefined}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-white/15 bg-bistro-inverse pb-[env(safe-area-inset-bottom)] text-bistro-cream shadow-[0_-8px_24px_rgba(22,17,13,0.08)] lg:hidden"
      >
        <div className="grid grid-cols-5 gap-0.5 px-1 pt-1">
          {mobileTabs.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 text-[10px] font-semibold sm:text-[11px] focus-visible:outline-2 focus-visible:outline-bistro-champagne ${active ? 'bg-bistro-champagne text-bistro-text-primary' : 'text-bistro-cream hover:bg-white/10 hover:text-white'}`}
              >
                <Icon className="size-5" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </main>
  );
}
