'use client';

import { Suspense } from 'react';
import RecipeSearchContent from '../search/RecipeSearchContent';

export default function QuickMealPage() {
  return (
    <Suspense
      fallback={
        <main
          className="min-h-screen bg-bistro-page p-6 text-bistro-text-secondary"
          aria-busy="true"
        >
          Cargando asistente de cocina…
        </main>
      }
    >
      <RecipeSearchContent quick />
    </Suspense>
  );
}
