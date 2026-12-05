import { describe, expect, it } from 'vitest';
import { generateOpenAIResponse } from './openai-generation';
import { getOpenAIApiKey } from './openai-config';
import { buildGeneratedRecipeInstructions, generatedRecipeResponseJsonSchema, parseGeneratedRecipeResponse } from '@/lib/recipes/generated-recipe-contract';
import { buildStructuredMealPlanInstructions, structuredMealPlanResponseJsonSchema, parseStructuredMealPlanResponse, hasRestrictedMealPlanContent } from '@/lib/meal-planner/structured-plan';
import { OpenAICookingTeacherProvider } from '@/lib/cooking-teacher';

function contextWithUnknownQuantity() {
  return {
    authorization: {
      verified: true as const,
      tenantScoped: true as const,
      writes: 'none' as const,
    },
    session: {
      id: 'session-1',
      status: 'active' as const,
      currentStep: 1,
      totalSteps: 1,
      mealType: 'lunch' as const,
      dayIndex: 1,
    },
    recipe: {
      recipeId: 'recipe-1',
      versionId: 'version-1',
      versionNumber: 1,
      title: 'Test',
      servings: 2,
    },
    operationalStep: { index: 1, title: 'Paso', instruction: 'Cocinar.' },
    pedagogicalBoundary: {
      derivedStagesAllowed: true as const,
      doNotAdvanceOperationalProgress: true as const,
      source: 'operational_step' as const,
    },
    ingredients: [
      {
        name: 'agua',
        quantity: null,
        unit: null,
        quantityStatus: 'unknown' as const,
        inventory: {
          status: 'unknown' as const,
          quantity: null,
          unit: null,
          quantityStatus: 'unknown' as const,
        },
      },
    ],
    restrictions: {
      status: 'clear' as const,
      allergies: [],
      avoids: [],
      reasons: [],
      evidence: 'supported' as const,
    },
    knowledgeReferences: [],
    limitations: [],
  };
}


// Never calls a paid API in the ordinary regression suite.
describe.runIf(process.env.CC_OPENAI_LIVE_TEST === '1')('Opt-in OpenAI live culinary contracts', () => {
  it('returns a valid recipe for two people', async () => {
    expect(Boolean(getOpenAIApiKey())).toBe(true);
    const result = await generateOpenAIResponse({
      model: 'gpt-6-luna',
      prompt: ['Prepara arroz con tomate y huevo para dos personas. Sin maní.', buildGeneratedRecipeInstructions(2),
        JSON.stringify(generatedRecipeResponseJsonSchema)].join('\n'),
      max_output_tokens: 4096, format: { type: 'json_object' },
    });
    const parsed = parseGeneratedRecipeResponse(result.text, 2);
    if (!parsed.success) throw new Error('Recipe contract failed: ' + parsed.reason);
    expect(parsed.value.servings).toBe(2);
    expect(parsed.value.ingredients.length).toBeGreaterThan(1);
    expect(parsed.value.recipe).not.toMatch(/maní|cacahuete|cacahuate/i);
    console.log(JSON.stringify({ live: 'recipe', status: 'PASS', ingredients: parsed.value.ingredients.length, usage: result.usage }));
  }, 70000);
  it('returns seven complete days and respects explicit exclusions', async () => {
    const result = await generateOpenAIResponse({
      model: 'gpt-6-luna',
      prompt: ['Menú casero económico en español para dos personas. Excluye maní y sus derivados. Usa alimentos comunes.',
        buildStructuredMealPlanInstructions('week', 2), JSON.stringify(structuredMealPlanResponseJsonSchema)].join('\n'),
      max_output_tokens: 8192, timeoutMs: 60000, format: { type: 'json_object' },
    });
    const parsed = parseStructuredMealPlanResponse(result.text, 'week');
    if (!parsed.success) throw new Error('Meal plan contract failed: ' + parsed.reason);
    expect(parsed.plan.days).toHaveLength(7);
    expect(parsed.plan.days.every(day => day.meals.length === 3)).toBe(true);
    expect(hasRestrictedMealPlanContent(parsed.plan, ['maní'])).toBe(false);
    console.log(JSON.stringify({ live: 'week', status: 'PASS', meals: 21, usage: result.usage }));
  }, 70000);
  it('returns a read-only tutor explanation', async () => {
    const result = await new OpenAICookingTeacherProvider().answer({
      context: contextWithUnknownQuantity(),
      question: '¿Qué señal visual me indica que el agua está hirviendo?',
      ragContext: '', citations: [],
    });
    expect(result.kind).toBe('explanation');
    expect(result.sessionMutation).toBe('none');
    expect(result.citations).toEqual([]);
    console.log(JSON.stringify({ live: 'tutor', status: 'PASS', sessionMutation: result.sessionMutation }));
  }, 20000);
});
