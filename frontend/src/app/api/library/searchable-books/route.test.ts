import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks=vi.hoisted(()=>({requireUser:vi.fn(),list:vi.fn(),selection:vi.fn()}));
vi.mock('@/lib/auth/server',()=>({requireUser:mocks.requireUser}));
vi.mock('@/lib/db/repositories/bookChunkRepository',()=>({listSearchableBooks:mocks.list,listCatalogSelection:mocks.selection}));
import {GET} from './route';
const request=new NextRequest('http://localhost/api/library/searchable-books?tenantId=foreign');
describe('searchable book catalog',()=>{
  beforeEach(()=>{vi.resetAllMocks();vi.stubEnv('EMBEDDING_PROVIDER',undefined);});
  it('rejects unauthenticated requests before accessing the catalog',async()=>{
    mocks.requireUser.mockRejectedValue(new Error('Unauthorized'));
    expect((await GET(request)).status).toBe(401);
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it('uses only session identity and exposes minimal metadata with no-store',async()=>{
    mocks.requireUser.mockResolvedValue({id:'u1',tenant:{tenantId:'t1'}});
    mocks.list.mockResolvedValue([{id:'book',title:'Salsas',library:'private',storage_path:'not public',tenant_id:'t1'}]);
    const response=await GET(request);
    expect(mocks.list).toHaveBeenCalledWith({tenantId:'t1',userId:'u1'},undefined);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({books:[{id:'book',title:'Salsas',library:'private'}]});
  });
  it('loads exactly the authenticated global selection; no-store and no internal metadata',async()=>{
    const id='00000000-0000-4000-8000-000000000001';
    mocks.requireUser.mockResolvedValue({id:'u1',tenant:{tenantId:'t1'}});
    mocks.selection.mockResolvedValue([{id,title:'Global',library:'global',storage_path:'secret'}]);
    const response=await GET(new NextRequest('http://localhost/api/library/searchable-books?source=catalog&bookId='+id+'&tenantId=foreign'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({books:[{id,title:'Global',library:'global'}]});
    expect(mocks.selection).toHaveBeenCalledWith({tenantId:'t1',userId:'u1'},[id],undefined,expect.any(Object));
    expect(mocks.list).not.toHaveBeenCalled();
  });
  it('fails closed on missing, private or malformed selected IDs',async()=>{
    const id='00000000-0000-4000-8000-000000000001';
    mocks.requireUser.mockResolvedValue({id:'u1',tenant:{tenantId:'t1'}});
    expect((await GET(new NextRequest('http://localhost/api/library/searchable-books?source=catalog'))).status).toBe(400);
    expect(mocks.selection).not.toHaveBeenCalled();
    mocks.selection.mockResolvedValue([]);
    const selected=new NextRequest('http://localhost/api/library/searchable-books?source=catalog&bookId='+id);
    expect((await GET(selected)).status).toBe(422);
    mocks.selection.mockResolvedValue([{id,title:'Private',library:'private'}]);
    expect((await GET(selected)).status).toBe(422);
    expect(mocks.list).not.toHaveBeenCalled();
  });

});
