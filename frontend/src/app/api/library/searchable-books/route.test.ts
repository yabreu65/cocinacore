import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
const mocks=vi.hoisted(()=>({requireUser:vi.fn(),list:vi.fn()}));
vi.mock('@/lib/auth/server',()=>({requireUser:mocks.requireUser}));
vi.mock('@/lib/db/repositories/bookChunkRepository',()=>({listSearchableBooks:mocks.list}));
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
});
