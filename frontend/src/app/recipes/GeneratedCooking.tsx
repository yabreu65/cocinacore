'use client';

import type { ReactNode } from 'react';
import type { StructuredRecipeIngredient } from '@/components/recipe-view/types';
import { numberedCookingSteps } from '@/lib/cooking-session';
import CookingStepNavigator from './CookingStepNavigator';
import CookingTeacherPanel from './CookingTeacherPanel';

export default function GeneratedCooking({ historyId, preparation, ingredients, summary }: {
  historyId?: string;
  preparation: string;
  ingredients: StructuredRecipeIngredient[];
  summary?: ReactNode;
}) {
  const numbered = numberedCookingSteps(preparation);
  const text = preparation.trim();
  if (!text) return summary ?? null;
  const steps = numbered ?? [{ index: 1, title: 'Preparación', instruction: text }];
  return <CookingStepNavigator
    steps={steps}
    ingredients={ingredients.map(ingredient => ({
      name: ingredient.name,
      quantityLabel: ingredient.exact_quantity_text || (ingredient.quantity === null ? undefined :
        String(ingredient.quantity) + (ingredient.unit ? ' ' + ingredient.unit : '')),
    }))}
    summary={summary}
    renderStepHelp={numbered && historyId ? index => <div className="mt-4"><CookingTeacherPanel key={historyId + ':' + index} standalone={{ historyId, stepIndex: index }} /></div> : undefined}
  />;
}
