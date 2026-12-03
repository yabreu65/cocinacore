import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { Pool } from 'pg';
import type { AuthUser } from '../../src/lib/auth/types';
import type { CulinaryProfileApiData } from '../../src/lib/profile/culinary-profile-contract';
import { validateE2ETargets } from '../database-target';
import { assertE2EDisposableIsolation, closeE2EDatabase } from '../fixtures/database';

test('persists culinary profile details for the authenticated synthetic user', async ({ page }) => {
  test.skip(
    process.env.COCINACORE_ISOLATED_E2E !== '1',
    'Requires the isolated E2E runner to prevent creating data in the default environment.'
  );

  const database = new Pool({ connectionString: validateE2ETargets(process.env).databaseUrl });
  try {
    await assertE2EDisposableIsolation(database);
    const uniqueId = randomUUID();
    const email = `m2-profile-e2e-${uniqueId}@cocinacore.local`;
    const password = `M2ProfileE2E!${randomUUID()}`;
    const signupResponse = await page.request.post('/api/auth/signup', {
      data: {
        email,
        password,
        confirmPassword: password,
        fullName: 'M2 Culinary Profile E2E',
        termsAccepted: true,
      },
    });
    expect(signupResponse.ok()).toBeTruthy();
    const { user: identity } = (await signupResponse.json()) as { user: AuthUser };
    if (!identity.tenant) throw new Error('Signup must create a household tenant.');
    expect(identity.tenant.role).toBe('owner');
    expect(identity.tenant.tenantType).toBe('home');
    const tenantId = identity.tenant.tenantId;
    const accountCounts = async () =>
      (await database.query<{ users: number; memberships: number }>(
        `select
           (select count(*)::int from public.users where tenant_id=$1) as users,
           (select count(*)::int from public.tenant_memberships where tenant_id=$1) as memberships`,
        [tenantId]
      )).rows[0];
    expect(await accountCounts()).toEqual({ users: 1, memberships: 1 });
    const join = await page.request.post('/api/auth/signup', {
      data: {
        email: `join-${uniqueId}@cocinacore.local`,
        password,
        confirmPassword: password,
        fullName: 'Synthetic join attempt',
        termsAccepted: true,
        tenantId,
      },
    });
    expect(join.status()).toBe(400);
    expect(await accountCounts()).toEqual({ users: 1, memberships: 1 });
    await page.goto('/members');
    await expect(page).toHaveURL('/profile');
    await page.goto('/billing');
    await expect(page.getByRole('main').getByText('Una cuenta por hogar', { exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Gestionar miembros' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Mis comensales' }).click();
    await expect(page).toHaveURL('/profile');
    await expect(page.getByRole('heading', { name: 'Mi perfil culinario', exact: true })).toBeVisible();

    // The historical API still accepts old clients and onboarding data.
    const legacy = await page.evaluate(async data=>{const r=await fetch('/api/profile',{method:'PUT',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(data)});return {status:r.status,body:await r.text()};},{
      availableTimeMinutes:45,dislikedIngredients:['aceitunas','cilantro'],
      allergies:['Maní','alergia a la proteína de la leche','mariscos'],
      householdMembers:[{name:'E2E Household Member',ageGroup:'child'}],
      kitchenEquipment:['oven','air_fryer'],
      selections:{dietaryAvoidTermIds:['bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb']},
    });
    expect(legacy.status,legacy.body).toBe(200);
    await page.reload();
    const nav=page.getByRole('navigation',{name:'Secciones del perfil'});
    const open=async(title:string)=>{await nav.getByRole('button',{name:new RegExp('^'+title)}).click();};
    const save=async()=>{await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Cambios guardados.'})).toBeVisible();};
    const back=async()=>{await page.getByRole('button',{name:'Perfil',exact:true}).click();await expect(page.getByRole('heading',{name:'Mi perfil culinario',exact:true})).toBeVisible();};
    await page.setViewportSize({width:390,height:844});
    await open('Alimentación y salud');
    await page.locator('summary').filter({hasText:'Restricciones alimentarias'}).click();
    await expect(page.getByRole('button',{name:'Sin gluten (Sin TACC)',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.locator('summary').filter({hasText:'Alergias alimentarias'}).click();
    const peanut=page.getByRole('button',{name:'Maní (cacahuate)',exact:true});
    const treeNuts=page.getByRole('button',{name:'Frutos secos de árbol',exact:true});
    await expect(peanut).toHaveAttribute('aria-pressed','true');
    await expect(treeNuts).toHaveAttribute('aria-pressed','false');
    await expect(page.getByText('alergia a la proteína de la leche',{exact:true})).toBeVisible();
    await expect(page.getByText('mariscos',{exact:true})).toBeVisible();
    await treeNuts.click();await peanut.click();await save();await back();
    await open('Mi hogar');
    await expect(page.getByRole('status',{name:'Niños',exact:true})).toHaveText('1');
    await page.getByRole('button',{name:'Añadir Adultos mayores',exact:true}).click();
    await save();await back();
    await open('Mis gustos');
    await expect(page.getByText('cilantro',{exact:true})).toBeVisible();
    await page.getByLabel('Ingredientes favoritos',{exact:true}).fill('sal');
    await page.getByRole('button',{name:'Salmón',exact:true}).click();
    await save();await back();
    await open('Mi cocina');
    await page.locator('summary').filter({hasText:'Cocción'}).first().click();
    await expect(page.getByRole('button',{name:'Horno',exact:true})).toHaveAttribute('aria-pressed','true');
    await expect(page.getByRole('button',{name:'Freidora de aire',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.locator('summary').filter({hasText:'Especializados'}).click();
    await page.getByRole('button',{name:'Arrocera',exact:true}).click();
    await save();await back();
    await open('Tiempo para cocinar');
    await expect(page.getByRole('button',{name:'45 minutos',exact:true})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'Personalizado',exact:true}).click();
    await page.getByLabel('Minutos (5–240)').fill('37');
    await save();await back();
    await open('Mis objetivos');await page.getByRole('button',{name:'Ahorrar dinero',exact:true}).click();await save();await back();
    const browserApi=async(path:string,method='GET',data?:unknown)=>page.evaluate(async({path,method,data})=>{const r=await fetch(path,{method,credentials:'same-origin',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const body: unknown = await r.json(); return {status:r.status,body};},{path,method,data});
    const persisted=await browserApi('/api/profile/mobile');
    expect(persisted.status).toBe(200);
    const snapshot=persisted.body as import('../../src/lib/db/repositories/mobileProfileRepository').MobileProfileSnapshot;
    expect(snapshot.configured.sort()).toEqual(['goals','household','kitchen','safety','tastes','time']);
    expect(snapshot.draft).toMatchObject({allergies:['tree_nuts'],otherAllergies:['alergia a la proteína de la leche','mariscos'],restrictions:['gluten'],household:{adult:0,older:1,teen:0,child:1},likes:['Salmón'],dislikes:['aceitunas','cilantro'],equipment:['oven','air_fryer','rice_cooker'],timeMinutes:37,goals:['save_money']});
    expect(JSON.stringify(snapshot)).not.toContain('E2E Household Member');
    await page.reload();
    await expect(page.getByRole('heading',{name:'Mi perfil culinario',exact:true})).toBeVisible();
    await expect(nav.getByRole('button',{name:/Mi hogar/})).toContainText('2 comensales');
    await expect(nav.getByRole('button',{name:/Tiempo para cocinar/})).toContainText('37 minutos');
    expect(await accountCounts()).toEqual({users:1,memberships:1});
    const profileResponse=await browserApi('/api/profile');
    expect(profileResponse.status).toBe(200);
    const profile=profileResponse.body as CulinaryProfileApiData;
    expect(profile.user.id).toBe(identity.id);expect(profile.user.tenant?.tenantId).toBe(tenantId);
    expect(profile.profile?.householdCount).toBe(2);
    // An old write after loading the mobile form must not be silently overwritten.
    expect((await browserApi('/api/profile','PUT',{allergies:['Huevo']})).status).toBe(200);
    const stale=await browserApi('/api/profile/mobile','PATCH',{revision:snapshot.revision,update:{section:'time',value:{timeMinutes:30}}});
    expect(stale.status).toBe(409);
    const refreshed=await browserApi('/api/profile/mobile');
    expect(refreshed.status).toBe(200);
    expect((refreshed.body as typeof snapshot).draft.allergies).toEqual(['tree_nuts','egg']);
    const invalid=await browserApi('/api/profile/mobile','PATCH',{revision:snapshot.revision,update:{section:'kitchen',value:{equipment:['unsupported'],otherEquipment:[],level:'Chef'}}});
    expect(invalid.status).toBe(400);
    const stored=await database.query<{mobile_sections:unknown;allergies:string[]}>('select mobile_sections,allergies from public.user_culinary_profiles where user_id=$1 and tenant_id=$2',[identity.id,tenantId]);
    expect(stored.rows[0].allergies).toEqual(['Huevo']);
    expect(stored.rows[0].mobile_sections).toMatchObject({time:{timeMinutes:37},safety:{allergies:['tree_nuts']}});
    await expect(database.query("update public.user_culinary_profiles set mobile_sections='[]'::jsonb where user_id=$1 and tenant_id=$2",[identity.id,tenantId])).rejects.toMatchObject({code:'23514'});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
    // Historical data only: do not hide previously created accounts or invite new ones.
    const legacyId = randomUUID();
    try {
      await database.query(
        "insert into public.users(id,tenant_id,email,password_hash,role,full_name) values ($1,$2,$3,'fixture','member','Legacy household fixture')",
        [legacyId, tenantId, legacyId + '@example.invalid']
      );
      await database.query(
        "insert into public.tenant_memberships(tenant_id,user_id,role) values ($1,$2,'member')",
        [tenantId, legacyId]
      );
      await page.goto('/billing');
      await expect(page.getByRole('main').getByText('Accesos históricos: 2', { exact: true })).toBeVisible();
      await expect(page.getByRole('main').getByText('Una cuenta por hogar', { exact: true })).toHaveCount(0);
      await page.getByRole('link', { name: 'Ver accesos existentes' }).click();
      await expect(page.getByRole('heading', { name: 'Accesos existentes' })).toBeVisible();
      await expect(page.getByText(legacyId + '@example.invalid', { exact: true })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Invitaciones' })).toHaveCount(0);
      expect(await accountCounts()).toEqual({ users: 2, memberships: 2 });
    } finally {
      await database.query('delete from public.tenant_memberships where tenant_id=$1 and user_id=$2', [tenantId, legacyId]);
      await database.query('delete from public.users where tenant_id=$1 and id=$2', [tenantId, legacyId]);
    }
  } finally {
    await database.end();
    await closeE2EDatabase();
  }
});
