import type { Metadata } from 'next';
import LandingPage from './components/LandingPage';

export const metadata: Metadata = {
  title: 'CocinaCore | Recetas, menús y compras para tu hogar',
  description:
    'Encontrá recetas con lo que tenés, planificá el menú familiar y estimá el costo por porción. Probá cómo cambian las cantidades y la lista de compras.',
};

export default function Page() {
  return <LandingPage />;
}
