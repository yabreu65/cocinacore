import type { Metadata } from 'next';
import LandingPage from './components/LandingPage';

export const metadata: Metadata = {
  title: 'CocinaCore | Recetas, menús y compras para tu hogar',
  description: 'Organizá recetas, despensa, menús y compras. Conocé las medidas inteligentes y el modo cocina de CocinaCore.',
};

export default function Page() {
  return <LandingPage />;
}
