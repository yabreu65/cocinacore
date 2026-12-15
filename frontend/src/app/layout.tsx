import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import { AuthProvider } from '@/context/AuthContext';
import { Suspense } from 'react';
import HouseholdShell from './components/HouseholdShell';
import './globals.css';

const manrope = localFont({
  src: './fonts/manrope/Manrope-Variable.ttf',
  display: 'swap',
  weight: '200 800',
  variable: '--font-manrope',
  fallback: ['Arial', 'sans-serif'],
});

const fraunces = localFont({
  src: './fonts/fraunces/Fraunces-Variable.ttf',
  display: 'swap',
  weight: '100 900',
  variable: '--font-fraunces',
  fallback: ['Georgia', 'serif'],
});

export const metadata: Metadata = {
  title: 'CocinaCore | Tu cocina más organizada',
  manifest: '/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'CocinaCore', statusBarStyle: 'default' },
  icons: { apple: '/pwa/icon-180.png' },
  description:
    'Organizá recetas, ingredientes, menús y listas de compras con ayuda inteligente para cocinar en casa.',
};

export const viewport: Viewport = { themeColor: '#234638' };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" className={`${manrope.variable} ${fraunces.variable}`}>
      <body>
        <AuthProvider>
          <Suspense
            fallback={
              <div role="status" className="p-6 text-bistro-text-secondary">
                Cargando tu cocina…
              </div>
            }
          >
            <HouseholdShell>{children}</HouseholdShell>
          </Suspense>
        </AuthProvider>
      </body>
    </html>
  );
}
