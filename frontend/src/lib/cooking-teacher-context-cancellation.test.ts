import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCookingSession: vi.fn(),
  findPersistentRecipeVersion: vi.fn(),
  findOwnRecipeHistoryForTutor: vi.fn(),
  findCulinaryProfileByUserAndTenant: vi.fn(),
  listInventoryItemsByTenant: vi.fn(),
  findCulinaryProfileTermsByUserId: vi.fn(),
}));

vi.mock('@/lib/db/repositories/cookingSessionRepository', () => ({
  getCookingSession: mocks.getCookingSession,
}));
vi.mock('@/lib/db/repositories/recipeRepository', () => ({
  findPersistentRecipeVersion: mocks.findPersistentRecipeVersion,
  findOwnRecipeHistoryForTutor: mocks.findOwnRecipeHistoryForTutor,
}));
vi.mock('@/lib/db/repositories/culinaryProfileRepository', () => ({
  findCulinaryProfileByUserAndTenant: mocks.findCulinaryProfileByUserAndTenant,
  findCulinaryProfileTermsByUserId: mocks.findCulinaryProfileTermsByUserId,
}));
vi.mock('@/lib/db/repositories/inventoryRepository', () => ({
  listInventoryItemsByTenant: mocks.listInventoryItemsByTenant,
}));

const { loadCookingTeacherContext, loadStandaloneCookingTeacherContext, loadGeneratedCookingTeacherContext } = await import('./cooking-teacher-context');

function observeAbort(signal: AbortSignal | undefined, onAbort: () => void): void {
  if (!signal) throw new Error('Expected a linked cancellation signal.');
  if (signal.aborted) onAbort();
  else signal.addEventListener('abort', onAbort, { once: true });
}

describe('loadCookingTeacherContext cancellation', () => {
  it('aborts sibling context queries and waits for them after one query fails', async () => {
    const session = {
      id: 'session-1',
      tenant_id: 'tenant-1',
      user_id: 'user-1',
      status: 'active',
      current_step: 1,
      total_steps: 1,
      meal_type: 'lunch',
      day_index: 1,
      recipe_id: 'recipe-1',
      recipe_version_id: 'version-1',
      instruction_snapshot: {},
    };
    mocks.getCookingSession.mockResolvedValue(session);
    const aborted = new Set<string>();
    const delayed = () =>
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), 5);
      });
    mocks.findPersistentRecipeVersion.mockImplementation(
      (
        _recipeId: string,
        _versionId: string,
        _scope: unknown,
        _timeout: number,
        options: { signal?: AbortSignal }
      ) => {
        observeAbort(options.signal, () => aborted.add('recipe'));
        return delayed();
      }
    );
    mocks.listInventoryItemsByTenant.mockImplementation(
      (_tenantId: string, _limit: number, _timeout: number, options: { signal?: AbortSignal }) => {
        observeAbort(options.signal, () => aborted.add('inventory'));
        return delayed();
      }
    );
    mocks.findCulinaryProfileTermsByUserId.mockImplementation(
      (_userId: string, _tenantId: string, _timeout: number, options: { signal?: AbortSignal }) => {
        observeAbort(options.signal, () => aborted.add('terms'));
        return delayed();
      }
    );
    const failure = new Error('profile query failed');
    mocks.findCulinaryProfileByUserAndTenant.mockRejectedValue(failure);

    const deadlineAt = Date.now() + 1_000;
    await expect(
      loadCookingTeacherContext('session-1', 'tenant-1', 'user-1', { deadlineAt })
    ).rejects.toBe(failure);

    expect(mocks.getCookingSession).toHaveBeenCalledWith(
      'session-1',
      'tenant-1',
      'user-1',
      expect.any(Number),
      { deadlineAt }
    );
    expect(mocks.listInventoryItemsByTenant).toHaveBeenCalledWith(
      'tenant-1',
      500,
      expect.any(Number),
      { signal: expect.any(AbortSignal) as unknown as AbortSignal, deadlineAt },
      { tenantId: 'tenant-1', userId: 'user-1' }
    );
    const timeout = mocks.listInventoryItemsByTenant.mock.calls.at(-1)?.[2] as number;
    expect(timeout).toBeGreaterThan(0);
    expect(timeout).toBeLessThanOrEqual(1_000);

    expect(aborted).toEqual(new Set(['recipe', 'inventory', 'terms']));
  });
});

describe('standalone teacher context', () => {
  const version = {id:'v1',recipe_id:'r1',tenant_id:'t1',user_id:'u1',version_number:1,title:'Arroz',instructions:'1. Dorar.\n2. Cocer.',servings:2,ingredients:[{name:'Arroz',quantity:'100',unit:'g'}]};
  const profile = {tenant_id:'t1',user_id:'u1',level:'beginner',available_time_minutes:30,disliked_ingredients:[],allergies:[],household_members:[]};
  function setup() {
    vi.resetAllMocks();
    mocks.findPersistentRecipeVersion.mockResolvedValue(version);
    mocks.findCulinaryProfileByUserAndTenant.mockResolvedValue(profile);
    mocks.findCulinaryProfileTermsByUserId.mockResolvedValue([]);
    mocks.listInventoryItemsByTenant.mockResolvedValue([]);
  }
  it('uses the selected authorized version and its exact second step with no persisted session', async () => {
    setup();
    const context=await loadStandaloneCookingTeacherContext('r1','v1',2,'t1','u1');
    expect(context).toMatchObject({session:{standalone:true,mealType:null,dayIndex:null,currentStep:2,totalSteps:2},operationalStep:{index:2,instruction:'Cocer.'},restrictions:{status:'clear'}});
    expect(mocks.getCookingSession).not.toHaveBeenCalled();
    expect(mocks.findPersistentRecipeVersion).toHaveBeenCalledWith('r1','v1',{tenantId:'t1',userId:'u1'},expect.any(Number),expect.any(Object));
  });
  it('fails closed on foreign versions, missing step or changed restrictions', async () => {
    setup();
    expect(await loadStandaloneCookingTeacherContext('r1','v1',3,'t1','u1')).toBeNull();
    mocks.findPersistentRecipeVersion.mockResolvedValueOnce({...version,tenant_id:'other'});
    expect(await loadStandaloneCookingTeacherContext('r1','v1',1,'t1','u1')).toBeNull();
    mocks.findCulinaryProfileByUserAndTenant.mockResolvedValueOnce({...profile,allergies:['Arroz']});
    expect(await loadStandaloneCookingTeacherContext('r1','v1',1,'t1','u1')).toMatchObject({restrictions:{status:'blocked'}});
  });
});

describe('generated recipe tutor', () => {
  const id='00000000-0000-4000-8000-000000000001';
  const preparation='1. Dorar.\n2. Cocer.';
  const history={id,tenant_id:'t1',user_id:'u1',recipe_title:'Arroz',created_at:'2026-12-08',recipe_payload:{title:'Arroz',peopleCount:2,preparation,full_recipe:'Arroz\n\nINGREDIENTES\n- 100 g Arroz\n\nPREPARACIÓN\n'+preparation,structuredIngredients:[{name:'Arroz',quantity:100,unit:'g'}]}};
  function setup(){
    vi.resetAllMocks();
    mocks.findOwnRecipeHistoryForTutor.mockResolvedValue(history);
    mocks.findCulinaryProfileByUserAndTenant.mockResolvedValue({tenant_id:'t1',user_id:'u1',level:'beginner',available_time_minutes:30,disliked_ingredients:[],allergies:[],household_members:[]});
    mocks.findCulinaryProfileTermsByUserId.mockResolvedValue([]);
    mocks.listInventoryItemsByTenant.mockResolvedValue([]);
  }
  it('uses a canonical own history preparation without saving or creating a cooking session',async()=>{
    setup();
    expect(await loadGeneratedCookingTeacherContext(id,2,'t1','u1')).toMatchObject({session:{standalone:true,currentStep:2,totalSteps:2},operationalStep:{instruction:'Cocer.'},recipe:{title:'Arroz',servings:2}});
    expect(mocks.getCookingSession).not.toHaveBeenCalled();
    expect(mocks.findPersistentRecipeVersion).not.toHaveBeenCalled();
  });
  it('rejects a different owner, incomplete history, mismatched preparation or invalid step',async()=>{
    setup();
    mocks.findOwnRecipeHistoryForTutor.mockResolvedValueOnce({...history,user_id:'u2'});
    expect(await loadGeneratedCookingTeacherContext(id,1,'t1','u1')).toBeNull();
    mocks.findOwnRecipeHistoryForTutor.mockResolvedValueOnce({...history,recipe_payload:{...history.recipe_payload,peopleCount:undefined}});
    expect(await loadGeneratedCookingTeacherContext(id,1,'t1','u1')).toBeNull();
    mocks.findOwnRecipeHistoryForTutor.mockResolvedValueOnce({...history,recipe_payload:{...history.recipe_payload,preparation:'Injected'}});
    expect(await loadGeneratedCookingTeacherContext(id,1,'t1','u1')).toBeNull();
    expect(await loadGeneratedCookingTeacherContext(id,3,'t1','u1')).toBeNull();
  });
});
