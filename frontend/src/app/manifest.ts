import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/app',
    name: 'CocinaCore Bistró',
    short_name: 'CocinaCore',
    description: 'Tu cocina, recetas, despensa y compras en un solo lugar.',
    start_url: '/app',
    scope: '/',
    display: 'standalone',
    lang: 'es',
    background_color: '#faf6f1',
    theme_color: '#234638',
    icons: [
      { src: '/pwa/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    ],
  };
}
