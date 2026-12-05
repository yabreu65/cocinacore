import { isDeepStrictEqual } from 'node:util';
import { equalPostgresTimestamps } from '@/lib/db/postgres-timestamp';
import { lockInventorySourceTenant } from '@/lib/db/inventory-source-lock';
import { createHash } from 'node:crypto';
import { lockCulinaryProfileUpdateInTransaction, readHardRestrictionContextInTransaction } from './culinaryProfileRepository';
import { readHardRestrictionList } from '@/lib/profile/culinary-profile-contract';
import { assessLocalRecipeRestrictions, containsRestrictedRecipeContent } from '@/lib/recipes/structured-ingredients';
import { transaction, type DbOperationOptions } from '@/lib/db';
import type { DbTransactionClient } from '@/lib/db/transaction-client';
import { buildRecipeImportFromHistory } from '@/lib/recipes/recipe-history-import';
import type {
  RecipeAiHistoryRow,
  CookingSessionEventRow,
  CookingSessionRow,
  UserMealPlanRow,
  UserRecipeVersionRow,
} from '@/lib/db/types';
import {
  createInstructionSnapshot,
  transitionCookingSession as transitionCookingSessionState,
  type CookingSessionAction,
  type CookingInstructionSnapshot,
} from '@/lib/cooking-session';
import {
  mealPlanRestrictionsChanged,
  parseStructuredMealPlanValue,
  type StructuredMealType,
} from '@/lib/meal-planner/structured-plan';

export interface CreateCookingSessionInput {
  tenantId: string;
  userId: string;
  mealPlanId: string;
  dayIndex: number;
  mealType: StructuredMealType;
  recipeId: string;
  versionId: string;
  expectedUpdatedAt: string;
  expectedCalendarPayload: unknown;
  idempotencyKey: string;
}

export interface TransitionCookingSessionInput {
  tenantId: string;
  userId: string;
  sessionId: string;
  action: CookingSessionAction;
  expectedVersion: number;
  idempotencyKey: string;
}

export type CookingSessionOperationResult =
  | {
      status: 'applied' | 'already_applied';
      session: CookingSessionRow;
      event: CookingSessionEventRow | null;
    }
  | {
      status:
        | 'not_found'
        | 'conflict'
        | 'source_conflict'
        | 'restrictions_changed'
        | 'invalid_plan'
        | 'invalid_transition'
        | 'step_boundary';
    };

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableJson(entry)}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function hashPayload(value: unknown): string {
  return createHash('sha256').update(stableJson(value)).digest('hex');
}

async function setRlsContext(client: DbTransactionClient, tenantId: string, userId: string) {
  await client.query(
    "select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)",
    [tenantId, userId]
  );
}

async function lockPlan(
  client: DbTransactionClient,
  input: CreateCookingSessionInput
): Promise<UserMealPlanRow | null> {
  const result = await client.query<UserMealPlanRow>(
    `select * from public.user_meal_plans
     where id = $1 and tenant_id = $2 and user_id = $3
     for update`,
    [input.mealPlanId, input.tenantId, input.userId]
  );
  return result.rows[0] ?? null;
}

async function validateSource(
  client: DbTransactionClient,
  input: CreateCookingSessionInput,
  plan: UserMealPlanRow
): Promise<
  | { status: 'ok'; version: UserRecipeVersionRow; snapshot: CookingInstructionSnapshot }
  | { status: 'invalid_plan' | 'source_conflict' }
> {
  const parsed = parseStructuredMealPlanValue(plan.calendar_payload, plan.period);
  if (!parsed.success || !parsed.plan.schedule?.portionConfirmation)
    return { status: 'invalid_plan' };
  if (parsed.plan.schedule.portionConfirmation.peopleCount !== plan.people_count)
    return { status: 'source_conflict' };
  // GET exposes the validated canonical plan, including defaults for historical
  // calendars. Compare that same representation while retaining the exact revision CAS.
  const expected = parseStructuredMealPlanValue(input.expectedCalendarPayload, plan.period);
  if (
    !equalPostgresTimestamps(plan.updated_at, input.expectedUpdatedAt) ||
    !expected.success ||
    !isDeepStrictEqual(parsed.plan, expected.plan)
  ) {
    return { status: 'source_conflict' };
  }
  const day = parsed.plan.days.find((candidate) => candidate.dayIndex === input.dayIndex);
  const meal = day?.meals.find((candidate) => candidate.mealType === input.mealType);
  if (
    !meal?.recipeRef ||
    meal.recipeRef.recipeId !== input.recipeId ||
    meal.recipeRef.versionId !== input.versionId
  ) {
    return { status: 'source_conflict' };
  }
  const recipe = await client.query<{ id: string }>(
    `select id from public.user_recipes
     where id = $1 and tenant_id = $2 and user_id = $3 and archived_at is null`,
    [input.recipeId, input.tenantId, input.userId]
  );
  if (!recipe.rows[0]) return { status: 'source_conflict' };
  const version = await client.query<UserRecipeVersionRow>(
    `select * from public.user_recipe_versions
     where id = $1 and recipe_id = $2 and tenant_id = $3 and user_id = $4`,
    [input.versionId, input.recipeId, input.tenantId, input.userId]
  );
  const recipeVersion = version.rows[0];
  if (!recipeVersion) return { status: 'source_conflict' };
  const snapshot = createInstructionSnapshot(
    input.recipeId,
    input.versionId,
    recipeVersion.title,
    recipeVersion.instructions,
    recipeVersion.servings,
    recipeVersion.ingredients
  );
  if (!snapshot) return { status: 'source_conflict' };
  return { status: 'ok', version: recipeVersion, snapshot };
}

async function cookingRestrictionsPermit(
  client: DbTransactionClient,
  plan: UserMealPlanRow,
  userId: string,
  tenantId: string,
  recipe: UserRecipeVersionRow
): Promise<boolean> {
  const profile = await readHardRestrictionContextInTransaction(client, userId, tenantId);
  const explicit = readHardRestrictionList(plan.restrictions ?? []);
  if (!profile || !explicit || mealPlanRestrictionsChanged(plan, [...profile.allergies, ...profile.avoid])) return false;
  if (!Array.isArray(recipe.ingredients) || !recipe.ingredients.every((ingredient) => typeof ingredient?.name === 'string') ||
      typeof recipe.title !== 'string' || typeof recipe.instructions !== 'string') return false;
  const names = recipe.ingredients.map(({ name }) => name);
  const visible = [recipe.title, recipe.instructions];
  const restrictions = [...explicit, ...profile.allergies, ...profile.avoid];
  const local = assessLocalRecipeRestrictions(names, visible, profile.allergies, [...explicit, ...profile.avoid]);
  if (local.status === 'clear') return true;
  if (local.status === 'conflict' || !recipe.source_recipe_history_id) return false;
  const history = (await client.query<RecipeAiHistoryRow>(
    'select * from public.recipe_ai_history where id = $1 and tenant_id = $2 and user_id = $3',
    [recipe.source_recipe_history_id, tenantId, userId])).rows[0];
  if (!history || history.id !== recipe.source_recipe_history_id || history.user_id !== userId ||
      history.tenant_id !== tenantId || (history.source !== 'gemini' && history.source !== 'openai')) return false;
  const payload = history.recipe_payload;
  const snapshot = history.restrictions_snapshot;
  if (!payload || typeof payload !== 'object' || !('provider' in payload) || payload.provider !== history.source ||
      !('recipeReviewRequired' in payload) || payload.recipeReviewRequired !== true ||
      !('preparation' in payload) || typeof payload.preparation !== 'string' ||
      !snapshot || typeof snapshot !== 'object' || !('allergies' in snapshot) || !('avoid' in snapshot)) return false;
  const allergies = readHardRestrictionList(snapshot.allergies);
  const avoid = readHardRestrictionList(snapshot.avoid);
  if (!allergies || !avoid || restrictions.some((term) => ![...allergies, ...avoid].includes(term))) return false;
  const original = buildRecipeImportFromHistory({ id: history.id, title: history.recipe_title, payload });
  if (!original || original.title !== recipe.title || original.instructions !== recipe.instructions ||
      original.servings !== recipe.servings ||
      stableJson(original.ingredients) !== stableJson(recipe.ingredients.map(({ name, quantity = null, unit = null }) => ({ name, quantity, unit })))) return false;
  return !containsRestrictedRecipeContent(names, visible.join('\n'), restrictions);
}

async function existingIdempotentSession(
  client: DbTransactionClient,
  tenantId: string,
  userId: string,
  idempotencyKey: string,
  payloadHash: string
): Promise<CookingSessionOperationResult | null> {
  const result = await client.query<CookingSessionRow & { event_payload_hash: string }>(
    `select session.*, event.payload_hash as event_payload_hash
     from public.cooking_sessions session
     join public.cooking_session_events event on event.session_id = session.id
       and event.tenant_id = session.tenant_id and event.user_id = session.user_id
     where session.tenant_id = $1 and session.user_id = $2 and event.idempotency_key = $3
     for update of session`,
    [tenantId, userId, idempotencyKey]
  );
  const row = result.rows[0];
  if (!row) return null;
  if (row.event_payload_hash !== payloadHash) return { status: 'conflict' };
  return { status: 'already_applied', session: row, event: null };
}

export async function createCookingSession(
  input: CreateCookingSessionInput
): Promise<CookingSessionOperationResult> {
  const payloadHash = hashPayload({ operation: 'start', ...input });
  return transaction(
    async (client): Promise<CookingSessionOperationResult> => {
      await setRlsContext(client, input.tenantId, input.userId);
      await lockInventorySourceTenant(client, input.tenantId);
      const prior = await existingIdempotentSession(
        client,
        input.tenantId,
        input.userId,
        input.idempotencyKey,
        payloadHash
      );
      if (prior) return prior;
      await lockCulinaryProfileUpdateInTransaction(client, input.userId, input.tenantId);
      const plan = await lockPlan(client, input);
      if (!plan) return { status: 'not_found' };
      const source = await validateSource(client, input, plan);
      if (source.status !== 'ok') return source;
      if (!(await cookingRestrictionsPermit(client, plan, input.userId, input.tenantId, source.version))) return { status: 'restrictions_changed' };
      const open = await client.query<CookingSessionRow>(
        `select * from public.cooking_sessions
       where tenant_id = $1 and user_id = $2 and meal_plan_id = $3 and day_index = $4 and meal_type = $5
         and status in ('active', 'paused')
       for update`,
        [input.tenantId, input.userId, input.mealPlanId, input.dayIndex, input.mealType]
      );
      if (open.rows[0]) return { status: 'conflict' };
      const sourceHash = hashPayload(plan.calendar_payload);
      const inserted = await client.query<CookingSessionRow>(
        `insert into public.cooking_sessions
       (tenant_id, user_id, meal_plan_id, day_index, meal_type, recipe_id, recipe_version_id,
        status, current_step, total_steps, instruction_snapshot, source_updated_at, source_calendar_payload_hash)
       values ($1, $2, $3, $4, $5, $6, $7, 'active', 1, $8, $9::jsonb, $10, $11)
       returning *`,
        [
          input.tenantId,
          input.userId,
          input.mealPlanId,
          input.dayIndex,
          input.mealType,
          input.recipeId,
          input.versionId,
          source.snapshot.steps.length,
          JSON.stringify(source.snapshot),
          plan.updated_at,
          sourceHash,
        ]
      );
      const session = inserted.rows[0];
      if (!session) return { status: 'conflict' };
      const eventResult = await client.query<CookingSessionEventRow>(
        `insert into public.cooking_session_events
       (session_id, tenant_id, user_id, operation_type, previous_step, next_step,
        previous_status, next_status, idempotency_key, payload_hash)
       values ($1, $2, $3, 'start', 1, 1, 'active', 'active', $4, $5)
       returning *`,
        [session.id, input.tenantId, input.userId, input.idempotencyKey, payloadHash]
      );
      return { status: 'applied', session, event: eventResult.rows[0] ?? null };
    },
    { isolationLevel: 'read committed' }
  ).catch((error: unknown) => {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error.code === '23505' || error.code === '40001' || error.code === '40P01')
    ) {
      return { status: 'conflict' as const };
    }
    throw error;
  });
}

async function loadSession(
  client: DbTransactionClient,
  tenantId: string,
  userId: string,
  sessionId: string
) {
  const result = await client.query<CookingSessionRow>(
    `select * from public.cooking_sessions where id = $1 and tenant_id = $2 and user_id = $3 for update`,
    [sessionId, tenantId, userId]
  );
  return result.rows[0] ?? null;
}

async function revalidateSessionSource(
  client: DbTransactionClient,
  session: CookingSessionRow
): Promise<boolean> {
  const plan = await client.query<UserMealPlanRow>(
    `select * from public.user_meal_plans
     where id = $1 and tenant_id = $2 and user_id = $3
     for share`,
    [session.meal_plan_id, session.tenant_id, session.user_id]
  );
  const currentPlan = plan.rows[0];
  // Consumption of another meal changes updated_at but not the source calendar.
  // Keep exact revision CAS for creation; revalidate the persisted calendar hash here.
  if (!currentPlan) return false;
  if (hashPayload(currentPlan.calendar_payload) !== session.source_calendar_payload_hash)
    return false;
  const parsed = parseStructuredMealPlanValue(currentPlan.calendar_payload, currentPlan.period);
  if (!parsed.success || !parsed.plan.schedule?.portionConfirmation) return false;
  if (parsed.plan.schedule.portionConfirmation.peopleCount !== currentPlan.people_count)
    return false;
  const day = parsed.plan.days.find((candidate) => candidate.dayIndex === session.day_index);
  const meal = day?.meals.find((candidate) => candidate.mealType === session.meal_type);
  if (
    !meal?.recipeRef ||
    meal.recipeRef.recipeId !== session.recipe_id ||
    meal.recipeRef.versionId !== session.recipe_version_id
  )
    return false;
  const recipe = await client.query<{ id: string }>(
    `select id from public.user_recipes
     where id = $1 and tenant_id = $2 and user_id = $3 and archived_at is null`,
    [session.recipe_id, session.tenant_id, session.user_id]
  );
  if (!recipe.rows[0]) return false;
  const version = await client.query<{ id: string }>(
    `select id from public.user_recipe_versions
     where id = $1 and recipe_id = $2 and tenant_id = $3 and user_id = $4`,
    [session.recipe_version_id, session.recipe_id, session.tenant_id, session.user_id]
  );
  return Boolean(version.rows[0]);
}

export async function revalidateCookingSessionSourceInTransaction(
  client: DbTransactionClient,
  session: CookingSessionRow
): Promise<boolean> {
  return revalidateSessionSource(client, session);
}

/** Recover only the selected slot and pinned version, using the authenticated scope. */
export async function findCookingSessionForSlot(
  input: Pick<CreateCookingSessionInput, 'tenantId' | 'userId' | 'mealPlanId' | 'dayIndex' | 'mealType' | 'recipeId' | 'versionId'>
): Promise<CookingSessionRow | null> {
  return transaction(async (client) => {
    await setRlsContext(client, input.tenantId, input.userId);
    const result = await client.query<CookingSessionRow>(
      `select * from public.cooking_sessions
       where tenant_id = $1 and user_id = $2 and meal_plan_id = $3 and day_index = $4
         and meal_type = $5 and recipe_id = $6 and recipe_version_id = $7
         and status in ('active', 'paused', 'completed')
       order by case when status in ('active', 'paused') then 0 else 1 end, started_at desc, id desc limit 1`,
      [input.tenantId, input.userId, input.mealPlanId, input.dayIndex, input.mealType, input.recipeId, input.versionId]
    );
    return result.rows[0] ?? null;
  });
}

export async function getCookingSession(
  sessionId: string,
  tenantId: string,
  userId: string,
  statementTimeoutMs?: number,
  options: DbOperationOptions = {}
): Promise<CookingSessionRow | null> {
  return transaction(async (client) => {
    await setRlsContext(client, tenantId, userId);
    if (statementTimeoutMs !== undefined) {
      await client.query("select set_config('statement_timeout', $1, true)", [
        `${statementTimeoutMs}ms`,
      ]);
      await client.query("select set_config('lock_timeout', $1, true)", [
        `${statementTimeoutMs}ms`,
      ]);
    }
    const result = await client.query<CookingSessionRow>(
      `select * from public.cooking_sessions where id = $1 and tenant_id = $2 and user_id = $3`,
      [sessionId, tenantId, userId]
    );
    return result.rows[0] ?? null;
  }, options);
}

export async function transitionCookingSessionInTransaction(
  client: DbTransactionClient,
  input: TransitionCookingSessionInput
): Promise<CookingSessionOperationResult> {
  await setRlsContext(client, input.tenantId, input.userId);
  await lockInventorySourceTenant(client, input.tenantId);
  await lockCulinaryProfileUpdateInTransaction(client, input.userId, input.tenantId);
  const session = await loadSession(client, input.tenantId, input.userId, input.sessionId);
  if (!session) return { status: 'not_found' };
  const payloadHash = hashPayload({ action: input.action, expectedVersion: input.expectedVersion });
  const prior = await client.query<CookingSessionEventRow>(
    `select * from public.cooking_session_events where session_id = $1 and idempotency_key = $2`,
    [session.id, input.idempotencyKey]
  );
  if (prior.rows[0]) {
    if (prior.rows[0].payload_hash !== payloadHash) return { status: 'conflict' };
    return { status: 'already_applied', session, event: prior.rows[0] };
  }
  if (session.version !== input.expectedVersion) return { status: 'conflict' };
  if (input.action !== 'cancel' && !(await revalidateSessionSource(client, session))) return { status: 'source_conflict' };
  if (input.action === 'resume' || input.action === 'advance' || input.action === 'back') {
    const plan = await client.query<UserMealPlanRow>(
      'select * from public.user_meal_plans where id = $1 and tenant_id = $2 and user_id = $3',
      [session.meal_plan_id, input.tenantId, input.userId]);
    const version = await client.query<UserRecipeVersionRow>(
      'select * from public.user_recipe_versions where id = $1 and recipe_id = $2 and tenant_id = $3 and user_id = $4',
      [session.recipe_version_id, session.recipe_id, input.tenantId, input.userId]);
    if (!plan.rows[0] || !version.rows[0] ||
        !(await cookingRestrictionsPermit(client, plan.rows[0], input.userId, input.tenantId, version.rows[0])))
      return { status: 'restrictions_changed' };
  }
  const result = transitionCookingSessionState(
    {
      status: session.status,
      currentStep: session.current_step,
      totalSteps: session.total_steps,
      version: session.version,
    },
    input.action
  );
  if (!result.ok) {
    return { status: result.reason === 'session_closed' ? 'invalid_transition' : result.reason };
  }
  const updated = await client.query<CookingSessionRow>(
    `update public.cooking_sessions
     set status = $1, current_step = $2, version = version + 1,
         updated_at = now(),
         completed_at = case when $1 = 'completed' then now() else completed_at end,
         cancelled_at = case when $1 = 'cancelled' then now() else cancelled_at end,
         retention_until = case when $1 = 'completed' then now() + interval '365 days'
                                when $1 = 'cancelled' then now() + interval '90 days'
                                else retention_until end
     where id = $3 and tenant_id = $4 and user_id = $5 and version = $6
     returning *`,
    [
      result.status,
      result.currentStep,
      session.id,
      input.tenantId,
      input.userId,
      input.expectedVersion,
    ]
  );
  const next = updated.rows[0];
  if (!next) return { status: 'conflict' };
  const event = await client.query<CookingSessionEventRow>(
    `insert into public.cooking_session_events
     (session_id, tenant_id, user_id, operation_type, previous_step, next_step,
      previous_status, next_status, idempotency_key, payload_hash)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     returning *`,
    [
      session.id,
      input.tenantId,
      input.userId,
      input.action,
      session.current_step,
      next.current_step,
      session.status,
      next.status,
      input.idempotencyKey,
      payloadHash,
    ]
  );
  return { status: 'applied', session: next, event: event.rows[0] ?? null };
}

export async function transitionCookingSession(
  input: TransitionCookingSessionInput
): Promise<CookingSessionOperationResult> {
  return transaction((client) => transitionCookingSessionInTransaction(client, input), {
    isolationLevel: 'read committed',
  }).catch((error: unknown) => {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error.code === '23505' || error.code === '40001' || error.code === '40P01')
    ) {
      return { status: 'conflict' as const };
    }
    throw error;
  });
}
