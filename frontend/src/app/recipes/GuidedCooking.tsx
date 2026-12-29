'use client';

import { cookingQuantityLabel } from '@/lib/cooking-quantity-display';
import type { CookingIntentPreview } from '@/lib/cooking-intent-preview';
import CookingStepNavigator from './CookingStepNavigator';
import CookingTeacherPanel from './CookingTeacherPanel';

export default function GuidedCooking({ preview }: { preview: CookingIntentPreview }) {
  if (preview.source !== 'saved_recipe' || preview.status === 'blocked' ||
      preview.restrictions.status !== 'clear' || !preview.steps.length) return null;
  const originalPortions = preview.portions.original === preview.portions.requested;
  return <CookingStepNavigator
    steps={preview.steps}
    ingredients={preview.ingredients.map(ingredient => ({
      name: ingredient.name,
      quantityLabel: ingredient.declaredPortions !== undefined
        ? cookingQuantityLabel(ingredient.declaredPortions, 'porción')
        : ingredient.requiredQuantity === null ? 'Cantidad por revisar'
          : cookingQuantityLabel(ingredient.requiredQuantity, ingredient.requiredUnit),
    }))}
    renderStepHelp={index => originalPortions ?
      <div className="mt-4"><CookingTeacherPanel key={preview.recipeVersion.versionId + ':' + index} standalone={{ ...preview.recipeVersion, stepIndex: index }} /></div> :
      <p className="mt-3 text-sm text-bistro-text-secondary">El tutor contextual está disponible con las porciones originales de la receta.</p>}
  />;
}
