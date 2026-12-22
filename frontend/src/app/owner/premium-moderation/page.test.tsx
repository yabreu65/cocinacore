import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks=vi.hoisted(()=>({user:vi.fn(),owner:vi.fn(),read:vi.fn(),redirect:vi.fn()}));
vi.mock('@/lib/auth/server',()=>({getCurrentUser:mocks.user}));
vi.mock('@/lib/db/repositories/platformOwnerRepository',()=>({isPlatformOwner:mocks.owner}));
vi.mock('@/lib/owner/premium-reports',()=>({readPremiumReports:mocks.read,reportStatuses:{open:'Abierto',reviewing:'En revisión',resolved:'Resuelto',dismissed:'Desestimado'}}));
vi.mock('next/navigation',()=>({redirect:mocks.redirect}));
const {default:Page}=await import('./page');
const empty={allowed:true,total:0,open:0,reviewing:0,resolved:0,dismissed:0,matching:0,page:1,pages:1,reports:[]};
describe('premium reports page',()=>{
 beforeEach(()=>{vi.resetAllMocks();mocks.user.mockResolvedValue({id:'owner',tenant:{tenantId:'t'}});mocks.owner.mockResolvedValue(true);mocks.read.mockResolvedValue(empty);mocks.redirect.mockImplementation(path=>{throw new Error('redirect '+path);});});
 it('prevents verified read for anonymous and customer users',async()=>{
  mocks.user.mockResolvedValueOnce(null);
  await expect(Page({searchParams:Promise.resolve({})})).rejects.toThrow('redirect /login');
  mocks.owner.mockResolvedValueOnce(false);
  await expect(Page({searchParams:Promise.resolve({})})).rejects.toThrow('redirect /app');
  expect(mocks.read).not.toHaveBeenCalled();
 });
 it('renders zero, clamps invalid params and hides database diagnostics',async()=>{
  const markup=renderToStaticMarkup(await Page({searchParams:Promise.resolve({estado:'fake',pagina:'-2'})}));
  expect(markup).toContain('Todavía no hay reportes Premium registrados');
  expect(mocks.read).toHaveBeenCalledWith({tenantId:'t',userId:'owner'},'',1);
  mocks.read.mockRejectedValueOnce(new Error('PRIVATE_DIAGNOSTIC'));
  const failure=renderToStaticMarkup(await Page({searchParams:Promise.resolve({})}));
  expect(failure).toContain('Reportes Premium temporalmente no disponibles');
  expect(failure).not.toContain('PRIVATE_DIAGNOSTIC');
 });
 it('renders genuine status and escapes untrusted report motives',async()=>{
  mocks.read.mockResolvedValueOnce({...empty,total:21,open:21,matching:21,pages:2,reports:[{report_id:'r1',recipe_id:'p1',kind:'recipe',status:'open',reason:'<script>test</script>',created_at:'2026-12-01T12:00:00Z',resolved_at:null}]});
  const markup=renderToStaticMarkup(await Page({searchParams:Promise.resolve({estado:'open',pagina:'1'})}));
  expect(markup).toContain('Reporte de receta');expect(markup).toContain('&lt;script&gt;test&lt;/script&gt;');expect(markup).not.toContain('<script>test</script>');
  expect(markup).toContain('Página 1 de 2');
  expect(mocks.read).toHaveBeenCalledWith({tenantId:'t',userId:'owner'},'open',1);
 });
});
