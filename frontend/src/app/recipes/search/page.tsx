'use client';

import { Suspense } from 'react';
import RecipeSearchContent from './RecipeSearchContent';

export default function RecipeSearchPage() {
  return (
    <Suspense
      fallback={
        <main
          className="min-h-screen bg-bistro-page p-6 text-bistro-text-secondary"
          aria-busy="true"
        >
          Cargando asistente de recetas…
        </main>
      }
    >
      <RecipeSearchContent />
    </Suspense>
  );
}
