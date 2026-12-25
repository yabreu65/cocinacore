#!/usr/bin/env bash
# PM-CC-002: corredor aislado actualizado para las pruebas E2E conectadas de perfil culinario.
# Crea PostgreSQL/Redis desechables (tmpfs, puertos loopback canónicos 5435/6381), provisiona
# el esquema separado 001..038 con roles sintéticos y ejecuta SOLO el spec allowlisted con el
# proveedor local simulado. No usa OpenAI, no lee .env, no instala dependencias, no hace pull
# de imágenes y limpia por etiqueta exacta de ejecución.
set -Eeuo pipefail
umask 077

ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
TARGET="${1:-profile}"
if [[ "$#" -gt 1 ]]; then
  printf 'Uso: %s [profile|today|meal-planner]\n' "$0" >&2
  exit 2
fi
case "$TARGET" in
  profile) PLAYWRIGHT_SPEC='e2e/specs/culinary-profile-connected.spec.ts' ;;
  today) PLAYWRIGHT_SPEC='e2e/specs/today-recommendations-connected.spec.ts' ;;
  meal-planner) PLAYWRIGHT_SPEC='e2e/specs/meal-planner-connected.spec.ts' ;;
  --check-reporter)
    command -v node >/dev/null 2>&1 || { printf 'Node.js is unavailable.\n' >&2; exit 1; }
    node --check --input-type=module - <<'CHECK'
export default class Reporter { onEnd(result) { void result; } }
CHECK
    printf 'CULINARY_PROFILE_REPORTER_SYNTAX=PASS\n'
    exit 0
    ;;
  *) printf 'Selector desconocido: %s\n' "$TARGET" >&2; exit 2 ;;
esac

export PATH="/opt/homebrew/bin:/Users/yoryiabreu/.nvm/versions/node/v22.22.3/bin:/opt/homebrew/opt/postgresql@16/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
unset OPENAI_API_KEY OPENAI_ADMIN_KEY OPENAI_BASE_URL OPENAI_MODEL OPENAI_EMBEDDING_MODEL GEMINI_API_KEY GEMINI_BASE_URL EMBEDDING_PROVIDER AI_PROVIDER || true
export COCINACORE_SKIP_DOTENV=1 NEXT_TELEMETRY_DISABLED=1

command -v node >/dev/null 2>&1 || { echo 'Node.js is unavailable.' >&2; exit 1; }
command -v npm >/dev/null 2>&1 || { echo 'npm is unavailable.' >&2; exit 1; }
[[ "$(node --version)" == 'v22.22.3' ]] || { echo 'Node.js v22.22.3 is required.' >&2; exit 1; }
[[ "$(npm --version)" == '12.2.0' ]] || { echo 'npm 12.2.0 is required.' >&2; exit 1; }
command -v docker >/dev/null 2>&1 || { echo 'Docker CLI is unavailable.' >&2; exit 1; }
DOCKER_SOCKET='unix:///Users/yoryiabreu/.docker/run/docker.sock'
[[ -S "${DOCKER_SOCKET#unix://}" ]] || { echo 'the pinned local Docker socket is unavailable.' >&2; exit 1; }
DOCKER=(docker --host "$DOCKER_SOCKET")
PG_IMAGE='pgvector/pgvector:pg16'
REDIS_IMAGE='redis:7-alpine'
"${DOCKER[@]}" image inspect "$PG_IMAGE" >/dev/null 2>&1 || { echo "required exact local image $PG_IMAGE is absent; images are never pulled." >&2; exit 1; }
"${DOCKER[@]}" image inspect "$REDIS_IMAGE" >/dev/null 2>&1 || { echo "required exact local image $REDIS_IMAGE is absent; images are never pulled." >&2; exit 1; }

for port in 5435 6381; do
  node -e 'const net=require("node:net");const s=net.createServer();s.once("error",()=>process.exit(1));s.listen(Number(process.argv[1]),"127.0.0.1",()=>{s.close();process.exit(0);});' "$port" \
    || { echo "El puerto loopback canónico $port está ocupado; se requiere un entorno aislado libre." >&2; exit 1; }
done

if [[ -z "${PLAYWRIGHT_BROWSERS_PATH:-}" ]]; then
  if [[ -d "$HOME/Library/Caches/ms-playwright" ]]; then
    export PLAYWRIGHT_BROWSERS_PATH="$HOME/Library/Caches/ms-playwright"
  else
    echo 'PLAYWRIGHT_BROWSERS_PATH no está definido y no existe la caché de navegadores de Playwright.' >&2
    exit 1
  fi
fi
[[ -d "$PLAYWRIGHT_BROWSERS_PATH" ]] || { echo "PLAYWRIGHT_BROWSERS_PATH no existe: $PLAYWRIGHT_BROWSERS_PATH" >&2; exit 1; }

RUN_ID="pmcc002-$$-$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n')"
PG_CONTAINER="cocinacore-profile-e2e-pg-${RUN_ID}"
REDIS_CONTAINER="cocinacore-profile-e2e-redis-${RUN_ID}"
LABEL_KEY='com.cocinacore.culinary-profile-e2e.run'
WORKSPACE="$(mktemp -d "${TMPDIR:-/tmp}/cocinacore-profile-e2e.XXXXXX")"
PRIV_LOG="$WORKSPACE/provisioning.log"
PW_LOG="$WORKSPACE/playwright.log"
SAFE_PW_LOG="$WORKSPACE/playwright.safe.log"
: > "$PRIV_LOG"
chmod 600 "$PRIV_LOG"
PG_ID=''; REDIS_ID=''; PLAYWRIGHT_PID=''; APP_PORT=''; PROVIDER_PORT=''; RESULT_STATUS='FAIL'; PLAYWRIGHT_EXIT_CODE='unknown'

mark() { printf '%s %s\n' "$(date -u +%Y-%m-%dT%H:%M:%S.%3NZ)" "$*"; }

owned_container() {
  [[ -n "$1" ]] && [[ "$("${DOCKER[@]}" inspect --format "{{index .Config.Labels \"$LABEL_KEY\"}}" "$1" 2>/dev/null || true)" == "$RUN_ID" ]]
}

kill_tree() {
  local pid="$1" depth="${2:-0}" child
  [[ -n "$pid" ]] || return 0
  if [[ "$depth" -lt 6 ]]; then
    for child in $(pgrep -P "$pid" 2>/dev/null || true); do
      kill_tree "$child" "$((depth + 1))"
    done
  fi
  kill -TERM "$pid" >/dev/null 2>&1 || true
}

cleanup() {
  local status=$? failed=0
  trap - EXIT INT TERM
  if [[ -n "$PLAYWRIGHT_PID" ]]; then
    kill_tree "$PLAYWRIGHT_PID"
    for _ in $(seq 1 40); do kill -0 "$PLAYWRIGHT_PID" >/dev/null 2>&1 || break; sleep 0.25; done
    if kill -0 "$PLAYWRIGHT_PID" >/dev/null 2>&1; then kill_tree "$PLAYWRIGHT_PID"; sleep 1; fi
    kill -KILL "$PLAYWRIGHT_PID" >/dev/null 2>&1 || true
    wait "$PLAYWRIGHT_PID" >/dev/null 2>&1 || true
    PLAYWRIGHT_PID=''
  fi
  for pair in "$PG_CONTAINER:$PG_ID" "$REDIS_CONTAINER:$REDIS_ID"; do
    name="${pair%%:*}"; id="${pair#*:}"
    if owned_container "$id"; then "${DOCKER[@]}" rm -f -v "$id" >/dev/null 2>&1 || failed=1; fi
    if owned_container "$name"; then "${DOCKER[@]}" rm -f -v "$name" >/dev/null 2>&1 || failed=1; fi
  done
  rm -rf -- "$WORKSPACE" || failed=1
  if [[ -n "$("${DOCKER[@]}" ps -a -q --filter "label=$LABEL_KEY=$RUN_ID" 2>/dev/null)" ]]; then
    echo 'cleanup failure: quedan contenedores de esta corrida.' >&2; failed=1
  fi
  [[ ! -e "$WORKSPACE" ]] || { echo 'cleanup failure: workspace temporal presente.' >&2; failed=1; }
  if [[ "$failed" == 0 ]]; then echo "CLEANUP_OK=YES workspace_removed=YES containers_removed=YES"; else echo 'CLEANUP_OK=NO'; fi
  [[ "$failed" == 0 ]] || status=1
  echo "CULINARY_PROFILE_E2E_RESULT target=$TARGET spec=${PLAYWRIGHT_SPEC} status=$RESULT_STATUS playwright_exit=$PLAYWRIGHT_EXIT_CODE cleanup_ok=$([[ "$failed" == 0 ]] && echo YES || echo NO)"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo "PMCC002_RUN=$RUN_ID target=$TARGET spec=$PLAYWRIGHT_SPEC"
mark HARNESS_START

# Copia saneada del código (sin .env*, .git, node_modules ni .next).
SOURCE="$WORKSPACE/source"
mkdir -p "$SOURCE"
tar -cf - \
  --exclude='.env*' --exclude='*/.env*' \
  --exclude='.git' --exclude='*/.git' \
  --exclude='node_modules' --exclude='*/node_modules' \
  --exclude='.next' --exclude='*/.next' \
  -C "$ROOT" frontend db/migrations scripts | tar -xf - -C "$SOURCE"
if find "$SOURCE" -name '.env*' -print | grep -q .; then echo 'sanitized source copy contains a forbidden .env* filename.' >&2; exit 1; fi
[[ -d "$ROOT/frontend/node_modules" ]] || { echo 'existing frontend/node_modules is required.' >&2; exit 1; }
PKG_SRC=$(shasum -a 256 "$ROOT/frontend/package.json" | awk '{print $1}')
LOCK_SRC=$(shasum -a 256 "$ROOT/frontend/package-lock.json" | awk '{print $1}')
cp -cR "$ROOT/frontend/node_modules" "$SOURCE/frontend/node_modules" || { echo 'APFS copy-on-write dependency clone failed.' >&2; exit 1; }
[[ "$(shasum -a 256 "$SOURCE/frontend/package.json" | awk '{print $1}')" == "$PKG_SRC" ]] || { echo 'package.json changed during dependency copy.' >&2; exit 1; }
[[ "$(shasum -a 256 "$SOURCE/frontend/package-lock.json" | awk '{print $1}')" == "$LOCK_SRC" ]] || { echo 'package-lock.json changed during dependency copy.' >&2; exit 1; }
WS_REAL=$(node -e 'process.stdout.write(require("node:fs").realpathSync(process.argv[1]))' "$WORKSPACE")
NM_REAL=$(node -e 'process.stdout.write(require("node:fs").realpathSync(process.argv[1]))' "$SOURCE/frontend/node_modules")
case "$NM_REAL/" in "$WS_REAL/"*) ;; *) echo 'node_modules realpath escaped workspace.' >&2; exit 1 ;; esac
mark "SOURCE_SANITIZED=YES PACKAGE_JSON_MATCH=YES PACKAGE_LOCK_MATCH=YES NODE_MODULES_INSIDE_WORKSPACE=YES"

# Contenedores desechables: loopback canónico 5435/6381 y tmpfs.
PG_ID=$("${DOCKER[@]}" run --pull=never -d --name "$PG_CONTAINER" --label "$LABEL_KEY=$RUN_ID" \
  --tmpfs '/var/lib/postgresql/data:rw,noexec,nosuid,size=1g' \
  -e POSTGRES_DB=cocinacore_local_db -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -p '127.0.0.1:5435:5432' "$PG_IMAGE")
REDIS_ID=$("${DOCKER[@]}" run --pull=never -d --name "$REDIS_CONTAINER" --label "$LABEL_KEY=$RUN_ID" \
  --tmpfs '/data:rw,noexec,nosuid,size=256m' \
  -p '127.0.0.1:6381:6379' "$REDIS_IMAGE" redis-server --save "" --appendonly no)
mark "CONTAINERS_CREATED pg=$PG_ID redis=$REDIS_ID"
for _ in $(seq 90); do
  if "${DOCKER[@]}" exec "$PG_ID" pg_isready -h 127.0.0.1 -p 5432 -U postgres -d cocinacore_local_db >/dev/null 2>&1 \
     && "${DOCKER[@]}" exec "$REDIS_ID" redis-cli ping 2>/dev/null | grep -Fxq PONG; then break; fi
  sleep 1
done
"${DOCKER[@]}" exec "$PG_ID" pg_isready -h 127.0.0.1 -p 5432 -U postgres -d cocinacore_local_db >/dev/null
"${DOCKER[@]}" exec "$REDIS_ID" redis-cli ping | grep -Fxq PONG
"${DOCKER[@]}" exec "$PG_ID" sh -c "grep -q ' /var/lib/postgresql/data ' /proc/mounts" || { echo 'PostgreSQL tmpfs mount missing.' >&2; exit 1; }
"${DOCKER[@]}" exec "$REDIS_ID" sh -c "grep -q ' /data ' /proc/mounts" || { echo 'Redis tmpfs mount missing.' >&2; exit 1; }
mark "CONTAINERS_READY PG_TMPFS=YES REDIS_TMPFS=YES PG_LOOPBACK=127.0.0.1:5435 REDIS_LOOPBACK=127.0.0.1:6381"

admin_url='postgresql://postgres:postgres@127.0.0.1:5435/cocinacore_local_db'
migration_admin_password="$(openssl rand -hex 32)"
runtime_password="$(openssl rand -hex 32)"
auth_password="$(openssl rand -hex 32)"
metrics_password="$(openssl rand -hex 32)"
global_writer_password="$(openssl rand -hex 32)"
first_admin_password="$(openssl rand -hex 32)"

mark PROVISIONING_START
set +e
(
  cd "$SOURCE/frontend"
  export admin_url migration_admin_password runtime_password auth_password metrics_password global_writer_password first_admin_password
  bash "$SOURCE/scripts/lib/provision-isolated-e2e-db.sh"
) > "$PRIV_LOG" 2>&1
PROV_RC=$?
set -e
if [[ "$PROV_RC" != 0 ]]; then
  mark "PROVISIONING_FAILED rc=$PROV_RC"
  node "$ROOT/scripts/lib/redact-diagnostic-stream.mjs" < "$PRIV_LOG" 2>/dev/null | tail -n 60 || true
  exit 1
fi
mark PROVISIONING_OK

APP_PORT=$(node -e 'const net=require("node:net");const s=net.createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
PROVIDER_PORT=$(node -e 'const net=require("node:net");const s=net.createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
[[ "$APP_PORT" =~ ^[0-9]+$ && "$PROVIDER_PORT" =~ ^[0-9]+$ && "$APP_PORT" != "$PROVIDER_PORT" ]] || { echo 'no se pudieron elegir puertos libres para app/proveedor.' >&2; exit 1; }

RUN_SUFFIX="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(6).toString("hex"))')"
E2E_APP_DATABASE_URL="postgresql://cocinacore_runtime_rls:${runtime_password}@127.0.0.1:5435/cocinacore_local_db"
E2E_AUTH_DATABASE_URL="postgresql://cocinacore_auth:${auth_password}@127.0.0.1:5435/cocinacore_local_db"
E2E_OWNER_METRICS_URL="postgresql://cocinacore_owner_metrics:${metrics_password}@127.0.0.1:5435/cocinacore_local_db"
E2E_OWNER_GLOBAL_WRITER_URL="postgresql://cocinacore_global_writer:${global_writer_password}@127.0.0.1:5435/cocinacore_local_db"
E2E_REDIS_URL="redis://127.0.0.1:6381/15"
E2E_USER_EMAIL="pmcc002-user-${RUN_SUFFIX}@example.test"
E2E_OWNER_EMAIL="pmcc002-owner-${RUN_SUFFIX}@example.test"
E2E_SYNTHETIC_PASSWORD="Pmcc002-${RUN_SUFFIX}-Local!9"
AUTH_SECRET="$(openssl rand -hex 32)"
mkdir -p "$WORKSPACE/uploads"

mark PLAYWRIGHT_START
(
  cd "$SOURCE/frontend"
  env -u DATABASE_URL -u E2E_USER_EMAIL -u E2E_USER_PASSWORD -u E2E_OWNER_EMAIL -u E2E_OWNER_PASSWORD \
    "PATH=$PATH" \
    "PLAYWRIGHT_BROWSERS_PATH=$PLAYWRIGHT_BROWSERS_PATH" \
    "NEXT_TELEMETRY_DISABLED=1" \
    "AUTH_SECRET=$AUTH_SECRET" \
    "STORAGE_DRIVER=local" \
    "LOCAL_UPLOAD_DIR=$WORKSPACE/uploads" \
    "E2E_DATABASE_URL=$admin_url" \
    "E2E_APP_DATABASE_URL=$E2E_APP_DATABASE_URL" \
    "E2E_REDIS_URL=$E2E_REDIS_URL" \
    "AUTH_DATABASE_URL=$E2E_AUTH_DATABASE_URL" \
    "OWNER_METRICS_DATABASE_URL=$E2E_OWNER_METRICS_URL" \
    "OWNER_GLOBAL_WRITER_DATABASE_URL=$E2E_OWNER_GLOBAL_WRITER_URL" \
    "COCINACORE_SEPARATED_DB_LANES_ENABLED=true" \
    "COCINACORE_E2E_DISPOSABLE=true" \
    "COCINACORE_E2E_WORKERS=1" \
    "COCINACORE_SEPARATE_AUTH_DB=true" \
    "COCINACORE_SIGNUP_BOOTSTRAP_ENABLED=true" \
    "COCINACORE_SIGNUP_MAINTENANCE=false" \
    "COCINACORE_OWNER_METRICS_DB_ENABLED=true" \
    "COCINACORE_OWNER_GLOBAL_WRITER_ENABLED=true" \
    "COCINACORE_ISOLATED_E2E=1" \
    "E2E_APP_PORT=$APP_PORT" \
    "E2E_PROVIDER_PORT=$PROVIDER_PORT" \
    "E2E_USER_EMAIL=$E2E_USER_EMAIL" \
    "E2E_USER_PASSWORD=$E2E_SYNTHETIC_PASSWORD" \
    "E2E_OWNER_EMAIL=$E2E_OWNER_EMAIL" \
    "E2E_OWNER_PASSWORD=$E2E_SYNTHETIC_PASSWORD" \
    ./node_modules/.bin/playwright test "$PLAYWRIGHT_SPEC" --config=playwright.config.ts --reporter=line
) > "$PW_LOG" 2>&1 &
PLAYWRIGHT_PID=$!
set +e
wait "$PLAYWRIGHT_PID"
PLAYWRIGHT_EXIT_CODE=$?
set -e
PLAYWRIGHT_PID=''
chmod 600 "$PW_LOG" 2>/dev/null || true
mark "PLAYWRIGHT_EXIT rc=$PLAYWRIGHT_EXIT_CODE"

node "$ROOT/scripts/lib/redact-diagnostic-stream.mjs" < "$PW_LOG" > "$SAFE_PW_LOG" 2>/dev/null || : > "$SAFE_PW_LOG"
tail -n 80 "$SAFE_PW_LOG"
if [[ "$PLAYWRIGHT_EXIT_CODE" == 0 ]] && grep -Eq '[0-9]+ passed' "$SAFE_PW_LOG" && ! grep -Eq '[0-9]+ (failed|skipped)' "$SAFE_PW_LOG"; then
  RESULT_STATUS='PASS'
else
  RESULT_STATUS='FAIL'
fi
mark "PLAYWRIGHT_RESULT_STATUS=$RESULT_STATUS"
[[ "$RESULT_STATUS" == 'PASS' ]]
