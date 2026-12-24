import { randomUUID } from 'node:crypto';
import { expect,test } from '@playwright/test';
import { Pool } from 'pg';
import { validateE2ETargets } from '../database-target';
import { hasExplicitOwnerCredentials,injectOwnerAuth,signupIsolatedE2EUser } from '../fixtures/auth';
import { assertE2EDisposableIsolation,resolveAuthenticatedE2EIdentity,closeE2EDatabase } from '../fixtures/database';
test.afterAll(async()=>closeE2EDatabase());
test('ADM03 report state, read-only platform authorization, filtering and mobile layout',async({page})=>{
 test.skip(!hasExplicitOwnerCredentials(),'Requires disposable owner credentials.');
 const db=new Pool({connectionString:validateE2ETargets(process.env).databaseUrl});
 const history=randomUUID(),recipe=randomUUID(),report=randomUUID();
 let guarded=false;
 try {
  await assertE2EDisposableIsolation(db);guarded=true;
  const user=await signupIsolatedE2EUser(page,'adm03-reports');
  const identity=await resolveAuthenticatedE2EIdentity(page);
  await db.query("insert into public.recipe_ai_history(id,tenant_id,user_id,source,recipe_title,recipe_payload) values($1,$2,$3,'manual','PRIVATE_ADM03_TITLE','{}')",[history,identity.tenantId,identity.userId]);
  await db.query("insert into public.premium_recipes(id,source_recipe_history_id,source_tenant_id,creator_user_id) values($1,$2,$3,$4)",[recipe,history,identity.tenantId,identity.userId]);
  await db.query("insert into public.premium_review_reports(id,premium_recipe_id,reporter_user_id,reason,status) values($1,$2,$3,'ADM03 motivo de prueba','reviewing')",[report,recipe,identity.userId]);
  const client=await db.connect();
  try {
    await client.query('begin');
    await client.query('set local role cocinacore_runtime_rls');
    await client.query("select set_config('app.tenant_id',$1,true),set_config('app.user_id',$2,true)",[identity.tenantId,identity.userId]);
    const hidden=await client.query<{ n: number }>('select count(*)::int as n from public.premium_review_reports where id=$1',[report]);
    expect(hidden.rows[0].n).toBe(0);
    const privileged=await client.query<{ allowed: boolean }>("select has_table_privilege(current_user,'public.premium_review_reports','UPDATE') as allowed");
    expect(privileged.rows[0].allowed).toBe(false);
  } finally { await client.query('rollback');client.release(); }
  await page.goto('/owner/premium-moderation');
  await expect(page).toHaveURL(/\/app/);
  await page.context().clearCookies();await injectOwnerAuth(page);
  await page.goto('/owner/premium-moderation');
  const item=page.getByRole('listitem').filter({hasText:'ADM03 motivo de prueba'});
  await expect(item).toContainText('En revisión');
  expect(await page.content()).not.toContain(user.email);
  expect(await page.content()).not.toContain('PRIVATE_ADM03_TITLE');
  for(const width of [320,390,430,1280]){
    await page.setViewportSize({width,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  }
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Abrir menú de administración'}).click();
  await expect(page.getByRole('navigation',{name:'Administración móvil'}).getByRole('link',{name:'Moderación Premium',exact:true})).toHaveAttribute('aria-current','page');
  await page.keyboard.press('Escape');
  await page.getByRole('combobox',{name:'Estado del reporte'}).selectOption('dismissed');
  await page.getByRole('button',{name:'Filtrar'}).click();
  await expect(page).toHaveURL(/estado=dismissed/);
  await expect(page.getByRole('main').getByRole('region',{name:'Bandeja de reportes'}).getByText('No hay reportes que coincidan con el filtro.')).toBeVisible();
  await page.getByRole('link',{name:'Limpiar'}).click();
  await expect(item).toBeVisible();
  const persisted=await db.query<{ status: string }>('select status from public.premium_review_reports where id=$1',[report]);
  expect(persisted.rows[0].status).toBe('reviewing');
 } finally {
  if(guarded) await db.query('delete from public.recipe_ai_history where id=$1',[history]);
  await db.end();
 }
});
