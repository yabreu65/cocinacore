#!/bin/sh
# PM-CC-002: contrato estático del corredor aislado de E2E conectados de perfil culinario.
set -eu

ROOT=$(CDPATH='' cd -- "$(dirname -- "$0")/../.." && pwd)
node - "$ROOT" <<'NODE'
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
const fail = (message) => {
  console.error(`culinary profile connected E2E contract failure: ${message}`);
  process.exit(1);
};
const runnerPath = path.join(root, 'scripts/test-culinary-profile-connected-e2e.sh');
if (!fs.existsSync(runnerPath)) fail('isolated connected-profile E2E runner is missing');
const runner = fs.readFileSync(runnerPath, 'utf8');
const lineOf = (re) => runner.split('\n').find((line) => re.test(line)) || '';
const has = (re) => re.test(runner);
// Código ejecutable sin líneas de comentario (los comentarios pueden nombrar archivos prohibidos).
const runnerCode = runner
  .split('\n')
  .filter((line) => !/^\s*#/.test(line))
  .join('\n');

// Selectores allowlisted y rechazo de argumentos extra antes de efectos secundarios.
const targetStart = runner.indexOf('TARGET="${1:-profile}"');
if (targetStart < 0) fail('runner must default to the profile selector');
for (const [selector, spec] of [
  ['profile', 'e2e/specs/culinary-profile-connected.spec.ts'],
  ['today', 'e2e/specs/today-recommendations-connected.spec.ts'],
  ['meal-planner', 'e2e/specs/meal-planner-connected.spec.ts'],
]) {
  const pattern = new RegExp(`${selector}\\)\\s+PLAYWRIGHT_SPEC='${spec.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}'`);
  if (!pattern.test(runner)) fail(`selector ${selector} must map to exact spec ${spec}`);
}
if (!/\*\)[^\n]*(?:exit\s+[1-9]|printf[^\n]*desconocido)/i.test(runner)) fail('unknown selectors must be rejected');
if (!/\[\[ "\$#" -gt 1 \]\]/.test(runner)) fail('extra arguments must be rejected before side effects');
if (targetStart > runner.indexOf('docker --host')) fail('selector validation must precede Docker side effects');

// Wrappers dedicados.
for (const [name, arg] of [
  ['test-culinary-profile-today-connected-e2e.sh', 'today'],
  ['test-culinary-profile-meal-planner-connected-e2e.sh', 'meal-planner'],
]) {
  const wrapperPath = path.join(root, 'scripts', name);
  if (!fs.existsSync(wrapperPath)) fail(`wrapper ${name} is missing`);
  const wrapper = fs.readFileSync(wrapperPath, 'utf8');
  if (!wrapper.includes(`test-culinary-profile-connected-e2e.sh" ${arg}`)) fail(`wrapper ${name} must select ${arg}`);
  if (!/\$#/.test(wrapper) || !/(?:-ne\s+0|!=\s+0)/.test(wrapper) || /\$@|\$\*/.test(wrapper)) {
    fail(`wrapper ${name} must reject every argument`);
  }
}

// Invocación Playwright: solo spec allowlisted y con opt-in aislado.
const playwrightLine = lineOf(/playwright test/);
if (!/playwright test "\$PLAYWRIGHT_SPEC" --config=playwright\.config\.ts/.test(playwrightLine)) {
  fail('Playwright must receive only the selected allowlisted spec and repository config');
}
if (/playwright test\s+e2e\/specs\//.test(playwrightLine)) fail('runner must never hardcode a spec argument');
for (const required of [
  'COCINACORE_ISOLATED_E2E=1',
  'E2E_APP_PORT=$APP_PORT',
  'E2E_PROVIDER_PORT=$PROVIDER_PORT',
  'E2E_DATABASE_URL=$admin_url',
  'E2E_APP_DATABASE_URL=$E2E_APP_DATABASE_URL',
  'E2E_REDIS_URL=$E2E_REDIS_URL',
  'AUTH_DATABASE_URL=$E2E_AUTH_DATABASE_URL',
  'OWNER_METRICS_DATABASE_URL=$E2E_OWNER_METRICS_URL',
  'OWNER_GLOBAL_WRITER_DATABASE_URL=$E2E_OWNER_GLOBAL_WRITER_URL',
  'COCINACORE_SEPARATED_DB_LANES_ENABLED=true',
  'COCINACORE_E2E_DISPOSABLE=true',
  'E2E_USER_EMAIL=$E2E_USER_EMAIL',
  'E2E_OWNER_EMAIL=$E2E_OWNER_EMAIL',
]) {
  if (!runner.includes(required)) fail(`Playwright invocation must export ${required}`);
}
if (!/-u E2E_USER_EMAIL -u E2E_USER_PASSWORD -u E2E_OWNER_EMAIL -u E2E_OWNER_PASSWORD/.test(runner)) {
  fail('Playwright invocation must unset inherited E2E identities before setting synthetic ones');
}
if (!/unset OPENAI_API_KEY OPENAI_ADMIN_KEY[\s\S]{0,120}GEMINI_API_KEY/.test(runner)) {
  fail('runner must unset provider credentials so no paid API can be reached');
}

// Sin lectura de .env* ni copia de archivos sensibles.
if (/(?:dotenv\/config|dotenv\.config|--env-file)/i.test(runnerCode) ||
    /(?:^|[;&|]\s*)(?:source|\.)\s+["']?[^;\n]*\.env/i.test(runnerCode) ||
    /(?:readFileSync|readFile|createReadStream|openSync)\s*\(\s*["'`][^"'`]*\.env/i.test(runnerCode)) {
  fail('runner must not read or load any .env* file');
}
for (const exclude of ['.env*', '.git', 'node_modules', '.next']) {
  const escaped = exclude.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!new RegExp(`--exclude='(?:\\*/)?${escaped}'`).test(runner)) {
    fail(`sanitized source copy must exclude ${exclude}`);
  }
}

// Dependencias: copia física APFS con hashes y contención realpath (sin symlinks externos).
for (const marker of [
  'cp -cR',
  'PACKAGE_JSON_MATCH=YES',
  'PACKAGE_LOCK_MATCH=YES',
  'NODE_MODULES_INSIDE_WORKSPACE=YES',
  'shasum -a 256',
  'realpathSync',
]) {
  if (!runner.includes(marker)) fail(`runner must keep dependency copy invariant ${marker}`);
}
if (/\bln\s+-s\b/.test(runner)) fail('runner must not create symlinked dependencies');

// Sin instalaciones, npx ni pulls de imágenes.
if (/\b(?:npm\s+(?:install|i|ci|add|update|upgrade)|npx|docker\s+pull|compose\s+pull)\b/.test(runner)) {
  fail('runner must not install dependencies or pull images');
}
for (const image of ['pgvector/pgvector:pg16', 'redis:7-alpine']) {
  if (!runner.includes(image)) fail(`runner must use exact preinstalled image ${image}`);
}
if (!/image inspect "\$PG_IMAGE"/.test(runner) || !/image inspect "\$REDIS_IMAGE"/.test(runner)) {
  fail('runner must verify the exact preinstalled images before starting containers');
}
const pulls = [...runner.matchAll(/(?:docker|\$\{DOCKER\[@\]\})[^\n]*\brun\s+--pull=never[^\n]*/g)];
if (pulls.length < 2) fail('both PostgreSQL and Redis container starts must use --pull=never');
if (/(?:--pull(?:\s+|=)(?!never\b)(?:always|missing))/.test(runner)) fail('runner must never pull images');

// Aislamiento de red y almacenamiento: loopback canónico 5435/6381, puertos libres y tmpfs.
for (const literal of ['-p \'127.0.0.1:5435:5432\'', '-p \'127.0.0.1:6381:6379\'', '--tmpfs \'/var/lib/postgresql/data:rw,noexec,nosuid,size=1g\'', '--tmpfs \'/data:rw,noexec,nosuid,size=256m\'']) {
  if (!runner.includes(literal)) fail(`runner must keep isolated container literal ${literal}`);
}
if (!/for port in 5435 6381; do[\s\S]{0,400}listen/.test(runner)) fail('runner must refuse to start when canonical loopback ports are busy');
if (!/PG_TMPFS=YES REDIS_TMPFS=YES PG_LOOPBACK=127\.0\.0\.1:5435 REDIS_LOOPBACK=127\.0\.0\.1:6381/.test(runner)) {
  fail('runner must verify tmpfs mounts and loopback canonical endpoints');
}

// Provisión canónica separada 001..038 mediante helper auditable.
const helperPath = path.join(root, 'scripts/lib/provision-isolated-e2e-db.sh');
if (!fs.existsSync(helperPath)) fail('provision-isolated-e2e-db.sh helper is missing');
const helper = fs.readFileSync(helperPath, 'utf8');
if (!runner.includes('scripts/lib/provision-isolated-e2e-db.sh')) fail('runner must call the isolated provisioning helper');
if (!runner.includes('COCINACORE_SKIP_DOTENV=1')) fail('runner must force COCINACORE_SKIP_DOTENV=1');
for (const stage of [
  'npm run db:provision',
  '--stop-after 019',
  'activate-020-capabilities.js',
  'npm run db:migrate:verify',
  '024_first_platform_admin_bootstrap.sql',
  '038_ai_spend_control.sql',
]) {
  if (!helper.includes(stage)) fail(`provisioning helper must keep canonical stage ${stage}`);
}
if (!/for required in admin_url migration_admin_password runtime_password auth_password metrics_password global_writer_password first_admin_password/.test(helper)) {
  fail('provisioning helper must require explicit synthetic credentials');
}

// Limpieza acotada por etiqueta/PID exactos, sin pkill/killall y con verificación de ausencia.
if (!/trap cleanup EXIT/.test(runner) || !/trap 'exit 130' INT/.test(runner) || !/trap 'exit 143' TERM/.test(runner)) {
  fail('runner must install EXIT/INT/TERM cleanup traps');
}
if (/pkill|killall/.test(runner)) fail('runner must not use broad process killing');
if (!/com\.cocinacore\.culinary-profile-e2e\.run/.test(runner)) fail('runner must label and verify owned containers');
if (!/owned_container[\s\S]{0,800}rm -f -v/.test(runner)) fail('runner must remove only label-owned containers');
if (!/ps -a -q --filter "label=\$LABEL_KEY=\$RUN_ID"/.test(runner)) fail('runner must verify absence by exact run label');
if (!/rm -rf -- "\$WORKSPACE"/.test(runner)) fail('runner must remove its own temporary workspace');
if (!/CLEANUP_OK=YES workspace_removed=YES containers_removed=YES/.test(runner)) fail('runner must report verified cleanup');

// Evidencia: logs privados con permisos restrictivos y salida saneada antes de imprimir.
if (!/chmod 600 "\$PRIV_LOG"/.test(runner) || !/chmod 600 "\$PW_LOG"/.test(runner)) {
  fail('runner must keep private logs mode 600');
}
if (!/scripts\/lib\/redact-diagnostic-stream\.mjs/.test(runner)) fail('runner must sanitize diagnostics before printing');
if (!/CULINARY_PROFILE_E2E_RESULT target=\$TARGET spec=\$\{PLAYWRIGHT_SPEC\} status=\$RESULT_STATUS playback_exit=|CULINARY_PROFILE_E2E_RESULT target=\$TARGET spec=\$\{PLAYWRIGHT_SPEC\} status=\$RESULT_STATUS playwright_exit=/.test(runner)) {
  fail('runner must print a bounded final result line');
}

console.log('culinary profile connected E2E contract passed');
NODE
