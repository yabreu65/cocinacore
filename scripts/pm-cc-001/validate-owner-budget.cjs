'use strict';
/* PM-CC-001 T03 — Validación real del presupuesto IA con PostgreSQL real y sesiones autenticadas.
 * Entorno: app aislada (imagen local) + PostgreSQL desechable + Redis + Mailpit.
 * No usa claves ni APIs de proveedores; datos 100% sintéticos. */
const { spawn, execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync, writeFileSync, existsSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const net = require('node:net');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');

const BASE_URL = process.env.BASE_URL;
const ADMIN_URL = process.env.ADMIN_URL;
const RUNTIME_URL = process.env.RUNTIME_URL;
const DOCKER_BIN = process.env.DOCKER_BIN || '/usr/local/bin/docker';
const APP_CONTAINER = process.env.APP_CONTAINER;
const OUT_PATH = process.env.OUT_PATH;
const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const results = {
  task: 'PM-CC-001 T03 — Validación del presupuesto IA (PostgreSQL real + sesiones autenticadas)',
  generatedAt: new Date().toISOString(),
  environment: {
    baseUrl: BASE_URL,
    appImage: process.env.APP_IMAGE || null,
    synthetic: true,
    providerKeysConfigured: false,
  },
  checks: [],
  evidence: {},
};
let allOk = true;
function check(name, ok, detail) {
  const item = { name, ok: Boolean(ok) };
  if (detail !== undefined) item.detail = detail;
  results.checks.push(item);
  if (!ok) allOk = false;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${detail !== undefined ? ' :: ' + (typeof detail === 'string' ? detail : JSON.stringify(detail)) : ''}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function http(method, path, { cookie, body, timeoutMs = 20000 } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (cookie) headers.cookie = cookie;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      redirect: 'manual',
      signal: controller.signal,
    });
    const text = await response.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    const setCookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
    return { status: response.status, headers: response.headers, json, text, setCookies };
  } finally {
    clearTimeout(timer);
  }
}

function cookiePair(setCookies) {
  const pairs = setCookies.map((c) => c.split(';', 1)[0].trim());
  return pairs.find((p) => p.startsWith('cocinacore_session=')) || pairs.find((p) => p.startsWith('__Host-cocinacore_session=')) || null;
}

async function signup(email, password, fullName) {
  const response = await http('POST', '/api/auth/signup', {
    body: { email, password, confirmPassword: password, fullName, termsAccepted: true },
  });
  return { response, cookie: cookiePair(response.setCookies), userId: response.json?.user?.id ?? null };
}

async function login(email, password) {
  const response = await http('POST', '/api/auth/login', { body: { email, password } });
  return { response, cookie: cookiePair(response.setCookies) };
}

async function waitReady(timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await http('GET', '/login', { timeoutMs: 3000 });
      if (r.status === 200) return true;
    } catch {}
    await sleep(500);
  }
  throw new Error('app no respondió /login a tiempo');
}

async function main() {
  const periodMonth = `${new Date().getUTCFullYear()}-${String(new Date().getUTCMonth() + 1).padStart(2, '0')}-01`;
  results.environment.periodMonth = periodMonth;
  await waitReady();

  const admin = new Client({ connectionString: ADMIN_URL });
  const runtime = new Client({ connectionString: RUNTIME_URL });
  await admin.connect();
  await runtime.connect();

  const runId = randomUUID().slice(0, 8);
  const password = `Pmcc001-${runId}-Sintetica!9`;
  const emailA = `pmcc001-hogar-a-${runId}@example.test`;
  const emailB = `pmcc001-hogar-b-${runId}@example.test`;
  const emailOwner = `pmcc001-owner-${runId}@example.test`;

  // ---------- Alta de identidades sintéticas ----------
  const signupA = await signup(emailA, password, 'Hogar A PMCC001');
  const signupB = await signup(emailB, password, 'Hogar B PMCC001');
  const signupOwner = await signup(emailOwner, password, 'Owner PMCC001');
  check('signup_sintetico_hogares_y_owner', signupA.response.status === 200 && signupB.response.status === 200 && signupOwner.response.status === 200 && Boolean(signupA.cookie && signupB.cookie && signupOwner.cookie),
    { a: signupA.response.status, b: signupB.response.status, owner: signupOwner.response.status });

  const ownerId = signupOwner.userId;
  await admin.query(
    `insert into public.platform_owners (user_id, requires_manual_review) values ($1, false)
     on conflict (user_id) do update set requires_manual_review = false`,
    [ownerId]
  );

  async function userRow(email) {
    const row = await admin.query('select id, tenant_id, role, email from public.users where email = $1', [email]);
    return row.rows[0];
  }
  const userA = await userRow(emailA);
  const userB = await userRow(emailB);
  const userOwner = await userRow(emailOwner);
  check('identidades_sinteticas_aisladas', Boolean(userA?.tenant_id && userB?.tenant_id && userOwner?.tenant_id) && userA.tenant_id !== userB.tenant_id,
    { tenantA: userA?.tenant_id, tenantB: userB?.tenant_id, tenantOwner: userOwner?.tenant_id });

  const loginA = await login(emailA, password);
  const loginB = await login(emailB, password);
  const loginOwner = await login(emailOwner, password);
  check('login_sesiones_autenticadas', loginA.response.status === 200 && loginB.response.status === 200 && loginOwner.response.status === 200 && loginOwner.response.json?.redirectTo === '/owner',
    { a: loginA.response.status, b: loginB.response.status, owner: loginOwner.response.status, ownerRedirect: loginOwner.response.json?.redirectTo });

  // ---------- Semilla sintética: presupuesto US$15, consumo y rechazo por hogar ----------
  await admin.query('delete from public.ai_spend_rejections where period_month = $1::date', [periodMonth]);
  await admin.query(
    `insert into public.ai_spend_budget (period_month, enabled, monthly_budget_micro_usd, default_household_limit_micro_usd)
     values ($1::date, true, 15000000, null)
     on conflict (period_month) do update set enabled = true, monthly_budget_micro_usd = 15000000, default_household_limit_micro_usd = null`,
    [periodMonth]
  );
  await admin.query(
    `insert into public.ai_spend_reservations
       (reservation_id, period_month, tenant_id, user_id, feature, requested_model, reserved_micro_usd, settled_micro_usd, status, settled_at)
     values
       ($1, $2::date, $3, $4, 'pm-cc-001-a', 'synthetic-model', 2000000, 2000000, 'settled', now()),
       ($5, $2::date, $6, $7, 'pm-cc-001-b', 'synthetic-model', 1000000, 1000000, 'settled', now())`,
    [randomUUID(), periodMonth, userA.tenant_id, userA.id, randomUUID(), userB.tenant_id, userB.id]
  );
  await admin.query(
    `insert into public.ai_spend_rejections
       (rejection_id, period_month, tenant_id, user_id, feature, requested_model, estimated_micro_usd, reason, scope)
     values ($1, $2::date, $3, $4, 'pm-cc-001-a', 'synthetic-model', 500000, 'household_budget_exhausted', 'household')`,
    [randomUUID(), periodMonth, userA.tenant_id, userA.id]
  );
  await admin.query(
    `insert into public.openai_usage_ledger
       (attempt_id, occurred_at, tenant_id, user_id, feature, endpoint, requested_model, effective_model, outcome, input_tokens, cached_input_tokens, output_tokens, estimated_usd, tariff_version)
     values
       ($1, now(), $2, $3, 'pm-cc-001-a', 'responses', 'synthetic-model', 'synthetic-model', 'completed', 100, 0, 50, 2.0000000000, 'synthetic-pmcc001'),
       ($4, now(), $5, $6, 'pm-cc-001-b', 'responses', 'synthetic-model', 'synthetic-model', 'completed', 60, 0, 20, 1.0000000000, 'synthetic-pmcc001')`,
    [randomUUID(), userA.tenant_id, userA.id, randomUUID(), userB.tenant_id, userB.id]
  );
  const seeded = await admin.query("select count(*)::int as n from public.ai_spend_budget where period_month = $1::date", [periodMonth]);
  check('semilla_sintetica_aislada', seeded.rows[0].n === 1, { periodMonth, budgetMicroUsd: 15000000, reservations: 2, rejections: 1, ledgerRows: 2 });

  // ---------- DB: el runtime sin GUC owner no ve el presupuesto; con GUC owner sí ----------
  await runtime.query('begin');
  const noGuc = await runtime.query('select count(*)::int as n from public.ai_spend_budget');
  await runtime.query('commit');
  await runtime.query('begin');
  await runtime.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [userOwner.tenant_id, ownerId]);
  const withOwnerGuc = await runtime.query('select monthly_budget_micro_usd::text as b from public.ai_spend_budget where period_month = $1::date', [periodMonth]);
  await runtime.query('commit');
  check('lectura_presupuesto_requiere_scope_owner_en_rls', noGuc.rows[0].n === 0 && withOwnerGuc.rows[0]?.b === '15000000', { sinGuc: noGuc.rows[0].n, conGucOwner: withOwnerGuc.rows[0]?.b ?? null });

  // ---------- A) Lectura del presupuesto con scope owner ----------
  const ownerCookie = loginOwner.cookie;
  const initialConsole = await http('GET', '/api/owner/ai-spend', { cookie: ownerCookie });
  const c0 = initialConsole.json;
  check('owner_lee_presupuesto_ai_spend', initialConsole.status === 200 && initialConsole.headers.get('cache-control') === 'private, no-store' && c0?.monthlyBudgetUsd === 15 && c0?.enabled === true && c0?.settledUsd === 3 && c0?.usedPercent === 20,
    { status: initialConsole.status, monthlyBudgetUsd: c0?.monthlyBudgetUsd, enabled: c0?.enabled, settledUsd: c0?.settledUsd, usedPercent: c0?.usedPercent, rejections: c0?.rejections });

  const households0 = c0?.households || [];
  const hA0 = households0.find((h) => h.tenant_id === userA.tenant_id);
  const hB0 = households0.find((h) => h.tenant_id === userB.tenant_id);
  check('consola_desglosa_consumo_por_hogar', Boolean(hA0 && hB0) && Math.abs(Number(hA0.usd) - 2) < 1e-6 && Math.abs(Number(hB0.usd) - 1) < 1e-6,
    { hogarA: hA0 ? Number(hA0.usd) : null, hogarB: hB0 ? Number(hB0.usd) : null });

  const usage0 = await http('GET', '/api/owner/openai-usage', { cookie: ownerCookie });
  check('owner_lee_presupuesto_via_openai_usage', usage0.status === 200 && usage0.headers.get('cache-control') === 'private, no-store' && usage0.json?.budgetUsd === 15 && usage0.json?.status === 'not_configured' && usage0.json?.costs === null,
    { status: usage0.status, budgetUsd: usage0.json?.budgetUsd, statusOpenAi: usage0.json?.status, costs: usage0.json?.costs });

  // ---------- B) Rechazo de usuarios sin permisos ----------
  const anonGet = await http('GET', '/api/owner/ai-spend');
  const anonPost = await http('POST', '/api/owner/ai-spend', { body: { action: 'set_budget', monthlyBudgetUsd: 1 } });
  const invalidCookieGet = await http('GET', '/api/owner/ai-spend', { cookie: 'cocinacore_session=token-invalido' });
  const anonUsage = await http('GET', '/api/owner/openai-usage');
  check('anonimo_rechazado_401', anonGet.status === 401 && anonPost.status === 401 && invalidCookieGet.status === 401 && anonUsage.status === 401,
    { getAiSpend: anonGet.status, postAiSpend: anonPost.status, cookieInvalida: invalidCookieGet.status, openaiUsage: anonUsage.status });

  const aGet = await http('GET', '/api/owner/ai-spend', { cookie: loginA.cookie });
  const aPost = await http('POST', '/api/owner/ai-spend', { cookie: loginA.cookie, body: { action: 'set_budget', monthlyBudgetUsd: 1 } });
  const bPost = await http('POST', '/api/owner/ai-spend', { cookie: loginB.cookie, body: { action: 'set_household_limit', tenantId: userA.tenant_id, limitUsd: 0.5 } });
  const aUsage = await http('GET', '/api/owner/openai-usage', { cookie: loginA.cookie });
  const budgetAfterForbidden = await admin.query('select monthly_budget_micro_usd::text as b from public.ai_spend_budget where period_month = $1::date', [periodMonth]);
  const limitsAfterForbidden = await admin.query('select count(*)::int as n from public.ai_spend_household_limits where period_month = $1::date', [periodMonth]);
  check('hogar_sin_permisos_rechazado_403_sin_mutacion',
    aGet.status === 403 && aPost.status === 403 && bPost.status === 403 && aUsage.status === 403 && budgetAfterForbidden.rows[0].b === '15000000' && limitsAfterForbidden.rows[0].n === 0,
    { hogarAGet: aGet.status, hogarAPost: aPost.status, hogarBPostLimiteAjeno: bPost.status, hogarAUsage: aUsage.status, presupuestoTras403: budgetAfterForbidden.rows[0].b, limitesTras403: limitsAfterForbidden.rows[0].n });

  // ---------- C) Sincronización de paneles en navegador real ----------
  const profile = mkdtempSync(join(tmpdir(), 'pmcc001-chrome-'));
  let chrome;
  let cdp;
  try {
    const debugPort = await freePort();
    chrome = spawn(CHROME, [
      '--headless=new',
      '--use-mock-keychain',
      '--password-store=basic',
      `--remote-debugging-port=${debugPort}`,
      `--user-data-dir=${profile}`,
      '--no-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      'about:blank',
    ], { stdio: 'ignore' });
    let version = null;
    for (let i = 0; i < 80; i++) {
      await sleep(200);
      try {
        version = await (await fetch(`http://127.0.0.1:${debugPort}/json/version`)).json();
        break;
      } catch {}
    }
    if (!version) throw new Error('Chrome CDP no disponible');
    const pages = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const target = pages.find((p) => p.type === 'page');
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let seq = 0;
    const pending = new Map();
    const requests = [];
    const responses = [];
    const consoleErrors = [];
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) {
        const { resolve, reject } = pending.get(m.id);
        pending.delete(m.id);
        if (m.error) reject(new Error(m.error.message)); else resolve(m.result);
        return;
      }
      if (m.method === 'Network.requestWillBeSent') {
        requests.push({ url: m.params.request.url, method: m.params.request.method });
      } else if (m.method === 'Network.responseReceived') {
        responses.push({ url: m.params.response.url, status: m.params.response.status });
      } else if (m.method === 'Runtime.exceptionThrown') {
        consoleErrors.push(String(m.params.exceptionDetails?.text || 'exception'));
      } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') {
        consoleErrors.push((m.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 200));
      }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const evalExpr = async (expression) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error('eval falló: ' + JSON.stringify(r.exceptionDetails).slice(0, 200));
      return r.result.value;
    };
    const waitFor = async (expression, timeoutMs = 25000, label = expression) => {
      const start = Date.now();
      while (Date.now() - start < timeoutMs) {
        try { if (await evalExpr(expression)) return true; } catch {}
        await sleep(150);
      }
      throw new Error(`timeout esperando: ${label}`);
    };
    const readCard = (label) => evalExpr(`(() => {
      const nodes = Array.from(document.querySelectorAll('p'));
      const hit = nodes.find((p) => (p.textContent || '').trim() === ${JSON.stringify(label)});
      return hit && hit.nextElementSibling ? (hit.nextElementSibling.textContent || '').trim() : null;
    })()`);

    await send('Page.enable');
    await send('Runtime.enable');
    await send('Network.enable');
    const cookieParts = ownerCookie.split('=');
    const cookieName = cookieParts.shift();
    const cookieValue = cookieParts.join('=');
    const setCookie = await send('Network.setCookie', {
      name: cookieName,
      value: cookieValue,
      url: BASE_URL,
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
    });
    if (!setCookie.success) throw new Error('no se pudo instalar la cookie de sesión owner en Chrome');

    const openOwner = async () => {
      await send('Page.navigate', { url: `${BASE_URL}/owner` });
      await waitFor(`document.readyState === 'complete'`, 20000, 'readyState /owner');
      await waitFor(`!!document.querySelector('#ai-spend-budget') && document.body.innerText.includes('Presupuesto de IA') && document.body.innerText.includes('Consumo OpenAI')`, 30000, 'paneles de presupuesto');
      await waitFor(`(() => { const nodes = Array.from(document.querySelectorAll('p')); const labels = nodes.map((p) => (p.textContent || '').trim()); return labels.includes('Presupuesto mensual') && labels.includes('Presupuesto mensual configurado') && !document.body.innerText.includes('Consultando…'); })()`, 30000, 'valores cargados');
      await sleep(300);
    };

    await openOwner();
    const aiSpendInitial = await readCard('Presupuesto mensual');
    const openAiInitial = await readCard('Presupuesto mensual configurado');
    check('paneles_muestran_presupuesto_inicial_15', aiSpendInitial === 'US$ 15.0000' && openAiInitial === 'US$ 15.00', { aiSpend: aiSpendInitial, openaiUsage: openAiInitial });

    const openAiGetsBefore = responses.filter((r) => r.url.endsWith('/api/owner/openai-usage')).length;
    const setInput = await evalExpr(`(() => {
      const el = document.querySelector('#ai-spend-budget');
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(el, '12.5');
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return el.value;
    })()`);
    await sleep(250);
    const clicked = await evalExpr(`(() => {
      const input = document.querySelector('#ai-spend-budget');
      const container = input ? input.closest('div')?.parentElement : null;
      const buttons = Array.from((container || document).querySelectorAll('button'));
      const save = buttons.find((b) => (b.textContent || '').trim() === 'Guardar');
      if (!save || save.disabled) return false;
      save.click();
      return true;
    })()`);
    await waitFor(`document.body.innerText.includes('Cambios guardados correctamente.')`, 15000, 'mensaje de guardado');
    await waitFor(`(() => { const nodes = Array.from(document.querySelectorAll('p')); const hit = nodes.find((p) => (p.textContent || '').trim() === 'Presupuesto mensual configurado'); return !!hit && hit.nextElementSibling && (hit.nextElementSibling.textContent || '').includes('12.50'); })()`, 15000, 'OpenAIUsagePanel sincronizado a 12.50');
    await waitFor(`(() => { const nodes = Array.from(document.querySelectorAll('p')); const hit = nodes.find((p) => (p.textContent || '').trim() === 'Presupuesto mensual'); return !!hit && hit.nextElementSibling && (hit.nextElementSibling.textContent || '').includes('12.5000'); })()`, 15000, 'AiSpendPanel actualizado a 12.5000');
    const aiSpendAfter = await readCard('Presupuesto mensual');
    const openAiAfter = await readCard('Presupuesto mensual configurado');
    const postBudgetResponses = responses.filter((r) => r.url.endsWith('/api/owner/ai-spend'));
    const openAiGetsAfter = responses.filter((r) => r.url.endsWith('/api/owner/openai-usage')).length;
    check('paneles_sincronizados_tras_guardar_presupuesto',
      setInput === '12.5' && clicked === true && postBudgetResponses.some((r) => r.status === 200) && openAiGetsAfter > openAiGetsBefore && aiSpendAfter === 'US$ 12.5000' && openAiAfter === 'US$ 12.50',
      { input: setInput, clicked, aiSpendAfter, openaiAfter: openAiAfter, openAiRefreshRequests: openAiGetsAfter - openAiGetsBefore, postStatuses: postBudgetResponses.map((r) => r.status) });

    // Persistencia visible tras recargar la página (misma sesión, antes de reiniciar app).
    await openOwner();
    const aiSpendReload = await readCard('Presupuesto mensual');
    const openAiReload = await readCard('Presupuesto mensual configurado');
    results.evidence.browser = {
      initial: { aiSpend: aiSpendInitial, openaiUsage: openAiInitial },
      afterSave: { aiSpend: aiSpendAfter, openaiUsage: openAiAfter },
      afterReload: { aiSpend: aiSpendReload, openaiUsage: openAiReload },
      openAiRefreshRequestsAfterSave: openAiGetsAfter - openAiGetsBefore,
      requestsObserved: requests.length,
    };
    check('recarga_muestra_presupuesto_actualizado', aiSpendReload === 'US$ 12.5000' && openAiReload === 'US$ 12.50', { aiSpend: aiSpendReload, openaiUsage: openAiReload });

    // ---------- D) Persistencia real en PostgreSQL: auditoría + reinicio de app + sesión nueva ----------
    const budgetRow = await admin.query('select monthly_budget_micro_usd::text as b from public.ai_spend_budget where period_month = $1::date', [periodMonth]);
    const auditRows = await admin.query("select action, actor, details from public.ai_spend_audit where period_month = $1::date and action = 'budget_set' order by occurred_at desc", [periodMonth]);
    results.evidence.audit = { budgetMicroUsd: budgetRow.rows[0]?.b ?? null, auditCount: auditRows.rows.length, lastAction: auditRows.rows[0]?.action ?? null, actorMatches: auditRows.rows.some((r) => r.actor === ownerId) };
    check('persistencia_en_postgres_con_auditoria', budgetRow.rows[0]?.b === '12500000' && auditRows.rows.length >= 1 && auditRows.rows.some((r) => r.actor === ownerId && r.action === 'budget_set'),
      { budgetMicroUsd: budgetRow.rows[0]?.b ?? null, auditCount: auditRows.rows.length, actorMatches: auditRows.rows.some((r) => r.actor === ownerId) });

    execFileSync(DOCKER_BIN, ['restart', APP_CONTAINER], { env: process.env, stdio: 'ignore' });
    await waitReady();
    const ownerLogin2 = await login(emailOwner, password);
    check('relogin_owner_tras_reinicio_app', ownerLogin2.response.status === 200 && Boolean(ownerLogin2.cookie), { status: ownerLogin2.response.status });
    const persisted = await http('GET', '/api/owner/ai-spend', { cookie: ownerLogin2.cookie });
    check('presupuesto_persistente_tras_reinicio_y_sesion_nueva', persisted.status === 200 && persisted.json?.monthlyBudgetUsd === 12.5, { status: persisted.status, monthlyBudgetUsd: persisted.json?.monthlyBudgetUsd });

    await send('Network.setCookie', { name: cookieName, value: ownerLogin2.cookie.split('=').slice(1).join('='), url: BASE_URL, path: '/', httpOnly: true, secure: false, sameSite: 'Lax' });
    await openOwner();
    const aiSpendRestart = await readCard('Presupuesto mensual');
    const openAiRestart = await readCard('Presupuesto mensual configurado');
    check('paneles_muestran_presupuesto_tras_reinicio', aiSpendRestart === 'US$ 12.5000' && openAiRestart === 'US$ 12.50', { aiSpend: aiSpendRestart, openaiUsage: openAiRestart });

    // ---------- E) Límite por hogar y aislamiento entre hogares ----------
    const setLimit = await http('POST', '/api/owner/ai-spend', { cookie: ownerLogin2.cookie, body: { action: 'set_household_limit', tenantId: userA.tenant_id, limitUsd: 5 } });
    const limitRows = await admin.query('select tenant_id, limit_micro_usd::text as limit from public.ai_spend_household_limits where period_month = $1::date order by tenant_id', [periodMonth]);
    check('owner_fija_limite_por_hogar_persistente', setLimit.status === 200 && limitRows.rows.length === 1 && limitRows.rows[0].tenant_id === userA.tenant_id && limitRows.rows[0].limit === '5000000',
      { status: setLimit.status, rows: limitRows.rows });

    // Sesiones de hogar no pueden consultar ni modificar el panel owner aun con límite creado.
    const aGetAfterLimit = await http('GET', '/api/owner/ai-spend', { cookie: loginA.cookie });
    const bGetAfterLimit = await http('GET', '/api/owner/ai-spend', { cookie: loginB.cookie });
    const aUsageAfterLimit = await http('GET', '/api/owner/openai-usage', { cookie: loginA.cookie });
    check('hogares_sin_permisos_siguen_rechazados_403', aGetAfterLimit.status === 403 && bGetAfterLimit.status === 403 && aUsageAfterLimit.status === 403,
      { hogarAGet: aGetAfterLimit.status, hogarBGet: bGetAfterLimit.status, hogarAUsage: aUsageAfterLimit.status });

    // RLS real: sesiones de runtime con GUC por hogar.
    async function withTenantGuc(tenantId, userId, work) {
      await runtime.query('begin');
      try {
        await runtime.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [tenantId, userId]);
        return await work();
      } finally {
        await runtime.query('commit');
      }
    }
    const asA = await withTenantGuc(userA.tenant_id, userA.id, async () => ({
      reservations: (await runtime.query('select count(*)::int as n from public.ai_spend_reservations')).rows[0].n,
      rejections: (await runtime.query('select count(*)::int as n from public.ai_spend_rejections')).rows[0].n,
      ledger: (await runtime.query('select count(*)::int as n from public.openai_usage_ledger')).rows[0].n,
      budget: (await runtime.query('select count(*)::int as n from public.ai_spend_budget')).rows[0].n,
      limits: (await runtime.query('select count(*)::int as n from public.ai_spend_household_limits')).rows[0].n,
      updateBudget: (await runtime.query('update public.ai_spend_budget set monthly_budget_micro_usd = 999 where period_month = $1::date', [periodMonth])).rowCount,
    }));
    const asB = await withTenantGuc(userB.tenant_id, userB.id, async () => ({
      reservations: (await runtime.query('select count(*)::int as n from public.ai_spend_reservations')).rows[0].n,
      rejections: (await runtime.query('select count(*)::int as n from public.ai_spend_rejections')).rows[0].n,
      ledger: (await runtime.query('select count(*)::int as n from public.openai_usage_ledger')).rows[0].n,
      budget: (await runtime.query('select count(*)::int as n from public.ai_spend_budget')).rows[0].n,
      limits: (await runtime.query('select count(*)::int as n from public.ai_spend_household_limits')).rows[0].n,
      updateBudget: (await runtime.query('update public.ai_spend_budget set monthly_budget_micro_usd = 999 where period_month = $1::date', [periodMonth])).rowCount,
    }));
    // Las reservas y el ledger no tienen política de lectura para hogares (fail-closed: 0 filas).
    // Los rechazos sí tienen lectura propia por sesión: A ve su rechazo, B no ve el de A.
    check('aislamiento_rls_entre_hogares',
      asA.reservations === 0 && asB.reservations === 0 &&
      asA.rejections === 1 && asB.rejections === 0 &&
      asA.ledger === 0 && asB.ledger === 0 &&
      asA.budget === 0 && asB.budget === 0 &&
      asA.limits === 0 && asB.limits === 0 &&
      asA.updateBudget === 0 && asB.updateBudget === 0,
      { hogarA: asA, hogarB: asB });

    let crossIdentityRejected = false;
    let crossError = null;
    await runtime.query('begin');
    try {
      await runtime.query("select set_config('app.tenant_id', $1, true), set_config('app.user_id', $2, true)", [userA.tenant_id, userA.id]);
      await runtime.query(
        'select public.request_ai_spend_reservation($1::date, $2::uuid, $3::uuid, $4, $5, $6::bigint)',
        [periodMonth, userB.tenant_id, userB.id, 'pm-cc-001-cross', 'synthetic-model', 1000]
      );
    } catch (error) {
      crossIdentityRejected = /AI_SPEND_IDENTITY_MISMATCH/.test(String(error.message || error));
      crossError = String(error.message || error).slice(0, 200);
    } finally {
      await runtime.query('rollback');
    }
    check('puerta_rechaza_suplantacion_entre_hogares', crossIdentityRejected, { error: crossError });

    // ---------- F) Restaurar presupuesto sintético a US$15 y verificar red local ----------
    const restore = await http('POST', '/api/owner/ai-spend', { cookie: ownerLogin2.cookie, body: { action: 'set_budget', monthlyBudgetUsd: 15 } });
    const restored = await http('GET', '/api/owner/ai-spend', { cookie: ownerLogin2.cookie });
    check('restauracion_presupuesto_sintetico_15', restore.status === 200 && restored.status === 200 && restored.json?.monthlyBudgetUsd === 15, { status: restore.status, monthlyBudgetUsd: restored.json?.monthlyBudgetUsd });

    const origins = [...new Set(requests.map((r) => { try { return new URL(r.url).origin; } catch { return r.url; } }))];
    const externalOrigins = origins.filter((o) => o !== new URL(BASE_URL).origin && !o.startsWith('data:') && o !== 'about:blank');
    const providerHits = requests.filter((r) => /openai\.com|api\.openai|anthropic|gemini|generativelanguage/i.test(r.url));
    check('navegador_sin_red_externa_ni_proveedores', externalOrigins.length === 0 && providerHits.length === 0 && consoleErrors.length === 0,
      { orígenes: origins, externos: externalOrigins, proveedor: providerHits.map((r) => r.url), erroresConsola: consoleErrors });
    results.evidence.network = { origins, externalOrigins, providerHits: providerHits.map((r) => r.url), consoleErrors };
    ws.close();
  } finally {
    try { if (chrome) chrome.kill('SIGTERM'); } catch {}
    await sleep(300);
    try { if (chrome) chrome.kill('SIGKILL'); } catch {}
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }

  await runtime.end();
  await admin.end();
}

main()
  .then(() => {
    results.verdict = allOk ? 'PM_CC_001_T03_PASS' : 'PM_CC_001_T03_FAIL';
    results.summary = {
      total: results.checks.length,
      passed: results.checks.filter((c) => c.ok).length,
      failed: results.checks.filter((c) => !c.ok).map((c) => c.name),
    };
    if (OUT_PATH) writeFileSync(OUT_PATH, JSON.stringify(results, null, 2) + '\n');
    console.log(JSON.stringify({ verdict: results.verdict, summary: results.summary }));
    process.exit(allOk ? 0 : 1);
  })
  .catch((error) => {
    results.verdict = 'PM_CC_001_T03_ERROR';
    results.error = String(error && error.stack ? error.stack : error).slice(0, 2000);
    results.summary = { total: results.checks.length, passed: results.checks.filter((c) => c.ok).length, failed: results.checks.filter((c) => !c.ok).map((c) => c.name) };
    if (OUT_PATH) writeFileSync(OUT_PATH, JSON.stringify(results, null, 2) + '\n');
    console.error(error);
    process.exit(2);
  });
