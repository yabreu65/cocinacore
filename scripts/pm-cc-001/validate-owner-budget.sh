#!/bin/bash
# PM-CC-001 T03 — Validación aislada del presupuesto IA con PostgreSQL real y sesiones autenticadas.
# No toca la pila local (cocinacore-final-local-*), ni staging/producción, ni usa APIs de pago.
set -Eeuo pipefail
umask 077
export PATH="/opt/homebrew/bin:/Users/yoryiabreu/.nvm/versions/node/v22.22.3/bin:/opt/homebrew/opt/postgresql@16/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export DOCKER_CONFIG="${DOCKER_CONFIG:-/tmp/cc-docker-config}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WORKTREE="${WORKTREE:-$(cd "$SCRIPT_DIR/../.." && pwd)}"
APP_IMAGE="${APP_IMAGE:-cocinacore-budget-local:b8fad34640243309cbbe56c178585e8272fe19c5}"
EVIDENCE_OUT="${EVIDENCE_OUT:-/tmp/pm-cc-001-budget-evidence.json}"
PGVECTOR_IMAGE="pgvector/pgvector:pg16"
REDIS_IMAGE="redis:7-alpine"
MAILPIT_IMAGE="axllent/mailpit:v1.30.0"
LOCAL_PG_CONTAINER="cocinacore-final-local-postgres-1"

RUN="pmcc001-$$-$(openssl rand -hex 3)"
NET="$RUN-net"
PG="$RUN-pg"; REDIS="$RUN-redis"; MAIL="$RUN-mail"; APP="$RUN-app"
JOBDIR="$(mktemp -d "${TMPDIR:-/tmp}/pmcc001-budget.XXXXXX")"
NODE_OUT="$JOBDIR/validation.json"

free_port() { python3 -c 'import socket; s=socket.socket(); s.bind(("127.0.0.1",0)); print(s.getsockname()[1]); s.close()'; }
PG_PORT="$(free_port)"
APP_PORT="$(free_port)"

owned_container() { [ "$(docker inspect --format '{{index .Config.Labels "pmcc001.disposable"}}' "$1" 2>/dev/null || true)" = "$RUN" ]; }
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  pkill -f "user-data-dir=$JOBDIR" >/dev/null 2>&1 || true
  for c in "$APP" "$PG" "$REDIS" "$MAIL"; do
    if owned_container "$c"; then docker rm -f -v "$c" >/dev/null 2>&1 || true; fi
  done
  if [ "$(docker network inspect --format '{{index .Labels "pmcc001.disposable"}}' "$NET" 2>/dev/null || true)" = "$RUN" ]; then
    docker network rm "$NET" >/dev/null 2>&1 || true
  fi
  if [ -f "$NODE_OUT" ]; then cp -f "$NODE_OUT" "$EVIDENCE_OUT" >/dev/null 2>&1 || true; fi
  rm -rf "$JOBDIR"
  echo "PMCC001_BUDGET_EXIT=$status"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

docker image inspect "$APP_IMAGE" >/dev/null 2>&1 || { echo "Falta la imagen local $APP_IMAGE (definir APP_IMAGE)." >&2; exit 1; }
echo "RUN=$RUN APP_PORT=$APP_PORT PG_PORT=$PG_PORT APP_IMAGE=$APP_IMAGE"
# Presupuesto local a preservar (solo lectura).
LOCAL_BUDGET_SQL='psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -tA -F"|" -c "select period_month, enabled, monthly_budget_micro_usd, coalesce(default_household_limit_micro_usd::text,'"'"'null'"'"') from ai_spend_budget order by period_month desc limit 1"'
LOCAL_BUDGET_BEFORE="$(docker exec "$LOCAL_PG_CONTAINER" sh -lc "$LOCAL_BUDGET_SQL" 2>/dev/null)"
echo "LOCAL_BUDGET_BEFORE=$LOCAL_BUDGET_BEFORE"

docker network create --label "pmcc001.disposable=$RUN" "$NET" >/dev/null
docker run --pull=never -d --name "$PG" --network "$NET" --label "pmcc001.disposable=$RUN" \
  --tmpfs /var/lib/postgresql/data:rw,size=768m \
  -e POSTGRES_DB=cocinacore_local_db -e POSTGRES_USER=postgres -e POSTGRES_PASSWORD=postgres \
  -p "127.0.0.1:$PG_PORT:5432" "$PGVECTOR_IMAGE" >/dev/null
docker run --pull=never -d --name "$REDIS" --network "$NET" --label "pmcc001.disposable=$RUN" \
  "$REDIS_IMAGE" redis-server --save "" --appendonly no >/dev/null
docker run --pull=never -d --name "$MAIL" --network "$NET" --label "pmcc001.disposable=$RUN" \
  "$MAILPIT_IMAGE" >/dev/null
for i in $(seq 90); do
  if docker exec "$PG" pg_isready -h 127.0.0.1 -U postgres -d cocinacore_local_db >/dev/null 2>&1 && docker exec "$REDIS" redis-cli ping 2>/dev/null | grep -Fxq PONG; then break; fi
  sleep 1
done
docker exec "$PG" pg_isready -h 127.0.0.1 -U postgres -d cocinacore_local_db >/dev/null
docker exec "$REDIS" redis-cli ping | grep -Fxq PONG

admin_url='postgresql://postgres:postgres@127.0.0.1:'"$PG_PORT"'/cocinacore_local_db'
migration_admin_password="$(openssl rand -hex 32)"
runtime_password="$(openssl rand -hex 32)"
auth_password="$(openssl rand -hex 32)"
metrics_password="$(openssl rand -hex 32)"
global_writer_password="$(openssl rand -hex 32)"
first_admin_password="$(openssl rand -hex 32)"


cd "$WORKTREE/frontend"
export COCINACORE_SEPARATED_DB_LANES_ENABLED=true
export BOOTSTRAP_DATABASE_URL="$admin_url"
export MIGRATION_ADMIN_PASSWORD="$migration_admin_password"
export MIGRATION_DATABASE_URL="postgresql://migration_admin:${migration_admin_password}@127.0.0.1:${PG_PORT}/cocinacore_local_db"

# M5 migrations 018/019 grant to cocinacore_user; create this inert role
# before applying those grants. The disposable E2E harness does not create it.
node <<'NODE'
const { Client } = require('pg');
(async () => {
  const client = new Client({ connectionString: process.env.BOOTSTRAP_DATABASE_URL });
  try {
    await client.connect();
    await client.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'cocinacore_user') THEN
        create role cocinacore_user nologin nosuperuser nobypassrls;
      END IF;
    END $$`);
  } finally {
    await client.end();
  }
})().catch(() => {
  console.error('Could not prepare the disposable M5 migration-grant role.');
  process.exitCode = 1;
});
NODE

npm run db:provision
npm run db:migrate -- --stop-after 019
MIGRATION_EXPECTED_PENDING=020_tenant_rls_hardening.sql,021_inventory_price_reference.sql,022_real_consumption_occurrences.sql,023_inventory_movement_retention.sql,024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate -- --verify-boundary 019

printf '\\set runtime_password %s\n\\i ../scripts/provision-runtime-role.sql\n' "$runtime_password" \
  | psql "$admin_url" -X -v ON_ERROR_STOP=1
printf '\\set auth_password %s\n\\i ../scripts/provision-auth-role.sql\n' "$auth_password" \
  | psql "$admin_url" -X -v ON_ERROR_STOP=1
printf '\\set metrics_password %s\n\\set global_writer_password %s\n\\i ../scripts/provision-020-inert-capabilities.sql\n' \
  "$metrics_password" "$global_writer_password" | psql "$admin_url" -X -1 -v ON_ERROR_STOP=1

node <<'NODE'
const { Client } = require('pg');
const { attestPreparedCapabilities } = require('./scripts/prepared-capabilities-attestation');
(async () => {
  const client = new Client({ connectionString: process.env.BOOTSTRAP_DATABASE_URL });
  try {
    await client.connect();
    await attestPreparedCapabilities(client, { required: true });
    console.log('Seven inert 020 capabilities verified.');
  } finally {
    await client.end();
  }
})().catch(() => {
  console.error('Prepared capability attestation failed.');
  process.exitCode = 1;
});
NODE
psql "$admin_url" -X -v ON_ERROR_STOP=1 -f ../scripts/rls-candidates/020e-a1-inert-capability-guard.sql

MIGRATION_EXPECTED_PENDING=020_tenant_rls_hardening.sql,021_inventory_price_reference.sql,022_real_consumption_occurrences.sql,023_inventory_movement_retention.sql,024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate -- --stop-after 020
node <<'NODE'
const { Client } = require('pg');
const { attestActivatedCapabilities } = require('./scripts/activated-capabilities-attestation');
(async () => {
  const client = new Client({ connectionString: process.env.MIGRATION_DATABASE_URL });
  try {
    await client.connect();
    const state = await attestActivatedCapabilities(client);
    if (state !== 'pending') throw new Error('Expected activation-pending state.');
    console.log('020 activation-pending state verified.');
  } finally {
    await client.end();
  }
})().catch(() => {
  console.error('Activation-pending attestation failed.');
  process.exitCode = 1;
});
NODE

verify_log="$(mktemp)"
if npm run db:migrate:verify > "$verify_log" 2>&1; then
  echo 'verify-complete unexpectedly accepted activation-pending state.' >&2
  exit 1
fi
grep -q 'ACTIVATION_PENDING' "$verify_log" || {
  echo 'verify-complete failed for an unexpected reason before R4.' >&2
  exit 1
}
python3 -c 'import os,sys; os.path.isfile(sys.argv[1]) and os.unlink(sys.argv[1])' "$verify_log"
verify_log=''

COCINACORE_ACTIVATION_DATABASE_URL="$admin_url" node scripts/activate-020-capabilities.js
MIGRATION_EXPECTED_PENDING=021_inventory_price_reference.sql,022_real_consumption_occurrences.sql,023_inventory_movement_retention.sql,024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate -- --stop-after 023

export FIRST_ADMIN_TEST_PASSWORD="$first_admin_password"
node <<'NODE'
const { Client } = require('pg');
(async () => {
  const password = process.env.FIRST_ADMIN_TEST_PASSWORD;
  if (!/^[0-9a-f]{64}$/.test(password || '')) throw new Error('Invalid disposable role password.');
  const client = new Client({ connectionString: process.env.BOOTSTRAP_DATABASE_URL });
  try {
    await client.connect();
    await client.query('CREATE ROLE cocinacore_first_admin_function_owner NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION');
    await client.query("COMMENT ON ROLE cocinacore_first_admin_function_owner IS 'CocinaCore first platform-admin function owner v1'");
    await client.query(`CREATE ROLE cocinacore_first_admin_provisioner LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION PASSWORD '${password}'`);
    await client.query("COMMENT ON ROLE cocinacore_first_admin_provisioner IS 'CocinaCore first platform-admin provisioner v1'");
    await client.query('ALTER ROLE cocinacore_first_admin_provisioner SET search_path = pg_catalog, public');
    await client.query('ALTER ROLE cocinacore_first_admin_provisioner SET row_security = on');
    await client.query('GRANT USAGE ON SCHEMA public TO cocinacore_first_admin_function_owner, cocinacore_first_admin_provisioner');
    await client.query('GRANT CONNECT ON DATABASE cocinacore_local_db TO cocinacore_first_admin_provisioner');
    await client.query('GRANT cocinacore_first_admin_function_owner TO cocinacore_schema_owner WITH INHERIT FALSE, SET TRUE');
  } finally {
    await client.end();
  }
})().catch(() => {
  console.error('Could not prepare restricted first-admin roles in the disposable database.');
  process.exitCode = 1;
});
NODE
MIGRATION_EXPECTED_PENDING=024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate -- --stop-after 024
MIGRATION_EXPECTED_PENDING=025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate -- --stop-after 025
MIGRATION_EXPECTED_PENDING=026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate -- --stop-after 026
MIGRATION_EXPECTED_PENDING=027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate
MIGRATION_EXPECTED_PENDING=029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate:bootstrap
MIGRATION_EXPECTED_PENDING=030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate
MIGRATION_EXPECTED_PENDING=035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate:bootstrap
MIGRATION_EXPECTED_PENDING=036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate
MIGRATION_EXPECTED_PENDING=037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql npm run db:migrate:bootstrap
MIGRATION_EXPECTED_PENDING=038_ai_spend_control.sql npm run db:migrate
npm run db:migrate:verify
npm run db:provision
npm run db:migrate:verify
psql "$admin_url" -X -v ON_ERROR_STOP=1 -f ../scripts/tests/test-inventory-021-constraints.sql
psql "$admin_url" -X -v ON_ERROR_STOP=1 -f ../scripts/tests/test-household-budget-030.sql
psql "$admin_url" -X -v ON_ERROR_STOP=1 -f ../scripts/tests/test-household-budget-032.sql
psql "$admin_url" -X -v ON_ERROR_STOP=1 -f ../scripts/tests/test-household-market-033.sql
psql "$admin_url" -X -v ON_ERROR_STOP=1 -f ../scripts/tests/test-owner-customer-metrics-035.sql
psql "$admin_url" -X -v ON_ERROR_STOP=1 -f ../scripts/tests/test-global-book-editorial-036.sql
psql "$admin_url" -X -v ON_ERROR_STOP=1 -f ../scripts/tests/test-owner-household-directory-037.sql



cd "$WORKTREE/frontend"
AUTH_SECRET="$(openssl rand -hex 32)"
APP_PUBLIC_URL="http://127.0.0.1:$APP_PORT"
APP_ENV_FILE="$JOBDIR/app.env"
cat > "$APP_ENV_FILE" <<ENV
NODE_ENV=production
PORT=3000
HOSTNAME=0.0.0.0
APP_PUBLIC_URL=$APP_PUBLIC_URL
DATABASE_URL=postgresql://cocinacore_runtime_rls:${runtime_password}@${PG}:5432/cocinacore_local_db
AUTH_DATABASE_URL=postgresql://cocinacore_auth:${auth_password}@${PG}:5432/cocinacore_local_db
OWNER_METRICS_DATABASE_URL=postgresql://cocinacore_owner_metrics:${metrics_password}@${PG}:5432/cocinacore_local_db
OWNER_GLOBAL_WRITER_DATABASE_URL=postgresql://cocinacore_global_writer:${global_writer_password}@${PG}:5432/cocinacore_local_db
COCINACORE_SEPARATE_AUTH_DB=true
COCINACORE_OWNER_METRICS_DB_ENABLED=true
COCINACORE_OWNER_GLOBAL_WRITER_ENABLED=true
COCINACORE_SIGNUP_BOOTSTRAP_ENABLED=true
COCINACORE_SIGNUP_MAINTENANCE=false
COCINACORE_TRUSTED_CLIENT_IDENTITY_HEADER=X-Cocina-Client-Id
AUTH_SECRET=$AUTH_SECRET
REDIS_URL=redis://${REDIS}:6379
EMAIL_FROM=CocinaCore <no-reply@example.test>
SMTP_HOST=${MAIL}
SMTP_PORT=1025
SMTP_SECURITY=mailpit
STORAGE_DRIVER=local
LOCAL_UPLOAD_DIR=/tmp/uploads
NEXT_TELEMETRY_DISABLED=1
ENV
chmod 600 "$APP_ENV_FILE"
docker run --pull=never -d --name "$APP" --network "$NET" --label "pmcc001.disposable=$RUN" \
  --env-file "$APP_ENV_FILE" -p "127.0.0.1:$APP_PORT:3000" "$APP_IMAGE" >/dev/null

BASE_URL="$APP_PUBLIC_URL"
RUNTIME_URL="postgresql://cocinacore_runtime_rls:${runtime_password}@127.0.0.1:${PG_PORT}/cocinacore_local_db"
export BASE_URL ADMIN_URL="$admin_url" RUNTIME_URL APP_CONTAINER="$APP" APP_IMAGE EVIDENCE_OUT OUT_PATH="$NODE_OUT" DOCKER_BIN="/usr/local/bin/docker" DOCKER_CONFIG CHROME_PATH="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}" NODE_PATH="$WORKTREE/frontend/node_modules"
set +e
node "$SCRIPT_DIR/validate-owner-budget.cjs"
NODE_RC=$?
set -e
echo "validation node rc=$NODE_RC"

LOCAL_BUDGET_AFTER="$(docker exec "$LOCAL_PG_CONTAINER" sh -lc "$LOCAL_BUDGET_SQL" 2>/dev/null)"
echo "LOCAL_BUDGET_AFTER=$LOCAL_BUDGET_AFTER"
if [ -f "$NODE_OUT" ]; then
python3 - "$NODE_OUT" "$LOCAL_BUDGET_BEFORE" "$LOCAL_BUDGET_AFTER" <<'PY'
import json,sys
path,before,after=sys.argv[1:4]
with open(path) as fh: data=json.load(fh)
data['localBudget']={'container':'cocinacore-final-local-postgres-1','before':before.strip(),'after':after.strip(),'preserved': before.strip()==after.strip() and '15000000' in after}
data['checks'].append({'name':'presupuesto_local_15_preservado','ok':data['localBudget']['preserved'],'detail':{'before':data['localBudget']['before'],'after':data['localBudget']['after']}})
ok=all(c['ok'] for c in data['checks'])
data['summary']={'total':len(data['checks']),'passed':sum(1 for c in data['checks'] if c['ok']),'failed':[c['name'] for c in data['checks'] if not c['ok']]}
data['verdict']='PM_CC_001_T03_PASS' if ok else 'PM_CC_001_T03_FAIL'
with open(path,'w') as fh: json.dump(data,fh,ensure_ascii=False,indent=2); fh.write('\n')
print(json.dumps({'verdict':data['verdict'],'summary':data['summary']}))
sys.exit(0 if ok else 1)
PY
MERGE_RC=$?
cp -f "$NODE_OUT" "$EVIDENCE_OUT"
exit "$MERGE_RC"
fi
exit 1
