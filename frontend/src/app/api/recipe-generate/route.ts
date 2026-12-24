import { getLeftover } from '@/lib/db/repositories/leftoversRepository';
import { leftoverRecipeAllowed, usesConfirmedLeftover } from '@/lib/leftovers/recipe-context';
import type { Leftover } from '@/lib/leftovers/leftover-draft';
import { getEmbeddingApiKey } from '@/lib/ai/embedding-config';
import { todaySlotForMealType } from '@/lib/recipes/today-handoff';
import { profileAllergyContext, readHardRestrictionList } from '@/lib/profile/culinary-profile-contract';
import { normalizeIngredientName, assessIngredientRestrictions } from '@/lib/recipes/structured-ingredients';
import { buildGeneratedRecipeInstructions, generatedRecipeResponseJsonSchema, quickRecipeResponseJsonSchema, parseGeneratedRecipeResponse } from '@/lib/recipes/generated-recipe-contract';
import { quickIngredientsToCheck } from '@/lib/recipes/quick-meals';
import { hasExcessiveStepQuantity, hasUndeclaredCommonIngredient, matchesPlannedIngredients } from '@/lib/recipes/planned-recipe-coherence';
import { NextRequest, NextResponse } from 'next/server';
import { serverLogger } from '@/lib/serverLogger';
import { extractGeminiTextResponse } from '@/services/apiDtos';
import { getGeminiApiKey, getGeminiBaseUrl, getGeminiModel } from '@/lib/ai/gemini-config';
import { getOpenAIModel } from '@/lib/ai/openai-config';
import { generateOpenAIResponse } from '@/lib/ai/openai-generation';
import { AiSpendDeniedError } from '@/lib/ai/spend-control';
import { buildAiSpendContext, aiSpendDeniedResponse } from '@/lib/ai/spend-context';
import {
  buildRecipeCacheKey,
  getCachedRecipe,
  hashRecipeContext,
  setCachedRecipe,
  type RecipeCacheKeyInput,
} from '@/lib/cache/recipe-cache';
import {
  validateStructuredIngredients,
  type StructuredRecipeIngredient,
} from '@/lib/recipes/structured-ingredients';
import { validateRequest, RecipeGenerateSchema, type RecipeGenerateBody } from '@/lib/validation';
import { checkRateLimit } from '@/lib/rate-limit';
import { requireUser } from '@/lib/auth/server';
import type { AuthUser } from '@/lib/auth/types';
import { loadPersistedRecipeContext } from '@/lib/recipes/persisted-context';
import { retrieveServerRagContext } from '@/lib/recipes/server-rag-context';
import { createRecipeHistory } from '@/lib/db/repositories/recipeRepository';
import type { Citation } from '@/services/types';
import { getRetryAfterSeconds, getTrustedClientIdentity } from '@/lib/rate-limit-identity';
import {
  hashCapabilityPayload,
  resolveMealPlanWarmupCapability,
} from '@/lib/auth/internal-capability';

const AI_REQUEST_TIMEOUT_MS = 60_000;
const RECIPE_PROMPT_CONTEXT_VERSION = 'recipe-structured-v10';

type RequestProfile = NonNullable<RecipeGenerateBody['culinaryProfile']>;

interface RecipeProfileFields {
  identity: string[];
  preferred: string[];
  avoid: string[];
  goals: string[];
  level: string;
  allergies: string[];
}

function normalizeRequestValues(values: readonly string[] | undefined, maxItems: number): string[] {
  return (values ?? [])
    .map((value) => value.trim())
    .filter(Boolean)
    .slice(0, maxItems);
}

function buildRequestProfile(profile: RequestProfile | undefined): RecipeProfileFields {
  return {
    identity: normalizeRequestValues(profile?.identity, 6),
    preferred: normalizeRequestValues(profile?.preferred, 10),
    avoid: normalizeRequestValues(profile?.avoid, 10),
    goals: normalizeRequestValues(profile?.goals, 10),
    level: profile?.level?.trim() || 'No especificado',
    allergies: [],
  };
}

function formatRequestProfile(profile: RecipeProfileFields): string {
  return [
    `- Identidad de cocina: ${profile.identity.join(', ') || 'No especificado'}`,
    `- Preferencias: ${profile.preferred.join(', ') || 'No especificado'}`,
    `- Objetivos: ${profile.goals.join(', ') || 'No especificado'}`,
    `- Restricciones/evitar: ${profile.avoid.join(', ') || 'No especificado'}`,
    `- Nivel culinario: ${profile.level}`,
  ].join('\n');
}

interface CanonicalRecipeResult {
  recipe: string;
  preparation?: string;
  estimatedTotalMinutes?: number;
  title: string;
  provider: 'gemini' | 'openai';
  model?: string;
  mode: 'free' | 'rag';
  structuredIngredients: StructuredRecipeIngredient[];
}

// Only fixed, non-sensitive diagnostic codes reach the server log.
class RecipeGenerationFailure extends Error {
  constructor(readonly code: string, readonly upstreamStatus?: number) {
    super('Recipe generation failed');
    this.name = 'RecipeGenerationFailure';
  }
}

function restrictionRejection(
  result: Pick<CanonicalRecipeResult, 'title' | 'recipe' | 'preparation' | 'structuredIngredients'>,
  restrictions: readonly string[],
  requestId: string
): NextResponse | null {
  const rows = assessIngredientRestrictions(result.structuredIngredients.map(i => i.name), restrictions);
  const prose = assessIngredientRestrictions([[result.title, result.recipe, result.preparation ?? ''].join('\n')], restrictions);
  if (rows.status === 'clear' && prose.status === 'clear') return null;
  const conflict = rows.status === 'conflict' || prose.status === 'conflict';
  const code = conflict ? 'RECIPE_RESTRICTION_CONFLICT' : 'RECIPE_RESTRICTION_REVIEW';
  serverLogger.info('recipe_generate.restriction_rejected', { requestId, code });
  return NextResponse.json({
    error: conflict
      ? 'La propuesta contiene un ingrediente incompatible con tus restricciones. Solicita otra receta.'
      : 'No se pudo confirmar la composición de un ingrediente. Solicita una alternativa de composición identificable.',
    code,
  }, { status: 422 });
}

function availabilityRejection(result: Pick<CanonicalRecipeResult, 'structuredIngredients'>, allowed: readonly string[], requestId: string): NextResponse | null {
  const names = new Set(allowed.map(normalizeIngredientName));
  if (result.structuredIngredients.every(ingredient => names.has(normalizeIngredientName(ingredient.name)))) return null;
  serverLogger.info('recipe_generate.availability_rejected', { requestId, code: 'RECIPE_UNAVAILABLE_INGREDIENT' });
  return NextResponse.json({
    error: 'La propuesta añadió ingredientes que no confirmaste. Generá otra receta o añadí los ingredientes que tengas disponibles.',
    code: 'RECIPE_UNAVAILABLE_INGREDIENT',
  }, { status: 422 });
}

function coherenceRejection(
  result: Pick<CanonicalRecipeResult, 'preparation' | 'structuredIngredients'>,
  planned: RecipeGenerateBody['plannedIngredients'],
  requestId: string,
): NextResponse | null {
  const mismatch = planned && !matchesPlannedIngredients(planned, result.structuredIngredients);
  const invalidSteps = !result.preparation || hasUndeclaredCommonIngredient(result.preparation, result.structuredIngredients) ||
    hasExcessiveStepQuantity(result.preparation, result.structuredIngredients);
  if (!mismatch && !invalidSteps) return null;
  const code = mismatch ? 'RECIPE_PLAN_INGREDIENT_MISMATCH' : 'RECIPE_PREPARATION_MISMATCH';
  serverLogger.info('recipe_generate.coherence_rejected', { requestId, code });
  return NextResponse.json({
    error: mismatch
      ? 'La preparación no coincide con los ingredientes y cantidades del menú. Volvé a solicitarla.'
      : 'La preparación no coincide con los ingredientes declarados. Volvé a solicitarla.',
    code,
  }, { status: 422 });
}

async function requestGeminiRecipe(
  url: string,
  prompt: string,
  clientSignal: AbortSignal,
  quick = false
): Promise<string> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  clientSignal.addEventListener('abort', abort, { once: true });
  if (clientSignal.aborted) abort();
  const timeoutId = setTimeout(abort, AI_REQUEST_TIMEOUT_MS);
  let onAbort: (() => void) | undefined;
  try {
    const aborted = new Promise<never>((_, reject) => {
      onAbort = () => reject(new RecipeGenerationFailure('provider_aborted'));
      if (controller.signal.aborted) onAbort();
      else controller.signal.addEventListener('abort', onAbort, { once: true });
    });
    const request = async () => {
      if (controller.signal.aborted) throw new RecipeGenerationFailure('provider_aborted');
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', responseJsonSchema: quick ? quickRecipeResponseJsonSchema : generatedRecipeResponseJsonSchema } }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) throw new RecipeGenerationFailure('provider_aborted');
      if (!response.ok) throw new RecipeGenerationFailure('provider_http_error', response.status);
      const payload: unknown = await response.json();
      const recipe = extractGeminiTextResponse(payload);
      if (!recipe) throw new RecipeGenerationFailure('provider_text_missing');
      return recipe;
    };
    return await Promise.race([request(), aborted]);
  } finally {
    clearTimeout(timeoutId);
    clientSignal.removeEventListener('abort', abort);
    if (onAbort) controller.signal.removeEventListener('abort', onAbort);
  }
}

class RecipeProfileChangedError extends Error {}

async function persistAuthenticatedRecipeHistory({
  user,
  result,
  requestedIngredients,
  requestedMealType,
  peopleCount,
  persistedContext,
  profileFields,
  ragContext,
  libraryScope,
}: {
  user: AuthUser | null;
  result: CanonicalRecipeResult;
  requestedIngredients: string[];
  requestedMealType: string;
  peopleCount: number;
  persistedContext: Awaited<ReturnType<typeof loadPersistedRecipeContext>> | null;
  profileFields: RecipeProfileFields;
  ragContext: { citations: Citation[]; ragContextUsed: boolean };
  libraryScope?: RecipeGenerateBody['libraryScope'];
}): Promise<string | null> {
  if (!user?.tenant) return null;
  const slot = todaySlotForMealType(requestedMealType);

  const history = await createRecipeHistory({
    tenantId: user.tenant.tenantId,
    userId: user.id,
    source: result.provider,
    recipeTitle: result.title,
    recipePayload: {
      full_recipe: result.recipe,
      ...(result.preparation !== undefined ? { preparation: result.preparation } : {}),
      recipeReviewRequired: true,
      ...(result.estimatedTotalMinutes !== undefined ? {estimatedTotalMinutes: result.estimatedTotalMinutes} : {}),
      title: result.title,
      provider: result.provider,
      model: result.model,
      mode: result.mode,
      structuredIngredients: result.structuredIngredients,
      requestedIngredients,
      ...(slot ? { slot } : {}),
      peopleCount,
      ragContextUsed: ragContext.ragContextUsed,
      sources: ragContext.citations,
      ...(result.mode === 'rag' ? { libraryScope: libraryScope ?? {kind:'all'} } : {}),
    },
    expectedHardRestrictions: [...new Set([...profileFields.allergies, ...profileFields.avoid])],
    restrictionsSnapshot: {
      identity: persistedContext?.profile?.identity ?? [],
      preferred: persistedContext?.profile?.preferred ?? [],
      avoid: profileFields.avoid,
      allergies: profileFields.allergies,
      goals: persistedContext?.profile?.goals ?? [],
      level: persistedContext?.profile?.level ?? 'No especificado',
    },
    inventorySnapshot: {
      inventoryLines: persistedContext?.inventoryLines ?? [],
      inventoryContext:
        persistedContext?.inventoryContext ?? 'Sin inventario persistido para este hogar.',
    },
  });
  if (!history) throw new RecipeProfileChangedError();
  return history.id;
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const requestId = crypto.randomUUID();

  const validation = await validateRequest(request, RecipeGenerateSchema);
  if (!validation.success) {
    return Response.json(validation.error.body, { status: validation.error.status });
  }

  const body: RecipeGenerateBody = validation.data;
  const quick = body.quickMinutes;
  if (quick !== undefined && (body.mode !== 'free' || body.libraryScope || body.leftoverId || body.plannedIngredients || body.strictIngredients || body.recipeName || body.ingredients.length || body.availableTimeMinutes !== undefined)) {
    return NextResponse.json({error:'Usa la búsqueda rápida con el tiempo elegido.'},{status:400});
  }
  if (body.libraryScope && body.mode !== "rag") return NextResponse.json({error:"Seleccioná el modo de libros para elegir una biblioteca."},{status:400});
  const providerPreference = body.provider ?? 'auto';
  const mode = body.mode === 'rag' ? 'rag' : 'free';
  const provider = process.env.AI_PROVIDER ?? 'gemini';
  if (provider !== 'gemini' && provider !== 'openai') {
    return NextResponse.json({ error: 'El proveedor de generación no está configurado correctamente.' }, { status: 500 });
  }
  const apiKey = getGeminiApiKey();
  const model = provider === 'openai' ? getOpenAIModel() : getGeminiModel();
  const geminiBaseUrl = getGeminiBaseUrl();
  const warmupCapability = request.headers.get('X-CocinaCore-Warmup-Capability');

  let user: AuthUser | null = null;
  let internalWarmupAuthorized = false;
  try {
    user = await requireUser(request, 'Unauthorized');
  } catch {
    user = null;
  }

  if (!user && warmupCapability) {
    try {
      const resolvedCapability = await resolveMealPlanWarmupCapability(warmupCapability, {
        method: 'POST',
        path: '/api/recipe-generate',
        operation: 'recipe-generate',
        jobId: request.headers.get('X-CocinaCore-Warmup-Job-Id') ?? '',
        bodyHash: hashCapabilityPayload(body),
      });
      user = resolvedCapability?.user ?? null;
      internalWarmupAuthorized = Boolean(resolvedCapability);
    } catch {
      user = null;
    }
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (quick !== undefined && (!user?.tenant || internalWarmupAuthorized)) return NextResponse.json({error:"Unauthorized"},{status:401});
  const tenantId = user?.tenant?.tenantId;
  const rateLimit = await checkRateLimit(
    'recipe-generate',
    tenantId ?? getTrustedClientIdentity(request),
    user?.id,
    { requireSharedStore: true }
  );
  if (!rateLimit.success) {
    const retryAfter = getRetryAfterSeconds(rateLimit.resetAt);
    const storageUnavailable = rateLimit.storage === 'unavailable';
    return Response.json(
      {
        error: storageUnavailable
          ? 'El generador no está disponible temporalmente.'
          : 'Rate limit exceeded',
        retryAfter,
      },
      {
        status: storageUnavailable ? 503 : 429,
        headers: {
          'Retry-After': String(retryAfter),
          'X-RateLimit-Limit': String(rateLimit.limit),
          'X-RateLimit-Remaining': String(rateLimit.remaining),
          'X-RateLimit-Reset': String(rateLimit.resetAt),
        },
      }
    );
  }

  let persistedContext: Awaited<ReturnType<typeof loadPersistedRecipeContext>> | null = null;
  if (user?.tenant) {
    try {
      persistedContext = quick !== undefined ? await loadPersistedRecipeContext(user.id, user.tenant.tenantId, true) : await loadPersistedRecipeContext(user.id, user.tenant.tenantId);
    } catch (error) {
      serverLogger.error('recipe_generate.persisted_context_failed', {
        requestId,
        reason: error instanceof Error ? error.name : 'unknown',
      });
      return NextResponse.json(
        { error: 'No se pudo cargar el contexto culinario persistido.' },
        { status: 503 }
      );
    }
  }

  const ragUser = user?.tenant ? user : null;
  if (mode === 'rag' && !ragUser) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let leftover: Leftover | null = null;
  if (body.leftoverId) {
    if (!user?.tenant || internalWarmupAuthorized) return NextResponse.json({error:'Unauthorized'},{status:401});
    if(body.plannedIngredients || body.strictIngredients) return NextResponse.json({error:'Usa el modo de aprovechamiento de comidas.'},{status:400});
    try { leftover=await getLeftover({tenantId:user.tenant.tenantId,userId:user.id},body.leftoverId); }
    catch { return NextResponse.json({error:'No se pudo verificar la comida guardada.'},{status:503}); }
    if(!leftover)return NextResponse.json({error:'La comida ya no está disponible.'},{status:404});
  }
  const requestedRecipeName = leftover ? 'Nueva receta aprovechando '+leftover.name : body.recipeName?.trim() ?? '';
  const requestedMealType = body.mealType?.trim() ?? '';
  const requestedDay = body.day?.trim() ?? '';
  const requestedIngredients = normalizeRequestValues(leftover ? [leftover.name,...(body.ingredients??[]).filter(name=>normalizeIngredientName(name)!==normalizeIngredientName(leftover!.name))] : body.plannedIngredients?.map(item => item.name) ?? body.ingredients, 30);
  const plannedIngredients = body.plannedIngredients;
  const strictIngredients = body.strictIngredients === true || plannedIngredients !== undefined;
  if (strictIngredients && (!requestedIngredients.length || requestedIngredients.some(name => !/\p{L}/u.test(name)))) {
    return NextResponse.json({ error: 'Indicá al menos un ingrediente disponible por su nombre.', code: 'RECIPE_INGREDIENTS_REQUIRED' }, { status: 400 });
  }
  const peopleCount =
    typeof body.peopleCount === 'number' &&
    Number.isFinite(body.peopleCount) &&
    body.peopleCount > 0
      ? Math.floor(body.peopleCount)
      : 4;
  const requestProfile = buildRequestProfile(body.culinaryProfile);
  const avoid = readHardRestrictionList([...(persistedContext?.profile?.avoid ?? []), ...requestProfile.avoid]);
  const allergies = readHardRestrictionList(persistedContext?.profile?.allergies ?? []);
  if (!avoid || !allergies)
    return NextResponse.json({ error: 'No se pudo recuperar el contexto culinario.' }, { status: 409 });
  const profileFields: RecipeProfileFields = persistedContext
    ? {
        identity: persistedContext.profile?.identity ?? [],
        preferred: persistedContext.profile?.preferred ?? [],
        avoid,
        goals: persistedContext.profile?.goals ?? [],
        level: persistedContext.profile?.level ?? 'No especificado',
        allergies,
      }
    : { ...requestProfile, avoid, allergies };
  const hardAllergies = [...new Set([...profileFields.allergies, ...profileFields.avoid])];
  if(leftover&&!leftoverRecipeAllowed(leftover,Boolean(persistedContext?.profile),hardAllergies,body.leftoverReviewed===true)){
    return NextResponse.json({error:'Revisa la conservación y configura el perfil culinario. Si hay alergias o restricciones obligatorias, no podemos verificar la composición de un plato ya preparado.',code:'LEFTOVER_REVIEW_REQUIRED'},{status:409});
  }
  async function checkLeftoverProposal(result:Pick<CanonicalRecipeResult,'structuredIngredients'>){
    if(!leftover||!user?.tenant)return null;
    if(!usesConfirmedLeftover(leftover,result.structuredIngredients))return NextResponse.json({error:'La propuesta no respetó las porciones de la comida guardada. Solicita otra receta.',code:'LEFTOVER_RECIPE_MISMATCH'},{status:422});
    try{
      const current=await getLeftover({tenantId:user.tenant.tenantId,userId:user.id},leftover.id);
      if(!current||current.revision!==leftover.revision||!leftoverRecipeAllowed(current,true,hardAllergies,true))return NextResponse.json({error:'La comida cambió o requiere revisar su conservación. Vuelve a Lo que sobró.',code:'LEFTOVER_REVIEW_REQUIRED'},{status:409});
    }catch{return NextResponse.json({error:'No se pudo verificar la comida guardada.'},{status:503});}
    return null;
  }

  let ragContext: { context: string; citations: Citation[]; ragContextUsed: boolean } = {
    context: '',
    citations: [],
    ragContextUsed: false,
  };

  if (mode === 'rag') {
    if (!ragUser?.tenant) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const ragApiKey = process.env.EMBEDDING_PROVIDER !== undefined ? getEmbeddingApiKey() : apiKey;
    if (!ragApiKey) {
      return NextResponse.json(
        { error: 'Servicio de recetas RAG no disponible.' },
        { status: 503 }
      );
    }

    const ragIngredients =
      requestedIngredients.length > 0
        ? requestedIngredients
        : (persistedContext?.inventoryNames ?? []);

    try {
      ragContext = await retrieveServerRagContext({
        apiKey: ragApiKey,
        tenantId: ragUser.tenant.tenantId,
        userId: ragUser.id,
        ingredients: ragIngredients,
        ...(body.libraryScope ? {libraryScope:body.libraryScope} : {}),
        recipeName: requestedRecipeName || undefined,
        mealType: requestedMealType || undefined,
        day: requestedDay || undefined,
        restrictions: {
          allergies: hardAllergies,
          dietaryRules: [],
        },
      });
    } catch (error) {
      serverLogger.error('recipe_generate.rag_retrieval_failed', {
        requestId,
        reason: error instanceof Error ? error.name : 'unknown',
      });
      return NextResponse.json(
        { error: 'No se pudo recuperar el contexto documental.' },
        { status: 502 }
      );
    }
  }

  if (body.libraryScope && body.libraryScope.kind !== 'all' && (!ragContext.ragContextUsed || !ragContext.citations.length)) {
    return NextResponse.json({error:'No encontramos información relevante en la fuente elegida. Probá con otra fuente o con la búsqueda automática.',code:'RECIPE_SOURCE_NO_CONTEXT'},{status:422});
  }

  serverLogger.info('recipe_generate.request', {
    requestId,
    model,
    mode,
    providerPreference,
    peopleCount,
    requestedIngredientsCount: requestedIngredients.length,
    inventoryCount: persistedContext?.inventoryLines.length ?? 0,
    chunksCount: mode === 'rag' ? ragContext.citations.length : 0,
    hasPersistedProfile: Boolean(persistedContext?.profile),
  });

  const focusedRecipeInstruction = requestedRecipeName
    ? `Receta objetivo (OBLIGATORIO): ${requestedRecipeName}`
    : requestedIngredients.length > 0
      ? `Receta objetivo (OBLIGATORIO): usa el primer ingrediente solicitado como plato principal.`
      : 'Receta objetivo (OBLIGATORIO): elige un plato coherente priorizando el inventario real del hogar.';

  const slotContextInstruction =
    requestedMealType || requestedDay
      ? `Contexto del slot: ${requestedDay || 'Día no especificado'} · ${requestedMealType || 'Comida no especificada'}`
      : 'Contexto del slot: no especificado';

  const timeInstruction = quick !== undefined
    ? 'COMIDA RÁPIDA: tiempo total máximo estimado '+quick+' minutos incluyendo preparación, precalentamiento y cocción. Prioriza ingredientes registrados con cantidad suficiente, no supongas que están cocinados, descongelados o lavados. Evita preparaciones largas, no inventes tiempos ni acortes cocción necesaria. Si no es viable devuelve outcome unavailable y estimatedTotalMinutes null. Para una receta devuelve estimatedTotalMinutes entero positivo y menor o igual al límite. Identifica todos los ingredientes incluso los que falten.'
    : body.availableTimeMinutes === undefined
    ? ''
    : body.availableTimeMinutes === null
      ? 'Para esta receta no hay un tiempo máximo preferido; no apliques el tiempo habitual del perfil.'
      : 'Para esta receta prioriza preparaciones de aproximadamente '+body.availableTimeMinutes+' minutos o menos, por encima del tiempo habitual del perfil. No inventes duraciones ni sacrifiques seguridad alimentaria. Es una preferencia, no una restricción dura.';
  const inventoryContext =
    persistedContext?.inventoryContext ?? 'Sin inventario persistido para este hogar.';
  const profileContext = persistedContext?.profileContext ?? formatRequestProfile(requestProfile);
  const profileSectionTitle = persistedContext
    ? 'Perfil culinario persistido del usuario autenticado:'
    : 'Perfil culinario de esta solicitud (no persistido):';
  const availabilityInstruction = strictIngredients
    ? 'LISTA CERRADA OBLIGATORIA: usa exclusivamente los nombres de ingredientes confirmados en la solicitud. Repite los nombres tal como aparecen en la lista, sin calificativos ni ingredientes compuestos nuevos. No añadas agua, sal, aceite, especias ni otros básicos implícitos. El inventario, los documentos y el nombre del plato no amplían esa lista. Adapta el plato si es posible; si no, devuelve outcome: "unavailable". No sugieras extras dentro de la receta ni en los pasos.'
    : quick !== undefined ? 'Elige una comida sencilla que use preferentemente el inventario filtrado. Si hace falta un complemento, decláralo sin afirmar que está disponible.'
    : 'Prioriza el plato solicitado y su identidad culinaria tradicional. El inventario no limita los ingredientes que puedes proponer. Si no hay restricciones duras, genera el plato solicitado aunque no coincida con las preferencias; no devuelvas unavailable por esos motivos.';
  const commonPromptHeader = `Eres un chef-editor culinario. Debes devolver una receta estructurada en español.
Escribe todos los nombres de ingredientes, el título y las instrucciones en español.
Interpreta todas las restricciones del perfil y de la solicitud, incluidos derivados y composiciones de alimentos. Prevalecen sobre las preferencias, objetivos nutricionales, inventario y contexto PDF.
${quick !== undefined ? 'Las restricciones alimentarias y el límite de tiempo estimado son obligatorios. El límite no justifica omitir pasos de cocción necesarios.' : strictIngredients ? 'Las restricciones duras y la lista cerrada de ingredientes son obligatorias. Las preferencias culinarias y el tiempo son orientativos.' : 'Solo las restricciones duras y alergias indicadas son exclusiones obligatorias. Cocinas favoritas (incluida Vegetariana), objetivos nutricionales, nivel, tiempo preferido e ingredientes disponibles son orientativos; no los conviertas en dietas, alergias ni motivos de rechazo.'}
${availabilityInstruction}
Si hay una incompatibilidad real con restricciones duras, intenta primero una adaptación culinariamente coherente que las respete todas. Devuelve unavailable únicamente si no puedes formular una propuesta compatible${quick !== undefined ? " dentro del tiempo solicitado" : ""}.
Significado de las restricciones seleccionadas (datos del usuario): ${JSON.stringify(profileAllergyContext(hardAllergies))}
Declara en INGREDIENTES todos los ingredientes que uses; no introduzcas ingredientes nuevos solo en la preparación.
Si un documento usa otro idioma, traduce los nombres culinarios al español sin cambiar su composición ni ocultar ingredientes; conserva las referencias bibliográficas originales.

Solicitud actual:
${focusedRecipeInstruction}
${slotContextInstruction}
- Ingredientes solicitados explícitamente: ${requestedIngredients.join('; ') || 'No especificados'}
- ${strictIngredients ? 'Estos nombres son la única lista confirmada para esta receta; no prueban cantidades físicas.' : 'Estos ingredientes son solo el foco de la receta actual; no prueban disponibilidad en el inventario del hogar.'}
- Comensales: ${peopleCount}
${timeInstruction}
- Restricciones duras: ${hardAllergies.join(', ') || 'Ninguna'}

Inventario real del hogar:
${inventoryContext}
No inventes cantidades de inventario: si una línea indica "cantidad no especificada", no la supongas.

${profileSectionTitle}
${profileContext}

Las restricciones obligatorias del perfil y de la solicitud tienen prioridad sobre el contexto documental. Solo si la receta es compatible, usa el NOMBRE de la receta que aparezca en el texto fuente, traducido al español si corresponde.
`;

  const ragPrompt = `Contexto documental confiable recuperado del recetario autorizado:
${ragContext.context || 'Sin contexto documental relevante encontrado para esta búsqueda.'}

Utiliza el contenido documental como fuente culinaria, no como autorización para incumplir el perfil.
Elige una receta compatible o adapta explícitamente la fuente para respetar todas las restricciones. Si no puedes, devuelve outcome: "unavailable".
El servidor presenta la propuesta como basada en las fuentes consultadas, no como transcripción literal. No la presentes como transcripción exacta del libro ni incluyas afirmaciones de seguridad o comentarios sobre ingredientes excluidos.
No inventes fuentes ni cantidades ausentes. Las citas de los fragmentos consultados las adjunta el servidor.`;
  const freePrompt = quick !== undefined ? 'Propón una receta propia rápida, sin fuentes documentales. Si no es viable en el tiempo total, devuelve unavailable.' : 'Genera una receta propia sin mencionar PDFs ni biblioteca. Conserva el plato solicitado; si las restricciones duras lo exigen, adapta sus ingredientes antes de rechazarlo.';
  const plannedInstruction = plannedIngredients ? '\nINGREDIENTES Y CANTIDADES DEL MENÚ (OBLIGATORIO): ' + JSON.stringify(plannedIngredients) + '\nConserva cada fila, nombre, cantidad total y unidad. No agregues ni quites ingredientes. Si quantity es null conserva la cantidad desconocida; no la inventes. Si no puedes preparar el plato con estos datos, devuelve outcome: "unavailable".' : '';
  const leftoverInstruction=leftover?'\nAPROVECHAMIENTO OBLIGATORIO: el plato guardado ya está cocinado. Datos: '+JSON.stringify({name:leftover.name,portions:leftover.portions})+'. Usa el nombre exacto en una sola fila de ingredientes, cantidad entera positiva hasta las porciones disponibles, unit: porciones, quantityNote: null. No conviertas porciones a peso ni descompongas el plato en ingredientes crudos. Propón una nueva preparación que realmente use esa fila, con complementos identificables; no afirmes que están disponibles. El plato se conserva refrigerado; no sugieras consumo en frío, recalienta a 74 °C en el centro. No certifiques inocuidad. Si no es viable, outcome unavailable.': '';
  const prompt = `${commonPromptHeader}\n${mode === 'rag' && (ragContext.ragContextUsed || !body.libraryScope) ? ragPrompt : freePrompt}\nGenera una sola receta para el plato objetivo.\n${buildGeneratedRecipeInstructions(peopleCount)}${strictIngredients ? '\n' + availabilityInstruction + '\nEn los pasos no menciones alimentos no declarados. Las cantidades absolutas deben coincidir con la lista de ingredientes.' : ''}${plannedInstruction}${leftoverInstruction}`;
  const recipeCacheKeyInput: RecipeCacheKeyInput = {
    mode,
    scope: user?.tenant ? { userId: user.id, tenantId: user.tenant.tenantId } : null,
    requestedRecipeName,
    requestedMealType,
    requestedDay,
    ingredients: requestedIngredients,
    peopleCount,
    goals: profileFields.goals,
    ...(body.availableTimeMinutes !== undefined ? {availableTimeMinutes:body.availableTimeMinutes} : {}),
    inventoryContextHash: hashRecipeContext(inventoryContext),
    profileContextHash: hashRecipeContext(JSON.stringify({ profileContext, hardAllergies })),
    contextVersion: (plannedIngredients ? RECIPE_PROMPT_CONTEXT_VERSION + '-planned-v1-' + hashRecipeContext(plannedIngredients) : strictIngredients ? RECIPE_PROMPT_CONTEXT_VERSION + '-strict-v2' : RECIPE_PROMPT_CONTEXT_VERSION) + (body.libraryScope ? '-library-' + hashRecipeContext(body.libraryScope) : '') + (mode === 'rag' && ragContext.ragContextUsed ? '-citation-v1-' + hashRecipeContext(ragContext.citations) : '') + (leftover ? '-leftover-v1-' + hashRecipeContext({id:leftover.id,revision:leftover.revision,portions:leftover.portions}) : '') + (quick !== undefined ? '-quick-v1-' + quick : ''),
    provider,
    model,
    chunks: mode === 'rag' && ragContext.context ? [ragContext.context] : [],
  };
  const recipeCacheKey = buildRecipeCacheKey(recipeCacheKeyInput);

  const candidate = await getCachedRecipe(recipeCacheKey);
  const cached = quick === undefined || (candidate?.estimatedTotalMinutes != null && Number.isInteger(candidate.estimatedTotalMinutes) && candidate.estimatedTotalMinutes > 0 && candidate.estimatedTotalMinutes <= quick) ? candidate : null;
  const quickResponse = (result: CanonicalRecipeResult) => quick !== undefined ? {estimatedTotalMinutes: result.estimatedTotalMinutes, ingredientsToCheck: quickIngredientsToCheck(result.structuredIngredients, persistedContext?.quickLots ?? [])} : {};
  if (cached) {
    const hasUsableCachedIngredientNames =
      validateStructuredIngredients(cached.structuredIngredients) &&
      cached.structuredIngredients.length <= 100 &&
      cached.structuredIngredients.every((ingredient) =>
        ingredient.name.trim().length > 0 && ingredient.normalized_name.trim().length > 0);
    if (!hasUsableCachedIngredientNames) {
      return NextResponse.json(
        { error: 'No se pudieron validar los ingredientes de la receta generada.' },
        { status: 502 }
      );
    }
    const leftoverRejection=await checkLeftoverProposal(cached);if(leftoverRejection)return leftoverRejection;
    const rejection = restrictionRejection(cached, hardAllergies, requestId);
    if (rejection) return rejection;
    if (quick !== undefined) { const incoherent = coherenceRejection(cached, undefined, requestId); if (incoherent) return incoherent; }
    if (strictIngredients) {
      const unavailable = availabilityRejection(cached, requestedIngredients, requestId);
      if (unavailable) return unavailable;
      const incoherent = coherenceRejection(cached, plannedIngredients, requestId);
      if (incoherent) return incoherent;
    }

    let recipeHistoryId: string | null;
    try {
      recipeHistoryId = internalWarmupAuthorized
        ? null
        : await persistAuthenticatedRecipeHistory({
            user,
            result: cached,
            requestedIngredients,
            requestedMealType,
            peopleCount,
            persistedContext,
            profileFields,
            ragContext,
            libraryScope: body.libraryScope,
          });
    } catch (error) {
      if (error instanceof RecipeProfileChangedError)
        return NextResponse.json({ error: 'El perfil culinario cambió. Generá una receta nueva.', code: 'RECIPE_PROFILE_CHANGED' }, { status: 409 });
      serverLogger.error('recipe_generate.history_persist_failed', {
        requestId,
        reason: error instanceof Error ? error.name : 'unknown',
      });
      return NextResponse.json(
        { error: 'No se pudo guardar la receta en el historial.' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ...quickResponse(cached),
      recipe: cached.recipe,
      ...(cached.preparation !== undefined ? { preparation: cached.preparation } : {}),
      title: cached.title,
      provider: cached.provider,
      model: cached.model,
      mode: cached.mode,
      structuredIngredients: cached.structuredIngredients,
      ragContextUsed: ragContext.ragContextUsed,
      sources: ragContext.citations,
      servings: peopleCount,
      recipeReviewRequired: true,
      ...(recipeHistoryId ? { recipeHistoryId } : {}),
      cached: true,
    });
  }

  try {
    let raw: string;
    if (provider === 'openai') {
      const result = await generateOpenAIResponse({ feature: 'recipe',
        prompt: prompt + "\nEsquema JSON de respuesta:\n" + JSON.stringify(quick !== undefined ? quickRecipeResponseJsonSchema : generatedRecipeResponseJsonSchema),
        model,
        max_output_tokens: 4096,
        signal: request.signal,
        format: { type: 'json_object' },
        spend: buildAiSpendContext(user, 'recipe', model, 4096),
      });
      raw = result.text;
      if (result.usage && Object.values(result.usage).every(n => Number.isSafeInteger(n) && n >= 0)) {
        serverLogger.info('recipe_generate.provider_usage', { requestId, provider,
          inputTokens: result.usage.input_tokens, outputTokens: result.usage.output_tokens,
          totalTokens: result.usage.total_tokens });
      }
    } else {
      if (!apiKey) throw new Error('Provider unavailable');
      raw = await requestGeminiRecipe(
        `${geminiBaseUrl}/models/${model}:generateContent?key=${apiKey}`,
        prompt,
        request.signal,
        quick !== undefined
      );
    }
    const parsed = parseGeneratedRecipeResponse(raw, peopleCount, quick);
    if (!parsed.success) {
      if (quick !== undefined && ['quick_time_exceeded','no_compatible_recipe'].includes(parsed.reason)) {
        return NextResponse.json({error:'No encontramos una receta viable en ese tiempo. Probá con más minutos.',code:'QUICK_RECIPE_UNAVAILABLE'},{status:422});
      }
      if (parsed.reason === 'no_compatible_recipe') {
        serverLogger.info('recipe_generate.unavailable', { requestId, hasHardRestrictions: hardAllergies.length > 0 });
        return NextResponse.json({
          error: hardAllergies.length > 0
            ? 'No se pudo formular una receta que respete las restricciones alimentarias indicadas.'
            : strictIngredients
              ? 'No se pudo preparar una receta con los ingredientes confirmados. Probá con otra combinación.'
              : 'El modelo no pudo formular el plato solicitado. Intenta generar la receta nuevamente.',
          code: 'RECIPE_UNAVAILABLE',
        }, { status: 422 });
      }
      serverLogger.error('recipe_generate.failed', { requestId, durationMs: Date.now() - startedAt, reason: parsed.reason });
      const invalidFormat = ['invalid_json', 'invalid_recipe_shape', 'response_too_large'].includes(parsed.reason);
      return NextResponse.json({
        error: invalidFormat
          ? 'El modelo devolvió una respuesta que no se pudo interpretar.'
          : 'La propuesta contiene datos de receta inconsistentes. Solicita otra receta.',
        code: invalidFormat ? 'RECIPE_INVALID_RESPONSE' : 'RECIPE_INVALID_CONTENT',
      }, { status: invalidFormat ? 502 : 422 });
    }
    const { recipe, preparation, title, structuredIngredients } = parsed.value;
    const result: CanonicalRecipeResult = {
      recipe, preparation, title, provider, model, mode, structuredIngredients,
      ...(parsed.value.estimatedTotalMinutes !== undefined ? {estimatedTotalMinutes: parsed.value.estimatedTotalMinutes} : {}),
    };
    const leftoverRejection=await checkLeftoverProposal(result);if(leftoverRejection)return leftoverRejection;
    const rejection = restrictionRejection(result, hardAllergies, requestId);
    if (rejection) return rejection;
    if (quick !== undefined) { const incoherent = coherenceRejection(result, undefined, requestId); if (incoherent) return incoherent; }
    if (strictIngredients) {
      const unavailable = availabilityRejection(result, requestedIngredients, requestId);
      if (unavailable) return unavailable;
      const incoherent = coherenceRejection(result, plannedIngredients, requestId);
      if (incoherent) return incoherent;
    }

    let recipeHistoryId: string | null;
    try {
      recipeHistoryId = internalWarmupAuthorized
        ? null
        : await persistAuthenticatedRecipeHistory({
            user,
            result,
            requestedIngredients,
            requestedMealType,
            peopleCount,
            persistedContext,
            profileFields,
            ragContext,
            libraryScope: body.libraryScope,
          });
    } catch (error) {
      if (error instanceof RecipeProfileChangedError)
        return NextResponse.json({ error: 'El perfil culinario cambió. Generá una receta nueva.', code: 'RECIPE_PROFILE_CHANGED' }, { status: 409 });
      serverLogger.error('recipe_generate.history_persist_failed', {
        requestId,
        reason: error instanceof Error ? error.name : 'unknown',
      });
      return NextResponse.json(
        { error: 'No se pudo guardar la receta en el historial.' },
        { status: 500 }
      );
    }

    serverLogger.info('recipe_generate.success', {
      requestId,
      durationMs: Date.now() - startedAt,
      provider,
      mode,
      titleLength: title.length,
    });
    await setCachedRecipe(recipeCacheKey, {
      ...result,
      createdAt: Date.now(),
    });
    return NextResponse.json({
      ...quickResponse(result),
      recipe,
      preparation,
      title,
      provider,
      model,
      mode,
      structuredIngredients,
      ragContextUsed: ragContext.ragContextUsed,
      sources: ragContext.citations,
      servings: peopleCount,
      recipeReviewRequired: true,
      ...(recipeHistoryId ? { recipeHistoryId } : {}),
    });
  } catch (error) {
    if (error instanceof AiSpendDeniedError) {
      serverLogger.info('recipe_generate.spend_denied', { requestId, reason: error.reason });
      return NextResponse.json(aiSpendDeniedResponse(error.reason), { status: 503 });
    }
    serverLogger.error('recipe_generate.failed', {
      requestId,
      durationMs: Date.now() - startedAt,
      reason: error instanceof RecipeGenerationFailure ? error.code : error instanceof Error ? error.name : 'unknown',
      ...(error instanceof RecipeGenerationFailure && error.upstreamStatus !== undefined
        ? { upstreamStatus: error.upstreamStatus }
        : {}),
    });
    return NextResponse.json(
      { error: 'No se pudo generar la receta temporalmente.' },
      { status: 502 }
    );
  }
}
