import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RecipeInventoryItemRow, UserCulinaryProfileRow } from '@/lib/db/types';
import type { UserCulinaryProfileTermWithLabel } from '@/lib/db/repositories/culinaryProfileRepository';

const listInventoryItemsByTenantMock = vi.fn();
const findCulinaryProfileByUserIdMock = vi.fn();
const findCulinaryProfileTermsByUserIdMock = vi.fn();

vi.mock('@/lib/db/repositories/inventoryRepository', () => ({
  listInventoryItemsByTenant: listInventoryItemsByTenantMock,
}));
vi.mock('@/lib/db/repositories/culinaryProfileRepository', () => ({
  findCulinaryProfileByUserId: findCulinaryProfileByUserIdMock,
  findCulinaryProfileTermsByUserId: findCulinaryProfileTermsByUserIdMock,
}));

const { loadPersistedRecipeContext } = await import('./persisted-context');

function inventory(overrides: Partial<RecipeInventoryItemRow> = {}): RecipeInventoryItemRow {
  return {
    id: 'item-1',
    tenant_id: 'tenant-1',
    user_id: 'user-1',
    ingredient_name: 'Tomate',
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

function term(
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

describe('loadPersistedRecipeContext', () => {
  beforeEach(() => {
    listInventoryItemsByTenantMock.mockReset();
    findCulinaryProfileByUserIdMock.mockReset();
    findCulinaryProfileTermsByUserIdMock.mockReset();
    listInventoryItemsByTenantMock.mockResolvedValue([]);
    findCulinaryProfileByUserIdMock.mockResolvedValue(null);
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([]);
  });

  it('passes declared equipment to the recipe generation context', async () => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ kitchen_equipment: ['pressure_cooker', 'microwave'] }));
    const context = await loadPersistedRecipeContext('user-1', 'tenant-1');
    expect(context.profileContext).toContain('Equipos declarados disponibles: Microondas, Olla a presión');
  });

  it('loads only exact tenant inventory and preserves quantity, unit, and retrieval names', async () => {
    listInventoryItemsByTenantMock.mockResolvedValue([
      inventory({ user_id: 'user-2' }),
      inventory({ id: 'other-tenant', tenant_id: 'tenant-2', ingredient_name: 'Dato ajeno' }),
      inventory({ id: 'unknown', ingredient_name: 'Lentejas', quantity: null, unit: null }),
    ]);

    const context = await loadPersistedRecipeContext('user-1', 'tenant-1');

    expect(listInventoryItemsByTenantMock).toHaveBeenCalledWith(
      'tenant-1',
      undefined,
      undefined,
      {},
      { tenantId: 'tenant-1', userId: 'user-1' }
    );
    expect(context.inventoryLines).toEqual([
      '- tomate: 2 kg',
      '- lentejas: cantidad no especificada',
    ]);
    expect(context.inventoryNames).toEqual(['tomate', 'lentejas']);
    expect(context.inventoryContext).not.toContain('Dato ajeno');
  });

  it('bounds inventory context to 30 lines and 12 retrieval names', async () => {
    listInventoryItemsByTenantMock.mockResolvedValue(
      Array.from({ length: 35 }, (_, index) =>
        inventory({ id: `item-${index}`, ingredient_name: `Ingrediente ${index}` })
      )
    );

    const context = await loadPersistedRecipeContext('user-1', 'tenant-1');

    expect(context.inventoryLines).toHaveLength(30);
    expect(context.inventoryNames).toHaveLength(12);
    expect(context.inventoryContext.length).toBeLessThanOrEqual(6000);
  });

  it('accepts profile data only when both user and tenant match, and excludes other-user terms', async () => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile());
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([
      term('identity', 'Mediterránea'),
      term('prefer', 'Legumbres'),
      term('avoid', 'Maní'),
      term('goal', 'Rápido'),
      term('avoid', 'Dato de otro usuario', { user_id: 'user-2' }),
    ]);

    const context = await loadPersistedRecipeContext('user-1', 'tenant-1');

    expect(findCulinaryProfileByUserIdMock).toHaveBeenCalledWith('user-1', 'tenant-1');
    expect(findCulinaryProfileTermsByUserIdMock).toHaveBeenCalledWith('user-1', 'tenant-1');
    expect(context.profile).toEqual({
      identity: ['Mediterránea'],
      preferred: ['Legumbres'],
      avoid: ['Maní'],
      goals: ['Rápido'],
      level: 'Intermedio',
    });
    expect(context.profileContext).not.toContain('Dato de otro usuario');
  });

  it('formats persisted profile context with household aggregates and no member names', async () => {
    interface PersistedHouseholdMember {
      name: string;
      ageGroup: 'adult' | 'teen' | 'child';
    }
    interface PersistedProfileFixture extends UserCulinaryProfileRow {
      available_time_minutes: number;
      allergies: string[];
      disliked_ingredients: string[];
      household_members: PersistedHouseholdMember[];
    }

    const persistedProfile: PersistedProfileFixture = {
      ...profile(),
      available_time_minutes: 45,
      allergies: ['Maní'],
      disliked_ingredients: ['Cilantro'],
      household_members: [
        { name: 'Ana Persistida', ageGroup: 'adult' },
        { name: 'Luis Persistido', ageGroup: 'adult' },
        { name: 'Nora Persistida', ageGroup: 'teen' },
        { name: 'Eva Persistida', ageGroup: 'child' },
      ],
    };
    findCulinaryProfileByUserIdMock.mockResolvedValue(persistedProfile);
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([]);

    const context = await loadPersistedRecipeContext('user-1', 'tenant-1');

    expect(context.profileContext).toContain('Hogar: 2 adultos, 1 adolescente, 1 niño');
    expect(context.profileContext).toMatch(/(?:tiempo habitual|tiempo disponible)[^\n]*45/i);
    expect(context.profileContext).toMatch(/(?:alergias?|restricciones específicas)[^\n]*Maní/i);
    expect(context.profileContext).toMatch(/(?:no me gusta|disgustos?)[^\n]*Cilantro/i);
    for (const memberName of persistedProfile.household_members.map(({ name }) => name)) {
      expect(context.profileContext).not.toContain(memberName);
    }
  });

  it('returns neutral markers for an absent profile, but rejects mismatched profile scope', async () => {
    findCulinaryProfileByUserIdMock.mockResolvedValue(null);
    findCulinaryProfileTermsByUserIdMock.mockResolvedValue([]);

    const context = await loadPersistedRecipeContext('user-1', 'tenant-1');

    expect(context.inventoryLines).toEqual([]);
    expect(context.inventoryNames).toEqual([]);
    expect(context.inventoryContext).toBe('Sin inventario persistido para este hogar.');
    expect(context.profile).toBeNull();
    expect(context.profileContext).toBe('Sin perfil culinario configurado.');

    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ user_id: 'user-2' }));
    await expect(loadPersistedRecipeContext('user-1', 'tenant-1')).rejects.toThrow('Invalid persisted culinary profile');
    findCulinaryProfileByUserIdMock.mockResolvedValue(profile({ tenant_id: 'tenant-2' }));
    await expect(loadPersistedRecipeContext('user-1', 'tenant-1')).rejects.toThrow('Invalid persisted culinary profile');
  });
});

describe('quick recipe inventory context',()=>{
it('excludes expired, invalid, empty, unknown and foreign lots only in quick mode',async()=>{
 listInventoryItemsByTenantMock.mockResolvedValue([
 inventory(),
 inventory({ingredient_name:'vencido',expiration_date:'2000-01-01'}),
 inventory({ingredient_name:'inválido',expiration_date:'invalid'}),
 inventory({ingredient_name:'agotado',quantity:'0'}),
 inventory({ingredient_name:'incierto',quantity:null}),
 inventory({ingredient_name:'ajeno',tenant_id:'other'}),
 ]);
 findCulinaryProfileByUserIdMock.mockResolvedValue(null);
 findCulinaryProfileTermsByUserIdMock.mockResolvedValue([]);
 const context=await loadPersistedRecipeContext('user-1','tenant-1',true);
 expect(context.inventoryLines).toEqual(['- tomate: 2 kg']);
 expect(context.quickLots).toHaveLength(1);
});
});
