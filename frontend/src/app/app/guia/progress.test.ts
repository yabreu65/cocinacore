import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadGuideProgress } from './progress';
afterEach(() => vi.unstubAllGlobals());
function mockResponses(values: Record<string, unknown>) {
  vi.stubGlobal('fetch', vi.fn(async (path: string) => {
    if (!(path in values)) return new Response('{}', { status: 503 });
    return Response.json(values[path]);
  }));
}
describe('guide progress', () => {
  it('distinguishes empty data from unavailable data', async () => {
    mockResponses({'/api/dashboard': { onboardingCompleted: false }, '/api/inventory': {items: []}, '/api/shopping-list/budget': {settings: null}, '/api/meal-plan': {plan: null}});
    expect((await loadGuideProgress(new AbortController().signal)).steps).toEqual([false,false,false,false,false,null]);
  });
  it('counts valid food prices and excludes household articles', async () => {
    mockResponses({'/api/dashboard': {onboardingCompleted:true}, '/api/inventory': {items:[{estimated_unit_price:100,price_currency:'ARS',price_reference_quantity:1,price_reference_unit:'kg'}, {item_kind:'household'}]}, '/api/shopping-list/budget': {settings:{weekly:'100',monthly:null}}, '/api/meal-plan': {plan:{}}, '/api/shopping-list': {items:[{}]}});
    const result = await loadGuideProgress(new AbortController().signal);
    expect(result.steps).toEqual([true,true,true,true,true,true]);
    expect(result.prices).toEqual({known:1,total:1});
  });
  it('does not count unconfirmed legacy prices or future fortnight', async () => {
    mockResponses({'/api/inventory': {items:[{estimated_unit_price:100}]}, '/api/shopping-list/budget': {settings:{weekly:null,monthly:null,fortnight:'100',fortnightStart:'2099-01-01',timeZone:'America/Argentina/Buenos_Aires'}}});
    expect((await loadGuideProgress(new AbortController().signal)).steps).toEqual([null,true,false,false,null,null]);
  });
});
