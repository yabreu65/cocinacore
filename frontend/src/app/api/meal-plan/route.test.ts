import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NextRequest } from 'next/server';
import type {
  RecipeInventoryItemRow,
  UserCulinaryProfileRow,
  UserMealPlanRow,
} from '@/lib/db/types';
import type { UserCulinaryProfileTermWithLabel } from '@/lib/db/repositories/culinaryProfileRepository';
import {
  parseStructuredMealPlanResponse,
  parseStructuredMealPlanValue,
  type StructuredMealPlan,
} from '@/lib/meal-planner/structured-plan';

const requireUserMock = vi.fn();
const listInventoryItemsByTenantMock = vi.fn();
const findCulinaryProfileByUserIdMock = vi.fn();
const findCulinaryProfileTermsByUserIdMock = vi.fn();
const createMealPlanMock = vi.fn();
const findLatestMealPlanByUserAndTenantMock = vi.fn();
const findMealPlanByIdForUserAndTenantMock = vi.fn();
const checkRateLimitMock = vi.fn();
const fetchMock = vi.fn();
const readBudgetMock = vi.fn();
vi.mock('@/lib/db/repositories/mealPlanBudgetRepository', () => ({ readMealPlanBudgetContext: readBudgetMock }));

vi.mock('@/lib/auth/server', () => ({
  requireUser: requireUserMock,
}));

vi.mock('@/lib/db/repositories/inventoryRepository', () => ({
  listInventoryItemsByTenant: listInventoryItemsByTenantMock,
}));

vi.mock('@/lib/db/repositories/culinaryProfileRepository', () => ({
  findCulinaryProfileByUserId: findCulinaryProfileByUserIdMock,
  findCulinaryProfileTermsByUserId: findCulinaryProfileTermsByUserIdMock,
}));

vi.mock('@/lib/db/repositories/mealPlanRepository', () => ({
  createMealPlan: createMealPlanMock,
  findLatestMealPlanByUserAndTenant: findLatestMealPlanByUserAndTenantMock,
  findMealPlanByIdForUserAndTenant: findMealPlanByIdForUserAndTenantMock,
}));

vi.mock('@/lib/rate-limit', () => ({
  checkRateLimit: checkRateLimitMock,
}));

vi.mock('@/lib/ai/gemini-config', () => ({
  getGeminiApiKey: () => 'gemini-test-key',
  getGeminiBaseUrl: () => 'https://generativelanguage.googleapis.com/v1beta',
  getGeminiModel: () => 'gemini-test-model',
}));

vi.mock('@/lib/serverLogger', () => ({
  serverLogger: {
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

// PC04.1: allow-list the spend gate in tests without changing any expectation.
// Keeps the real AiSpendDeniedError, estimateMicroUsd and the rest of the module.
vi.mock('@/lib/ai/spend-control', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/ai/spend-control')>()),
  requestAiSpendReservation: async () => ({
    allowed: true as const,
    reservationId: 'test-reservation',
    periodMonth: '2026-01-01',
  }),
  settleAiSpendReservation: async () => {},
  releaseAiSpendReservation: async () => {},
  sweepAbandonedAiSpendReservations: async () => 0,
}));

const { GET, POST } = await import('./route');

function inventoryItem(overrides: Partial<RecipeInventoryItemRow> = {}): RecipeInventoryItemRow {
  return {
    id: 'item-1',
    tenant_id: 'tenant-1',
    user_id: 'user-1',
    ingredient_name: 'Arroz real',
    quantity: '2',
    unit: 'kg',
    category: null,
    expiration_date: null,
    estimated_unit_price: null,
    purchase_location: null,
    low_stock_threshold: null,
    normalized_name: null,
    notes: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function profile(overrides: Partial<UserCulinaryProfileRow> = {}): UserCulinaryProfileRow {
  return {
    user_id: 'user-1',
    tenant_id: 'tenant-1',
    level: 'Intermedio',
    available_time_minutes: null,
    disliked_ingredients: [],
    allergies: [],
    household_members: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function profileTerm(
  preference_type: UserCulinaryProfileTermWithLabel['preference_type'],
  term_label: string,
  overrides: Partial<UserCulinaryProfileTermWithLabel> = {}
): UserCulinaryProfileTermWithLabel {
  return {
    user_id: 'user-1',
    term_id: `${preference_type}-${term_label}`,
    preference_type,
    term_label,
    weight: 1,
    created_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function request(body: unknown, extraHeaders: Record<string, string> = {}): Request {
  return new Request('https://app.example.test/api/meal-plan', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': '1.1.1.1',
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

function getRequest(): Request {
  return new Request('https://app.example.test/api/meal-plan', { method: 'GET' });
}

function structuredPlanJson(period: 'week' | 'fortnight' | 'month' = 'week'): string {
  const dayCount = period === 'week' ? 7 : period === 'fortnight' ? 14 : 30;
  return JSON.stringify({
    period,
    dayCount,
    days: Array.from({ length: dayCount }, (_, index) => ({
      dayIndex: index + 1,
      meals: [
        {
          mealType: 'breakfast',
          title: 'Avena con fruta',
          prepMinutes: 20,
          description: null,
          ingredients: [{ name: 'Avena', quantity: 1, unit: 'taza' }],
        },
        {
          mealType: 'lunch',
          title: 'Arroz con verduras',
          prepMinutes: 30,
          description: 'Plato principal',
          ingredients: [{ name: 'Arroz real', quantity: null, unit: null }],
        },
        {
          mealType: 'dinner',
          title: 'Sopa liviana',
          prepMinutes: 25,
          description: null,
          ingredients: [{ name: 'Calabaza', quantity: null, unit: null }],
        },
      ],
    })),
  });
}

function structuredPlanWithIngredient(name: string): string {
  const plan = JSON.parse(structuredPlanJson()) as {
    days: Array<{ meals: Array<{ ingredients: Array<{ name: string }> }> }>;
  };
  plan.days[0].meals[0].ingredients[0].name = name;
  return JSON.stringify(plan);
}

function canonicalStructuredPlan(
  period: 'week' | 'fortnight' | 'month' = 'week'
): StructuredMealPlan {
  const parsed = parseStructuredMealPlanResponse(structuredPlanJson(period), period);
  if (!parsed.success) throw new Error('Expected structured plan fixture to be valid');
  return parsed.plan;
}

function mealPlanRow(overrides: Partial<UserMealPlanRow> = {}): UserMealPlanRow {
  return {
    id: 'meal-plan-1',
    tenant_id: 'tenant-1',
    user_id: 'user-1',
    people_count: 4,
    period: 'week',
    mode: 'inventory_to_menu',
    base_cuisine: 'Latinoamericana',
    fusion_cuisines: [],
    fusion_intensity: 'media',
    goal: null,
    restrictions: [],
    inventory_snapshot: {},
    calendar_payload: canonicalStructuredPlan(),
    consumption_payload: {},
    ai_content: null,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function geminiRequest(): {
  contents: Array<{ parts: Array<{ text: string }> }>;
  generationConfig: { responseMimeType: string; responseJsonSchema: unknown };
} {
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
  return JSON.parse(init.body as string) as {
    contents: Array<{ parts: Array<{ text: string }> }>;
    generationConfig: { responseMimeType: string; responseJsonSchema: unknown };
  };
}

function geminiPrompt(): string {
  return geminiRequest().contents[0].parts[0].text;
}

describe('POST /api/meal-plan', () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  beforeEach(() => {
    vi.stubEnv('AI_PROVIDER', undefined);
    vi.stubEnv('OPENAI_API_KEY', 'test-openai-key');
    vi.stubEnv('OPENAI_MODEL', 'gpt-6-luna');
    requireUserMock.mockReset();
    listInventoryItemsByTenantMock.mockReset();
    findCulinaryProfileByUserIdMock.mockReset();
    findCulinaryProfileTermsByUserIdMock.mockReset();
    createMealPlanMock.mockReset();
    findLatestMealPlanByUserAndTenantMock.mockReset();
    checkRateLimitMock.mockReset();
    fetchMock.mockReset();

    requireUserMock.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.test',
      fullName: null,
      tenant: {
        tenantId: 'tenant-1',
        role: 'owner',
        tenantType: 'home',
        onboardingCompleted: true,
      },
      termsAcceptedAt: null,
      termsVersion: null,
      onboardingCompleted: true,
    });
    listInventoryItemsByTenantMock.mockResolvedValue([inventoryItem()]);
    findCulinaryProfileByUserIdMock.mockResolvedValue(null);
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([]);
    createMealPlanMock.mockResolvedValue(mealPlanRow());
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(null);
    checkRateLimitMock.mockResolvedValue({ success: true, limit: 10, remaining: 9, resetAt: 1 });
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: structuredPlanJson() }] } }] }),
        { status: 200 }
      )
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  it.each([['week', 7, 8192], ['fortnight', 14, 16384], ['month', 30, 32768]] as const)(
    'generates and persists a complete OpenAI %s plan without using Gemini', async (period, dayCount, maxTokens) => {
      vi.stubEnv('AI_PROVIDER', 'openai');
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'output_text', text: structuredPlanJson(period) }] }],
        usage: { input_tokens: 120, output_tokens: 250, total_tokens: 370 },
      })));
      const response = await POST(request({ mode: 'balanced_ai', period }) as unknown as NextRequest);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ plan: { period, dayCount } });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(url).toBe('https://api.openai.com/v1/responses');
      expect(JSON.parse(String(init.body))).toMatchObject({
        model: 'gpt-6-luna', max_output_tokens: maxTokens, store: false,
        text: { format: { type: 'json_object' } },
      });
      expect(createMealPlanMock).toHaveBeenCalledTimes(1);
    }
  );

  it.each([429, 503, 401])('does not fall back after OpenAI HTTP %s', async (status) => {
    vi.stubEnv('AI_PROVIDER', 'openai');
    fetchMock.mockResolvedValueOnce(new Response('private response', { status }));
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(status === 401 ? 502 : 503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(createMealPlanMock).not.toHaveBeenCalled();
    expect(await response.text()).not.toContain('private response');
  });

  it('uses only persisted budget context for the optional economic generation', async () => {
    readBudgetMock.mockReset().mockResolvedValue({target:{amount:'5000.00',currency:'ARS',incompleteSpend:false,timeZone:'UTC',week:{start:'2026-12-14',end:'2026-12-21'},month:{start:'2026-12-01',end:'2027-01-01'}},history:[]});
    const response = await POST(request({mode:'balanced_ai',period:'week',budgetAware:true}) as unknown as NextRequest);
    expect(response.status).toBe(200);
    expect(readBudgetMock).toHaveBeenCalledWith({tenantId:'tenant-1',userId:'user-1'});
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [,init] = fetchMock.mock.calls[0] as [string,RequestInit];
    expect(String(init.body)).toContain('5000.00 ARS');
    expect(String(init.body)).toContain('No reduzcas porciones');
  });

  it.each([['fortnight', 14], ['month', 30]] as const)(
    'generates a budget-aware %s menu with the correct duration', async (period, days) => {
      readBudgetMock.mockResolvedValue({ target: { amount: '5000.00', currency: 'ARS', incompleteSpend: false }, history: [] });
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: structuredPlanJson(period) }] } }],
      })));
      const response = await POST(request({ mode: 'balanced_ai', period, budgetAware: true }) as unknown as NextRequest);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ plan: { period, dayCount: days } });
      expect(geminiPrompt()).toContain(`para los ${days} días`);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    }
  );

  it('does not generate a budget menu without a saved limit or in an unsupported mode', async () => {
    readBudgetMock.mockReset().mockResolvedValue(null);
    expect((await POST(request({mode:'balanced_ai',period:'week',budgetAware:true}) as unknown as NextRequest)).status).toBe(409);
    expect((await POST(request({mode:'balanced_ai',period:'month',budgetAware:true}) as unknown as NextRequest)).status).toBe(409);
    expect((await POST(request({mode:'menu_to_shopping',period:'week',budgetAware:true}) as unknown as NextRequest)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('rejects invalid provider configuration without making a request', async () => {
    vi.stubEnv('AI_PROVIDER', 'unknown');
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('does not fall back when the OpenAI key is missing', async () => {
    vi.stubEnv('AI_PROVIDER', 'openai');
    vi.stubEnv('OPENAI_API_KEY', '');
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it.each([['week', 60000], ['fortnight', 120000], ['month', 180000]] as const)(
    'preserves the OpenAI %s deadline even if the response stalls', async (period, timeout) => {
      vi.stubEnv('AI_PROVIDER', 'openai');
      vi.useFakeTimers();
      try {
        let signal: AbortSignal | undefined;
        let notify: () => void = () => {};
        const started = new Promise<void>((resolve) => { notify = resolve; });
        fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => {
          signal = init.signal ?? undefined;
          notify();
          return new Promise<Response>(() => {});
        });
        const pending = POST(request({ mode: 'balanced_ai', period }) as unknown as NextRequest);
        await started;
        await vi.advanceTimersByTimeAsync(timeout - 1);
        expect(signal?.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect((await pending).status).toBe(504);
        expect(signal?.aborted).toBe(true);
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(createMealPlanMock).not.toHaveBeenCalled();
      } finally { vi.useRealTimers(); }
    }
  );

  it('loads authenticated inventory and persisted profile, ignoring browser-controlled values', async () => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile());
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([
      profileTerm('identity', 'Cocina andina'),
      profileTerm('prefer', 'Legumbres'),
      profileTerm('avoid', 'Maní'),
      profileTerm('goal', 'Comidas rápidas'),
    ]);

    const response = await POST(
      request({
        mode: 'inventory_to_menu',
        inventory: ['ingrediente-controlado-por-el-navegador'],
        culinaryProfile: {
          preferred: ['perfil-controlado-por-el-navegador'],
          avoid: ['dato-no-confiable'],
          goals: ['meta-no-confiable'],
          level: 'Nivel no confiable',
        },
      }) as unknown as NextRequest
    );

    expect(response.status).toBe(200);
    const responseBody = (await response.json()) as {
      id: string;
      content: string;
      plan: StructuredMealPlan;
    };
    expect(responseBody.id).toBe('meal-plan-1');
    expect(responseBody.content).toEqual(expect.any(String));
    expect(responseBody.plan).toMatchObject({ period: 'week', dayCount: 7 });
    expect(responseBody.plan.days).toHaveLength(7);
    expect(responseBody.plan.days[0]).toMatchObject({
      dayIndex: 1,
      label: 'Lunes',
      meals: [
        { mealType: 'breakfast', title: 'Avena con fruta' },
        { mealType: 'lunch', title: 'Arroz con verduras' },
        { mealType: 'dinner', title: 'Sopa liviana' },
      ],
    });
    expect(geminiRequest().generationConfig.responseMimeType).toBe('application/json');
    expect(requireUserMock).toHaveBeenCalledTimes(1);
    expect(listInventoryItemsByTenantMock).toHaveBeenCalledWith(
      'tenant-1',
      undefined,
      undefined,
      {},
      { tenantId: 'tenant-1', userId: 'user-1' }
    );
    expect(findCulinaryProfileByUserIdMock).toHaveBeenCalledWith('user-1', 'tenant-1');
    expect(findCulinaryProfileTermsByUserIdMock).toHaveBeenCalledWith('user-1', 'tenant-1');
    expect(geminiPrompt()).toContain(
      'Inventario real disponible del hogar (base de datos, tenant autenticado):\n- arroz real: 2 kg'
    );
    expect(geminiPrompt()).toContain(
      'Perfil culinario persistido del usuario autenticado:\n' +
        'Identidad/contexto: Cocina andina\n' +
        'Preferencias: Legumbres\n' +
        'Evitar: Maní\n' +
        'Objetivos: Comidas rápidas\n' +
        'Nivel: Intermedio'
    );
    expect(geminiPrompt()).not.toContain('controlado-por-el-navegador');
    expect(geminiPrompt()).not.toContain('dato-no-confiable');
    expect(geminiPrompt()).not.toContain('meta-no-confiable');
    expect(geminiPrompt()).not.toContain('Nivel no confiable');
    expect(geminiPrompt().indexOf('Inventario real disponible')).toBeLessThan(
      geminiPrompt().indexOf('Perfil culinario persistido')
    );
  });

  it('keys the shared rate limit by authenticated tenant and user, never by forwarded headers', async () => {
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);

    expect(response.status).toBe(200);
    expect(checkRateLimitMock).toHaveBeenCalledWith('meal-plan', 'tenant-1', 'user-1', {
      requireSharedStore: true,
    });

    requireUserMock.mockResolvedValueOnce({
      id: 'user-2',
      email: 'user2@example.test',
      fullName: null,
      tenant: {
        tenantId: 'tenant-2',
        role: 'owner',
        tenantType: 'home',
        onboardingCompleted: true,
      },
      termsAcceptedAt: null,
      termsVersion: null,
      onboardingCompleted: true,
    });
    listInventoryItemsByTenantMock.mockResolvedValueOnce([
      inventoryItem({ tenant_id: 'tenant-2', user_id: 'user-2' }),
    ]);
    createMealPlanMock.mockResolvedValueOnce(
      mealPlanRow({ tenant_id: 'tenant-2', user_id: 'user-2' })
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: structuredPlanJson() }] } }] }),
        { status: 200 }
      )
    );

    const secondResponse = await POST(
      request(
        { mode: 'balanced_ai' },
        { 'x-forwarded-for': '203.0.113.77' }
      ) as unknown as NextRequest
    );

    expect(secondResponse.status).toBe(200);
    expect(listInventoryItemsByTenantMock).toHaveBeenLastCalledWith(
      'tenant-2',
      undefined,
      undefined,
      {},
      { tenantId: 'tenant-2', userId: 'user-2' }
    );
    expect(checkRateLimitMock).toHaveBeenNthCalledWith(2, 'meal-plan', 'tenant-2', 'user-2', {
      requireSharedStore: true,
    });
  });

  it('returns Retry-After in seconds and fails closed when Redis is unavailable', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_800_000_055_000);
    checkRateLimitMock.mockResolvedValueOnce({
      success: false,
      limit: 5,
      remaining: 0,
      resetAt: 1_800_000_060,
      storage: 'redis',
    });

    try {
      const limited = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
      expect(limited.status).toBe(429);
      expect(limited.headers.get('Retry-After')).toBe('5');
      expect(await limited.json()).toMatchObject({ retryAfter: 5 });

      checkRateLimitMock.mockResolvedValueOnce({
        success: false,
        limit: 5,
        remaining: 0,
        resetAt: 1_800_000_060,
        storage: 'unavailable',
      });
      const unavailable = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
      expect(unavailable.status).toBe(503);
      expect(unavailable.headers.get('Retry-After')).toBe('5');
      expect(await unavailable.json()).toMatchObject({ retryAfter: 5 });
    } finally {
      now.mockRestore();
    }
  });

  it('uses the persisted profile cap as prompt context and snapshots it without accepting a request override', async () => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ available_time_minutes: 30 }));

    const response = await POST(
      request({ mode: 'balanced_ai', availableTimeMinutes: 240 }) as unknown as NextRequest
    );

    expect(response.status).toBe(200);
    expect(geminiPrompt()).toContain(
      'Cada comida individual debe estimarse en no más de 30 minutos'
    );
    expect(geminiPrompt()).not.toContain('240 minutos');
    expect(JSON.stringify(geminiRequest().generationConfig.responseJsonSchema)).toContain(
      'prepMinutes'
    );
    expect(JSON.stringify(geminiRequest().generationConfig.responseJsonSchema)).not.toMatch(/"(?:minimum|maximum|minItems|maxItems|minLength|maxLength)"/);
    expect(geminiPrompt()).toContain('las cocinas favoritas, preferencias y objetivos nutricionales orientan la propuesta');
    expect(createMealPlanMock.mock.calls[0]?.[0]).toMatchObject({
      structuredPlan: { availableTimeMinutesSnapshot: 30 },
    });
  });

  it.each([
    {
      label: 'over-cap individual meal',
      change: (plan: StructuredMealPlan) => {
        plan.days[0].meals[0].prepMinutes = 31;
      },
    },
    {
      label: 'mixed valid and over-cap meals',
      change: (plan: StructuredMealPlan) => {
        plan.days[6].meals[2].prepMinutes = 31;
      },
    },
  ])('rejects a $label before persistence', async ({ change }) => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ available_time_minutes: 30 }));
    const plan = canonicalStructuredPlan();
    change(plan);
    const candidate = {
      period: plan.period,
      dayCount: plan.dayCount,
      days: plan.days.map(({ dayIndex, meals }) => ({ dayIndex, meals })),
    };
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(candidate) }] } }],
        }),
        { status: 200 }
      )
    );

    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);

    expect(response.status).toBe(502);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('instructs the model to express ingredient totals for the requested people count', async () => {
    const response = await POST(
      request({ mode: 'balanced_ai', peopleCount: 2 }) as unknown as NextRequest
    );

    expect(response.status).toBe(200);
    expect(geminiPrompt()).toContain(
      'Las cantidades numéricas deben ser el total para las 2 personas solicitadas, no una cantidad por persona.'
    );
    expect(geminiPrompt()).toContain(
      'Para cantidades desconocidas usa quantity: null y unit: null; no inventes cantidades.'
    );
  });

  it('keeps two selected diners and a proposed date without confirming the agenda, even when pantry priority is off', async () => {
    const response = await POST(request({ mode: 'menu_to_shopping', peopleCount: 2, period: 'week', proposedStartDate: '2999-01-01' }) as unknown as NextRequest);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ plan: { dayCount: 7, proposedStartDate: '2999-01-01' } });
    const saved = createMealPlanMock.mock.calls[0]?.[0] as { peopleCount: number; structuredPlan: StructuredMealPlan };
    expect(saved.peopleCount).toBe(2);
    expect(saved.structuredPlan.days.flatMap(day => day.meals)).toHaveLength(21);
    expect(saved.structuredPlan.schedule).toBeUndefined();
    expect(geminiPrompt()).toContain('total para las 2 personas');
    expect(geminiPrompt()).not.toContain('arroz real: 2 kg');
    expect(geminiPrompt()).toContain('sin priorizar la despensa');
  });

  it('rejects an impossible proposed start date before generating', async () => {
    const response = await POST(request({ proposedStartDate: '2026-02-30' }) as unknown as NextRequest);
    expect(response.status).toBe(400);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('persists a new plan without inheriting a prior schedule or portion confirmation', async () => {
    const response = await POST(
      request({
        mode: 'balanced_ai',
        period: 'week',
        peopleCount: 2,
        baseCuisine: 'Italiana',
        fusionCuisines: ['Japonesa'],
        fusionIntensity: 'alta',
        userId: 'browser-user',
        tenantId: 'browser-tenant',
      }) as unknown as NextRequest
    );

    expect(response.status).toBe(200);
    expect(createMealPlanMock).toHaveBeenCalledTimes(1);
    expect(createMealPlanMock).toHaveBeenCalledWith({
      tenantId: 'tenant-1',
      userId: 'user-1',
      peopleCount: 2,
      period: 'week',
      mode: 'balanced_ai',
      baseCuisine: 'Italiana',
      fusionCuisines: ['Japonesa'],
      fusionIntensity: 'alta',
      restrictions: [],
      expectedHardRestrictions: [],
      inventorySnapshot: { inventoryLines: ['- arroz real: 2 kg'] },
      structuredPlan: { ...canonicalStructuredPlan(), availableTimeMinutesSnapshot: null },
    });
  });

  it('keeps explicit request restrictions separate from persisted profile avoidance and snapshots trusted inventory', async () => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile());
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([profileTerm('avoid', 'Maní')]);

    const compatiblePlan = canonicalStructuredPlan();
    for (const day of compatiblePlan.days) {
      for (const meal of day.meals) {
        if (meal.mealType === 'breakfast') {
          meal.title = 'Arroz con fruta';
          meal.ingredients = [{ name: 'Arroz', quantity: 1, unit: 'taza' }];
        }
      }
    }
    const candidate = {
      period: compatiblePlan.period,
      dayCount: compatiblePlan.dayCount,
      days: compatiblePlan.days.map(({ dayIndex, meals }) => ({ dayIndex, meals })),
    };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(candidate) }] } }],
    }), { status: 200 }));

    const response = await POST(
      request({
        mode: 'balanced_ai',
        restrictions: [' Gluten ', 'gluten', 'Lácteos'],
      }) as unknown as NextRequest
    );

    expect(response.status).toBe(200);
    expect(geminiPrompt()).toContain('Evitar: Maní');
    expect(geminiPrompt()).toContain(
      'Restricciones explícitas de esta solicitud (no reemplazan el perfil persistido):\n- Gluten\n- Lácteos'
    );
    expect(createMealPlanMock).toHaveBeenCalledWith(
      expect.objectContaining({
        restrictions: ['Gluten', 'Lácteos'],
        inventorySnapshot: { inventoryLines: ['- arroz real: 2 kg'] },
        structuredPlan: { ...compatiblePlan, availableTimeMinutesSnapshot: null },
      })
    );
  });

  it('rejects unqualified oats in a plan with the bare Gluten exclusion', async () => {
    const response = await POST(request({
      mode: 'balanced_ai', restrictions: ['Gluten'],
    }) as unknown as NextRequest);
    expect(response.status).toBe(502);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('rejects another user profile and terms while allowing a missing profile to generate normally', async () => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ user_id: 'user-2' }));
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([
      profileTerm('avoid', 'Término de otro usuario', { user_id: 'user-2' }),
    ]);

    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);

    expect(response.status).toBe(409);
    expect(createMealPlanMock).not.toHaveBeenCalled();
    findCulinaryProfileByUserIdMock.mockResolvedValue(null);
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([]);
    expect((await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest)).status).toBe(200);
    expect(geminiPrompt()).toContain(
      'Perfil culinario persistido del usuario autenticado:\nSin perfil culinario configurado.'
    );
    expect(geminiPrompt()).not.toContain('Término de otro usuario');
  });

  it('adds the empty persisted inventory marker to non-inventory modes before proposing purchases', async () => {
    listInventoryItemsByTenantMock.mockResolvedValue([]);

    const response = await POST(
      request({
        mode: 'balanced_ai',
        inventory: ['ingrediente-controlado-por-el-navegador'],
      }) as unknown as NextRequest
    );

    expect(response.status).toBe(200);
    expect(listInventoryItemsByTenantMock).toHaveBeenCalledWith(
      'tenant-1',
      undefined,
      undefined,
      {},
      { tenantId: 'tenant-1', userId: 'user-1' }
    );
    expect(geminiPrompt()).toContain(
      'Inventario real disponible del hogar (base de datos, tenant autenticado):\nSin inventario persistido para este hogar.'
    );
    expect(geminiPrompt()).toContain('Sin perfil culinario configurado.');
    expect(geminiPrompt()).not.toContain('ingrediente-controlado-por-el-navegador');
  });

  it('rejects over-bounded explicit restrictions before calling Gemini or persistence', async () => {
    const response = await POST(
      request({
        restrictions: Array.from({ length: 21 }, (_, index) => `restriction-${index}`),
      }) as unknown as NextRequest
    );

    expect(response.status).toBe(400);
    const tooLongResponse = await POST(
      request({ restrictions: ['x'.repeat(101)] }) as unknown as NextRequest
    );
    expect(tooLongResponse.status).toBe(400);
    expect(createMealPlanMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    {
      label: 'persisted allergy',
      setup: () =>
        findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ allergies: ['Lácteos'] })),
      restrictions: undefined,
      ingredient: 'LACTEOS',
    },
    {
      label: 'canonical persisted allergy alias',
      setup: () =>
        findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ allergies: ['jitomates'] })),
      restrictions: undefined,
      ingredient: 'Tomates',
    },
    {
      label: 'singular persisted allergy against plural ingredient',
      setup: () =>
        findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ allergies: ['nuez'] })),
      restrictions: undefined,
      ingredient: 'nueces',
    },
    {
      label: 'persisted avoid term',
      setup: () => {
        findCulinaryProfileByUserIdMock.mockResolvedValue(profile());
        findCulinaryProfileTermsByUserIdMock.mockResolvedValue([profileTerm('avoid', 'Maní')]);
      },
      restrictions: undefined,
      ingredient: 'mani tostado',
    },
    {
      label: 'explicit request restriction',
      setup: () => undefined,
      restrictions: ['Sésamo'],
      ingredient: 'sesamo negro',
    },
    {
      label: 'persisted dietary category',
      setup: () => {
        findCulinaryProfileByUserIdMock.mockResolvedValue(profile());
        findCulinaryProfileTermsByUserIdMock.mockResolvedValue([profileTerm('avoid', 'Sin TACC')]);
      },
      restrictions: undefined,
      ingredient: 'harina de trigo',
    },
  ])(
    'rejects a generated plan containing a $label before persistence',
    async ({ setup, restrictions, ingredient }) => {
      setup();
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: structuredPlanWithIngredient(ingredient) }] } },
            ],
          }),
          { status: 200 }
        )
      );

      const response = await POST(
        request({
          mode: 'balanced_ai',
          ...(restrictions ? { restrictions } : {}),
        }) as unknown as NextRequest
      );

      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({
        error: 'El proveedor IA devolvió un plan inválido.',
      });
      expect(createMealPlanMock).not.toHaveBeenCalled();
    }
  );

  it.each([
    { allergy: 'cacahuate', ingredient: 'maní' },
    { allergy: 'cacahuete', ingredient: 'peanut' },
    { allergy: 'maní', ingredient: 'cacahuates' },
  ])(
    'rejects generated peanut synonym $ingredient for hard allergy $allergy',
    async ({ allergy, ingredient }) => {
      findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ allergies: [allergy] }));
      fetchMock.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            candidates: [
              { content: { parts: [{ text: structuredPlanWithIngredient(ingredient) }] } },
            ],
          }),
          { status: 200 }
        )
      );

      const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);

      expect(response.status).toBe(502);
      expect(createMealPlanMock).not.toHaveBeenCalled();
    }
  );

  it.each(['title', 'description'] as const)('rejects a restricted ingredient in generated meal %s even if omitted from ingredients', async (field) => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ allergies: ['Maní'] }));
    const plan = canonicalStructuredPlan();
    plan.days[0].meals[0][field] = 'Arroz con maní';
    const candidate = { period: plan.period, dayCount: plan.dayCount,
      days: plan.days.map(({ dayIndex, meals }) => ({ dayIndex, meals })) };
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(candidate) }] } }],
    }), { status: 200 }));
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(502);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('does not treat disliked ingredients as hard restrictions', async () => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(
      profile({ disliked_ingredients: ['Cilantro'] })
    );
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            { content: { parts: [{ text: structuredPlanWithIngredient('cilantro') }] } },
          ],
        }),
        { status: 200 }
      )
    );

    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);

    expect(response.status).toBe(200);
    expect(createMealPlanMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    null,
    { candidates: null },
    { candidates: [null] },
    { candidates: [{ content: { parts: [null] } }] },
    { candidates: [{ content: { parts: [{ text: 42 }] } }] },
  ])('rejects an invalid provider envelope without persisting', async (payload) => {
    fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(502);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('rejects an invalid JSON response body without persisting', async () => {
    fetchMock.mockResolvedValueOnce(new Response('{invalid', { status: 200 }));
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(502);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('accepts provider metadata and additional candidates and parts', async () => {
    const planText = structuredPlanJson();
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          modelVersion: 'test',
          candidates: [
            {
              content: {
                parts: [
                  { thought: true },
                  { text: planText.slice(0, 20), extra: true },
                  { text: planText.slice(20) },
                  {},
                ],
              },
            },
            {},
          ],
        }),
        { status: 200 }
      )
    );
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(200);
    expect(createMealPlanMock).toHaveBeenCalledTimes(1);
  });

  it.each(['headers', 'body'] as const)(
    'times out while waiting for provider %s',
    async (phase) => {
      vi.useFakeTimers();
      try {
        let providerSignal: AbortSignal | undefined;
        let notifyStarted: () => void = () => {};
        const started = new Promise<void>((resolve) => {
          notifyStarted = resolve;
        });
        fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => {
          providerSignal = init.signal ?? undefined;
          notifyStarted();
          if (phase === 'headers') return new Promise<Response>(() => {});
          return Promise.resolve({ ok: true, json: () => new Promise<unknown>(() => {}) });
        });
        const pending = POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
        await started;
        await vi.advanceTimersByTimeAsync(60_000);
        const response = await pending;
        expect(providerSignal?.aborted).toBe(true);
        expect(response.status).toBe(504);
        expect(createMealPlanMock).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    }
  );

  it.each([['fortnight', 120_000], ['month', 180_000]] as const)(
    'allows more time for %s but still cancels at its bounded deadline', async (period, timeout) => {
      vi.useFakeTimers();
      try {
        let signal: AbortSignal | undefined;
        let notify: () => void = () => {};
        const started = new Promise<void>((resolve) => { notify = resolve; });
        fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => {
          signal = init.signal ?? undefined;
          notify();
          return new Promise<Response>(() => {});
        });
        const pending = POST(request({ mode: 'balanced_ai', period }) as unknown as NextRequest);
        await started;
        await vi.advanceTimersByTimeAsync(timeout - 1);
        expect(signal?.aborted).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect((await pending).status).toBe(504);
        expect(signal?.aborted).toBe(true);
        expect(createMealPlanMock).not.toHaveBeenCalled();
        expect(fetchMock).toHaveBeenCalledTimes(1);
      } finally { vi.useRealTimers(); }
    }
  );

  it.each([['week', 7], ['fortnight', 14], ['month', 30]] as const)(
    'accepts and persists exactly one complete %s plan with the simplified wire schema', async (period, count) => {
      fetchMock.mockResolvedValueOnce(new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: structuredPlanJson(period) }] } }] }), { status: 200 }));
      const response = await POST(request({ mode: 'balanced_ai', period }) as unknown as NextRequest);
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ plan: { period, dayCount: count } });
      expect(geminiPrompt()).toContain(`dayCount ${count}`);
      expect(geminiPrompt()).toContain('Mantén el JSON compacto');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(createMealPlanMock).toHaveBeenCalledTimes(1);
    }
  );

  it.each([429, 503])('reports provider saturation or quota (%s) without retry or persistence', async (status) => {
    fetchMock.mockResolvedValueOnce(new Response('{}', { status }));
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: 'El proveedor IA está temporalmente saturado o alcanzó su límite de uso. Intenta más tarde.' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('propagates client cancellation while reading the provider body', async () => {
    const client = new AbortController();
    let notifyStarted: () => void = () => {};
    const started = new Promise<void>((resolve) => {
      notifyStarted = resolve;
    });
    let providerSignal: AbortSignal | undefined;
    fetchMock.mockImplementationOnce((_url: string, init: RequestInit) => {
      providerSignal = init.signal ?? undefined;
      return Promise.resolve({
        ok: true,
        json: () => {
          notifyStarted();
          return new Promise<unknown>(() => {});
        },
      });
    });
    const incoming = new Request(request({ mode: 'balanced_ai' }), { signal: client.signal });
    const pending = POST(incoming as NextRequest);
    await started;
    client.abort();
    const response = await pending;
    expect(providerSignal?.aborted).toBe(true);
    expect(response.status).toBe(502);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('does not call the provider for an already cancelled client', async () => {
    const client = new AbortController();
    client.abort();
    const incoming = new Request(request({ mode: 'balanced_ai' }), { signal: client.signal });
    const response = await POST(incoming as NextRequest);
    expect(response.status).toBe(502);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('does not persist malformed Gemini output', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'not valid JSON' }] } }] }),
        { status: 200 }
      )
    );

    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);

    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: 'El proveedor IA devolvió un plan inválido.' });
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('does not persist semantic-invalid Gemini output', async () => {
    const invalidPlan = JSON.parse(structuredPlanJson()) as {
      days: Array<{ meals: Array<{ mealType: string }> }>;
    };
    invalidPlan.days[0].meals[2].mealType = 'lunch';
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(invalidPlan) }] } }],
        }),
        { status: 200 }
      )
    );

    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);

    expect(response.status).toBe(502);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('does not persist a plan with the wrong period day count', async () => {
    const invalidPlan = JSON.parse(structuredPlanJson()) as {
      dayCount: number;
      days: unknown[];
    };
    invalidPlan.dayCount = 6;
    invalidPlan.days = invalidPlan.days.slice(0, 6);
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify(invalidPlan) }] } }],
        }),
        { status: 200 }
      )
    );

    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);

    expect(response.status).toBe(502);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('returns a controlled 500 when persistence fails', async () => {
    createMealPlanMock.mockRejectedValueOnce(new Error('database unavailable'));

    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'No se pudo guardar el menú generado.' });
  });

  it('returns a safe unauthorized response without loading persisted context or calling Gemini', async () => {
    requireUserMock.mockRejectedValue(new Error('Unauthorized'));

    const response = await POST(request({ mode: 'inventory_to_menu' }) as unknown as NextRequest);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Unauthorized' });
    expect(listInventoryItemsByTenantMock).not.toHaveBeenCalled();
    expect(findCulinaryProfileByUserIdMock).not.toHaveBeenCalled();
    expect(findCulinaryProfileTermsByUserIdMock).not.toHaveBeenCalled();
    expect(createMealPlanMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('returns a safe unauthorized response when the authenticated user lacks tenant context', async () => {
    requireUserMock.mockResolvedValue({ id: 'user-1', tenant: null });

    const response = await POST(request({ mode: 'inventory_to_menu' }) as unknown as NextRequest);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: 'Unauthorized' });
    expect(listInventoryItemsByTenantMock).not.toHaveBeenCalled();
    expect(createMealPlanMock).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('returns conflict if restrictions change before the locked insert', async () => {
    createMealPlanMock.mockResolvedValueOnce(null);
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'MEAL_PLAN_RESTRICTIONS_CHANGED' });
  });

  it('handles a failed profile read before calling the provider', async () => {
    findCulinaryProfileByUserIdMock.mockRejectedValueOnce(new Error('database unavailable'));
    const response = await POST(request({ mode: 'balanced_ai' }) as unknown as NextRequest);
    expect(response.status).toBe(500);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

});

describe('GET /api/meal-plan', () => {
  beforeEach(() => {
    requireUserMock.mockReset();
    findLatestMealPlanByUserAndTenantMock.mockReset();
    findCulinaryProfileByUserIdMock.mockReset();
    findCulinaryProfileTermsByUserIdMock.mockReset();
    findCulinaryProfileByUserIdMock.mockResolvedValue(null);
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([]);
    requireUserMock.mockResolvedValue({
      id: 'user-1',
      email: 'user@example.test',
      fullName: null,
      tenant: {
        tenantId: 'tenant-1',
        role: 'owner',
        tenantType: 'home',
        onboardingCompleted: true,
      },
      termsAcceptedAt: null,
      termsVersion: null,
      onboardingCompleted: true,
    });
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(null);
  });

  it('returns the latest validated canonical plan and rendered content', async () => {
    const storedPlan = canonicalStructuredPlan();
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(
      mealPlanRow({ calendar_payload: storedPlan })
    );

    const response = await GET(getRequest() as unknown as NextRequest);

    expect(response.status).toBe(200);
    expect(findLatestMealPlanByUserAndTenantMock).toHaveBeenCalledWith('user-1', 'tenant-1');
    expect(await response.json()).toEqual({
      plan: storedPlan,
      content:
        'Lunes\nDesayuno: Avena con fruta (20 min estimados) (1 taza Avena)\nAlmuerzo: Arroz con verduras (30 min estimados) — Plato principal (Arroz real)\nCena: Sopa liviana (25 min estimados) (Calabaza)\n\n' +
        'Martes\nDesayuno: Avena con fruta (20 min estimados) (1 taza Avena)\nAlmuerzo: Arroz con verduras (30 min estimados) — Plato principal (Arroz real)\nCena: Sopa liviana (25 min estimados) (Calabaza)\n\n' +
        'Miércoles\nDesayuno: Avena con fruta (20 min estimados) (1 taza Avena)\nAlmuerzo: Arroz con verduras (30 min estimados) — Plato principal (Arroz real)\nCena: Sopa liviana (25 min estimados) (Calabaza)\n\n' +
        'Jueves\nDesayuno: Avena con fruta (20 min estimados) (1 taza Avena)\nAlmuerzo: Arroz con verduras (30 min estimados) — Plato principal (Arroz real)\nCena: Sopa liviana (25 min estimados) (Calabaza)\n\n' +
        'Viernes\nDesayuno: Avena con fruta (20 min estimados) (1 taza Avena)\nAlmuerzo: Arroz con verduras (30 min estimados) — Plato principal (Arroz real)\nCena: Sopa liviana (25 min estimados) (Calabaza)\n\n' +
        'Sábado\nDesayuno: Avena con fruta (20 min estimados) (1 taza Avena)\nAlmuerzo: Arroz con verduras (30 min estimados) — Plato principal (Arroz real)\nCena: Sopa liviana (25 min estimados) (Calabaza)\n\n' +
        'Domingo\nDesayuno: Avena con fruta (20 min estimados) (1 taza Avena)\nAlmuerzo: Arroz con verduras (30 min estimados) — Plato principal (Arroz real)\nCena: Sopa liviana (25 min estimados) (Calabaza)',
      id: 'meal-plan-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      peopleCount: 4,
      period: 'week',
      mode: 'inventory_to_menu',
      baseCuisine: 'Latinoamericana',
      fusionCuisines: [],
      fusionIntensity: 'media',
      restrictions: [],
    });
  });

  it('keeps historical plans without estimates readable despite a changed current time cap', async () => {
    const legacy = JSON.parse(structuredPlanJson()) as {
      days: Array<{ meals: Array<{ prepMinutes?: number }> }>;
    };
    for (const day of legacy.days) {
      for (const meal of day.meals) delete meal.prepMinutes;
    }
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ available_time_minutes: 1 }));
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(
      mealPlanRow({ calendar_payload: legacy })
    );

    const response = await GET(getRequest() as unknown as NextRequest);
    const body = (await response.json()) as { content: string; plan: StructuredMealPlan };

    expect(response.status).toBe(200);
    expect(body.plan.days[0].meals[0].prepMinutes).toBeNull();
    expect(body.content).toContain('tiempo no estimado');
  });

  it('does not invalidate a saved plan when only taste preferences change', async () => {
    const storedPlan = canonicalStructuredPlan();
    const saved = mealPlanRow({ calendar_payload: storedPlan });
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile());
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([profileTerm('prefer', 'Picante')]);
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(saved);

    const response = await GET(getRequest() as unknown as NextRequest);
    const body = (await response.json()) as { plan: StructuredMealPlan };

    expect(response.status).toBe(200);
    expect(body.plan).toEqual(storedPlan);
    expect(saved.calendar_payload).toEqual(storedPlan);
    expect(createMealPlanMock).not.toHaveBeenCalled();
    expect(findLatestMealPlanByUserAndTenantMock).toHaveBeenCalledTimes(1);
  });

  it('does not invalidate an estimated saved plan when available time decreases', async () => {
    const storedPlan = canonicalStructuredPlan();
    const saved = mealPlanRow({ calendar_payload: storedPlan });
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ available_time_minutes: 1 }));
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(saved);

    const response = await GET(getRequest() as unknown as NextRequest);
    const body = (await response.json()) as { plan: StructuredMealPlan };

    expect(response.status).toBe(200);
    expect(body.plan).toEqual(storedPlan);
    expect(body.plan.days[0].meals[0].prepMinutes).toBe(storedPlan.days[0].meals[0].prepMinutes);
    expect(saved.calendar_payload).toEqual(storedPlan);
    expect(createMealPlanMock).not.toHaveBeenCalled();
    expect(findLatestMealPlanByUserAndTenantMock).toHaveBeenCalledTimes(1);
  });

  it('uses safe defaults for missing legacy metadata without exposing the database row', async () => {
    const storedPlan = canonicalStructuredPlan();
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(
      mealPlanRow({
        calendar_payload: storedPlan,
        people_count: 0,
        base_cuisine: '',
        fusion_cuisines: null as unknown as string[],
        fusion_intensity: null as unknown as 'media',
        restrictions: null as unknown as string[],
      })
    );

    const response = await GET(getRequest() as unknown as NextRequest);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      peopleCount: 4,
      period: 'week',
      mode: 'inventory_to_menu',
      baseCuisine: 'Latinoamericana',
      fusionCuisines: [],
      fusionIntensity: 'media',
      restrictions: [],
    });
  });

  it.each([
    {
      label: 'current profile allergy',
      setup: () =>
        findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ allergies: ['Maní'] })),
      ingredient: 'Manis tostados',
    },
    {
      label: 'current profile avoid term',
      setup: () => {
        findCulinaryProfileByUserIdMock.mockResolvedValue(profile());
        findCulinaryProfileTermsByUserIdMock.mockResolvedValue([profileTerm('avoid', 'Sésamo')]);
      },
      ingredient: 'Sésamo negro',
    },
    {
      label: 'current profile dietary category',
      setup: () => {
        findCulinaryProfileByUserIdMock.mockResolvedValue(profile());
        findCulinaryProfileTermsByUserIdMock.mockResolvedValue([profileTerm('avoid', 'Sin TACC')]);
      },
      ingredient: 'harina de trigo',
    },
  ])(
    'rejects a saved plan conflicting with $label without exposing or mutating history',
    async ({ setup, ingredient }) => {
      setup();
      const storedPlan = parseStructuredMealPlanValue(
        JSON.parse(structuredPlanWithIngredient(ingredient)) as unknown,
        'week'
      );
      if (!storedPlan.success) throw new Error('Expected valid stored plan fixture');
      const saved = mealPlanRow({ calendar_payload: storedPlan.plan });
      findLatestMealPlanByUserAndTenantMock.mockResolvedValue(saved);

      const response = await GET(getRequest() as unknown as NextRequest);

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: 'MEAL_PLAN_RESTRICTIONS_CHANGED',
        code: 'MEAL_PLAN_RESTRICTIONS_CHANGED',
      });
      expect(findLatestMealPlanByUserAndTenantMock).toHaveBeenCalledWith('user-1', 'tenant-1');
      expect(findCulinaryProfileByUserIdMock).toHaveBeenCalledWith('user-1', 'tenant-1');
      expect(findCulinaryProfileTermsByUserIdMock).toHaveBeenCalledWith('user-1', 'tenant-1');
      expect(response.headers.get('content-type')).toContain('application/json');
      expect(createMealPlanMock).not.toHaveBeenCalled();
      expect(findLatestMealPlanByUserAndTenantMock).toHaveBeenCalledTimes(1);
      expect(saved.calendar_payload).toEqual(storedPlan.plan);
    }
  );

  it.each(['title', 'description'] as const)('rejects a stored plan with a restricted meal %s', async (field) => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ allergies: ['Maní'] }));
    const storedPlan = canonicalStructuredPlan();
    storedPlan.days[0].meals[0][field] = 'Arroz con cacahuate';
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(mealPlanRow({ calendar_payload: storedPlan }));
    const response = await GET(getRequest() as unknown as NextRequest);
    expect(response.status).toBe(409);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('returns a saved plan that does not conflict with current profile restrictions', async () => {
    const storedPlan = canonicalStructuredPlan();
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ allergies: ['Maní'] }));
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([profileTerm('avoid', 'Sésamo')]);
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(
      mealPlanRow({ calendar_payload: storedPlan, inventory_snapshot: { evaluatedHardRestrictions: ['Maní', 'Sésamo'] } })
    );

    const response = await GET(getRequest() as unknown as NextRequest);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(expect.objectContaining({ plan: storedPlan }));
    expect(findCulinaryProfileByUserIdMock).toHaveBeenCalledWith('user-1', 'tenant-1');
    expect(findCulinaryProfileTermsByUserIdMock).toHaveBeenCalledWith('user-1', 'tenant-1');
  });

  it('returns null content and plan when no persisted meal plan exists', async () => {
    const response = await GET(getRequest() as unknown as NextRequest);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ plan: null, content: null });
  });

  it('returns a controlled 500 for a corrupted persisted plan', async () => {
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(
      mealPlanRow({ calendar_payload: { period: 'week', dayCount: 7, days: [] } })
    );

    const response = await GET(getRequest() as unknown as NextRequest);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'No se pudo recuperar el menú guardado.' });
  });

  it('returns a controlled 500 when querying the persisted plan fails', async () => {
    findLatestMealPlanByUserAndTenantMock.mockRejectedValue(new Error('database unavailable'));

    const response = await GET(getRequest() as unknown as NextRequest);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ error: 'No se pudo recuperar el menú guardado.' });
  });

  it('does not retrieve another user plan in the authenticated tenant', async () => {
    requireUserMock.mockResolvedValue({
      id: 'user-2',
      tenant: {
        tenantId: 'tenant-1',
        role: 'member',
        tenantType: 'home',
        onboardingCompleted: true,
      },
    });
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(null);

    const response = await GET(
      new Request('https://app.example.test/api/meal-plan?userId=user-1') as unknown as NextRequest
    );

    expect(response.status).toBe(200);
    expect(findLatestMealPlanByUserAndTenantMock).toHaveBeenCalledWith('user-2', 'tenant-1');
    expect(await response.json()).toEqual({ plan: null, content: null });
  });

  it('does not retrieve a plan from another tenant', async () => {
    requireUserMock.mockResolvedValue({
      id: 'user-1',
      tenant: {
        tenantId: 'tenant-2',
        role: 'member',
        tenantType: 'home',
        onboardingCompleted: true,
      },
    });
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(null);

    const response = await GET(
      new Request(
        'https://app.example.test/api/meal-plan?tenantId=tenant-1'
      ) as unknown as NextRequest
    );

    expect(response.status).toBe(200);
    expect(findLatestMealPlanByUserAndTenantMock).toHaveBeenCalledWith('user-1', 'tenant-2');
    expect(await response.json()).toEqual({ plan: null, content: null });
  });

  it('requires a fresh menu when an unknown new restriction was not evaluated even without a literal conflict', async () => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ allergies: ['new medical restriction'] }));
    findLatestMealPlanByUserAndTenantMock.mockResolvedValue(mealPlanRow({
      calendar_payload: canonicalStructuredPlan(), inventory_snapshot: { evaluatedHardRestrictions: [] },
    }));
    expect((await GET(getRequest() as unknown as NextRequest)).status).toBe(409);
    expect(createMealPlanMock).not.toHaveBeenCalled();
  });

  it('loads only the requested scoped plan, never the latest as fallback', async () => {
    const id = '00000000-0000-4000-8000-000000000010';
    const request = new Request('https://app.example.test/api/meal-plan?mealPlanId=' + id);
    findMealPlanByIdForUserAndTenantMock.mockResolvedValue(mealPlanRow({ id, calendar_payload: canonicalStructuredPlan() }));
    const response = await GET(request as unknown as NextRequest);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ id });
    expect(findMealPlanByIdForUserAndTenantMock).toHaveBeenCalledWith(id, 'user-1', 'tenant-1');
    expect(findLatestMealPlanByUserAndTenantMock).not.toHaveBeenCalled();
    findMealPlanByIdForUserAndTenantMock.mockResolvedValue(null);
    expect((await GET(request as unknown as NextRequest)).status).toBe(404);
  });

});
