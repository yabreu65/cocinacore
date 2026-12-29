#!/usr/bin/env bash
set -Eeuo pipefail

ROOT=$(cd -- "$(dirname -- "$0")/.." && pwd)
NODE_22=/Users/yoryiabreu/.nvm/versions/node/v22.22.3/bin/node
IMAGE=pgvector/pgvector:pg16
# Reuse the canonical fresh-schema fixture for release acceptance; default
# remains the exact first-platform-admin test with its own marker.
MODE="${1:-}"
[[ "$#" -le 1 && ( -z "$MODE" || "$MODE" == --release-acceptance || "$MODE" == --repository-acceptance ) ]] || { echo 'Usage: test-first-platform-admin-bootstrap.sh [--release-acceptance|--repository-acceptance]' >&2; exit 2; }
DATABASE=first_admin_disposable
DB_ADMIN=cocinacore
MARKER=cocinacore-first-admin-disposable
if [[ "$MODE" == --release-acceptance ]]; then
  DATABASE=signup_real_disposable
  DB_ADMIN=postgres
  MARKER=cocinacore-signup-real-disposable
elif [[ "$MODE" == --repository-acceptance ]]; then
  DATABASE=signup_real_disposable
  MARKER=cocinacore-signup-real-disposable
fi
PREFIX="cocinacore-first-admin-$$-$(openssl rand -hex 3)"
CONTAINER="${PREFIX}-pg"
ADMIN_PASSWORD=$(openssl rand -hex 20)
MIGRATION_PASSWORD=$(openssl rand -hex 20)
RUNTIME_PASSWORD=$(openssl rand -hex 20)
AUTH_PASSWORD=$(openssl rand -hex 20)
METRICS_PASSWORD=$(openssl rand -hex 20)
WRITER_PASSWORD=$(openssl rand -hex 20)
FIRST_ADMIN_PROVISIONER_PASSWORD=$(openssl rand -hex 32)
PORT=
STAGE=preflight

fail() {
  printf 'FAIL first-platform-admin stage=%s reason=%s\n' "$STAGE" "$1" >&2
  exit 1
}
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  if [[ -n "$CONTAINER" ]]; then
    local label
    label=$(docker --context desktop-linux inspect --format '{{index .Config.Labels "cocinacore.first-admin.disposable"}}' "$CONTAINER" 2>/dev/null || true)
    if [[ "$label" == "$PREFIX" ]]; then
      docker --context desktop-linux rm -f "$CONTAINER" >/dev/null || status=1
    elif docker --context desktop-linux inspect "$CONTAINER" >/dev/null 2>&1; then
      printf '%s\n' 'FAIL cleanup refused unexpected container ownership' >&2
      status=1
    fi
  fi
  if docker --context desktop-linux ps -a --format '{{.Names}}' | grep -q "^${PREFIX}-"; then
    printf '%s\n' 'FAIL disposable container remains after cleanup' >&2
    status=1
  fi
  exit "$status"
}
trap cleanup EXIT INT TERM

[[ -x "$NODE_22" && "$($NODE_22 --version)" == v22.22.3 ]] || fail 'Node 22.22.3 is required'
[[ "$(df -Pk "$ROOT" | awk 'END {print $4}')" -gt 6291456 ]] || fail 'more than 6 GiB free space is required'
unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
docker --context desktop-linux image inspect "$IMAGE" >/dev/null 2>&1 || fail 'cached PostgreSQL 16 image is required; image pulls are disabled'
[[ "$(docker --context desktop-linux context inspect desktop-linux --format '{{.Endpoints.docker.Host}}')" == unix://* ]] || fail 'local Docker socket required'
docker --context desktop-linux run --pull=never --rm -d --name "$CONTAINER" \
  --label "cocinacore.first-admin.disposable=$PREFIX" \
  -e POSTGRES_DB="$DATABASE" -e POSTGRES_USER="$DB_ADMIN" -e POSTGRES_PASSWORD="$ADMIN_PASSWORD" \
  --tmpfs /var/lib/postgresql/data:rw,nosuid,size=512m -p 127.0.0.1::5432 "$IMAGE" >/dev/null
[[ "$(docker --context desktop-linux inspect --format '{{len .Mounts}}' "$CONTAINER")" == 0 ]] || fail 'database must have no persistent mounts'
[[ "$(docker --context desktop-linux inspect --format '{{index .HostConfig.Tmpfs "/var/lib/postgresql/data"}}' "$CONTAINER")" == 'rw,nosuid,size=512m' ]] || fail 'database must use the isolated tmpfs mount'
PORT=$(docker --context desktop-linux port "$CONTAINER" 5432/tcp | sed 's/.*://')
[[ "$PORT" =~ ^[0-9]+$ ]] || fail 'loopback port allocation failed'
ADMIN_URL="postgresql://$DB_ADMIN:$ADMIN_PASSWORD@127.0.0.1:$PORT/$DATABASE"
MIGRATION_URL="postgresql://migration_admin:$MIGRATION_PASSWORD@127.0.0.1:$PORT/$DATABASE"
RUNTIME_URL="postgresql://cocinacore_runtime_rls:$RUNTIME_PASSWORD@127.0.0.1:$PORT/$DATABASE"
AUTH_URL="postgresql://cocinacore_auth:$AUTH_PASSWORD@127.0.0.1:$PORT/$DATABASE"
PROVISIONER_URL="postgresql://cocinacore_first_admin_provisioner:$FIRST_ADMIN_PROVISIONER_PASSWORD@127.0.0.1:$PORT/$DATABASE"
for ((attempt=0; attempt<60; attempt++)); do
  if docker --context desktop-linux exec "$CONTAINER" pg_isready -h 127.0.0.1 -U "$DB_ADMIN" -d "$DATABASE" >/dev/null 2>&1; then break; fi
  sleep 1
done
docker --context desktop-linux exec "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" \
  -c 'create role cocinacore_user nologin nosuperuser nobypassrls nocreatedb nocreaterole noinherit noreplication' >/dev/null
docker --context desktop-linux exec "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" \
  -c "comment on database $DATABASE is '$MARKER'" >/dev/null

STAGE=database-provisioning
COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true \
  BOOTSTRAP_DATABASE_URL="$ADMIN_URL" MIGRATION_ADMIN_PASSWORD="$MIGRATION_PASSWORD" \
  "$NODE_22" "$ROOT/frontend/scripts/provision-database.js"

run_migration() {
  if [[ -n "$1" ]]; then
    COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true \
      MIGRATION_DATABASE_URL="$MIGRATION_URL" MIGRATION_EXPECTED_PENDING="$1" \
      "$NODE_22" "$ROOT/frontend/scripts/run-migrations.js" --lane migration "${@:2}"
  else
    COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true \
      MIGRATION_DATABASE_URL="$MIGRATION_URL" \
      "$NODE_22" "$ROOT/frontend/scripts/run-migrations.js" --lane migration "${@:2}"
  fi
}
STAGE=migrations-001-019
run_migration '' --stop-after 019
[[ "$(docker --context desktop-linux exec "$CONTAINER" psql -X -U "$DB_ADMIN" -d "$DATABASE" -Atqc 'select count(*) from public.schema_migrations')" == 19 ]] || fail 'expected exact 001-019 ledger'

STAGE=restricted-role-preparation
for role_pass in runtime auth; do
  if [[ "$role_pass" == runtime ]]; then
    docker --context desktop-linux exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -v "runtime_password=$RUNTIME_PASSWORD" -U "$DB_ADMIN" -d "$DATABASE" <"$ROOT/scripts/provision-runtime-role.sql" >/dev/null
  else
    docker --context desktop-linux exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -v "auth_password=$AUTH_PASSWORD" -U "$DB_ADMIN" -d "$DATABASE" <"$ROOT/scripts/provision-auth-role.sql" >/dev/null
  fi
done
docker --context desktop-linux exec -i "$CONTAINER" psql -X -1 -v ON_ERROR_STOP=1 \
  -v "metrics_password=$METRICS_PASSWORD" -v "global_writer_password=$WRITER_PASSWORD" \
  -U "$DB_ADMIN" -d "$DATABASE" <"$ROOT/scripts/provision-020-inert-capabilities.sql" >/dev/null
docker --context desktop-linux exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" \
  <"$ROOT/scripts/rls-candidates/020e-a1-inert-capability-guard.sql" >/dev/null

STAGE=migration-020
PENDING_020='020_tenant_rls_hardening.sql,021_inventory_price_reference.sql,022_real_consumption_occurrences.sql,023_inventory_movement_retention.sql,024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql'
run_migration "$PENDING_020" --stop-after 020
STAGE=activation-020
COCINACORE_ACTIVATION_DATABASE_URL="$ADMIN_URL" "$NODE_22" "$ROOT/frontend/scripts/activate-020-capabilities.js"

STAGE=migrations-021-023
PENDING_021='021_inventory_price_reference.sql,022_real_consumption_occurrences.sql,023_inventory_movement_retention.sql,024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql'
run_migration "$PENDING_021" --stop-after 023

STAGE=first-admin-role-preparation
# Feed only disposable fixture answers to the real psql prompt script.
docker --context desktop-linux cp "$ROOT/scripts/provision-first-platform-admin-roles.sql" \
  "$CONTAINER:/tmp/provision-first-platform-admin-roles.sql" >/dev/null
printf '%s\n%s\n%s\n' "$DATABASE" "$FIRST_ADMIN_PROVISIONER_PASSWORD" "$FIRST_ADMIN_PROVISIONER_PASSWORD" |
  docker --context desktop-linux exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" \
    -f /tmp/provision-first-platform-admin-roles.sql >/dev/null

STAGE=migration-024
run_migration '024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql' --stop-after 024
STAGE=migration-025
run_migration '025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql' --stop-after 025
STAGE=migration-026
run_migration '026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql' --stop-after 026
STAGE=migration-027
run_migration '027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql'
STAGE=metrics-guard-029
COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true BOOTSTRAP_DATABASE_URL="$ADMIN_URL" MIGRATION_EXPECTED_PENDING=029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql \
  "$NODE_22" "$ROOT/frontend/scripts/run-migrations.js" --lane bootstrap
STAGE=household-budget-030
run_migration '030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql' --stop-after 032
STAGE=legacy-food-preservation
# Real upgrade fixture: 032 data must retain its values and default to food on 033.
docker --context desktop-linux exec "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" -c "
  insert into public.tenants(id,name) values('03310000-0000-4000-8000-000000000001','Legacy family');
  insert into public.users(id,tenant_id,email,password_hash) values('03310000-0000-4000-8000-000000000002','03310000-0000-4000-8000-000000000001','legacy-market@example.test','fixture');
  insert into public.recipe_inventory_items(id,tenant_id,user_id,ingredient_name,quantity,unit) values('03310000-0000-4000-8000-000000000003','03310000-0000-4000-8000-000000000001','03310000-0000-4000-8000-000000000002','Arroz','2','kg');
  insert into public.shopping_list_items(id,tenant_id,user_id,ingredient_name,quantity) values('03310000-0000-4000-8000-000000000004','03310000-0000-4000-8000-000000000001','03310000-0000-4000-8000-000000000002','Tomate','1 kg');" >/dev/null
run_migration '033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql' --stop-after 033
docker --context desktop-linux exec "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" -c "
  do \$_verify\$ begin
    if not exists(select 1 from public.recipe_inventory_items where id='03310000-0000-4000-8000-000000000003' and ingredient_name='Arroz' and quantity='2' and unit='kg' and item_kind='food')
      or not exists(select 1 from public.shopping_list_items where id='03310000-0000-4000-8000-000000000004' and ingredient_name='Tomate' and quantity='1 kg' and item_kind='food')
    then raise exception '033 changed existing food data'; end if;
  end \$_verify\$;
  delete from public.tenants where id='03310000-0000-4000-8000-000000000001';" >/dev/null
STAGE=openai-usage-034
run_migration '034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql' --stop-after 034
STAGE=owner-customer-metrics-035
COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true BOOTSTRAP_DATABASE_URL="$ADMIN_URL" MIGRATION_EXPECTED_PENDING=035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql \
  "$NODE_22" "$ROOT/frontend/scripts/run-migrations.js" --lane bootstrap
docker --context desktop-linux exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" <"$ROOT/scripts/tests/test-owner-customer-metrics-035.sql" >/dev/null
STAGE=editorial-classification-036
run_migration '036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql'
COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true BOOTSTRAP_DATABASE_URL="$ADMIN_URL" MIGRATION_EXPECTED_PENDING=037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql node "$ROOT/frontend/scripts/run-migrations.js" --lane bootstrap
docker --context desktop-linux exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" <"$ROOT/scripts/tests/test-global-book-editorial-036.sql"
STAGE=ai-spend-038-and-manual-billing-039
run_migration '038_ai_spend_control.sql,039_manual_billing.sql'

STAGE=verify-complete
COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true MIGRATION_DATABASE_URL="$MIGRATION_URL" \
  "$NODE_22" "$ROOT/frontend/scripts/run-migrations.js" --lane migration --verify-complete

STAGE=household-budget-032-isolation
# Test only against the temporary fixture, and roll back all fixture data.
docker --context desktop-linux exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" <"$ROOT/scripts/tests/test-household-budget-032.sql" >/dev/null

STAGE=household-market-033-isolation
docker --context desktop-linux exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" <"$ROOT/scripts/tests/test-household-market-033.sql" >/dev/null

STAGE=provisioner-rerun
COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true \
  BOOTSTRAP_DATABASE_URL="$ADMIN_URL" MIGRATION_ADMIN_PASSWORD="$MIGRATION_PASSWORD" \
  "$NODE_22" "$ROOT/frontend/scripts/provision-database.js"
OWNER_STATE=$(docker --context desktop-linux exec "$CONTAINER" psql -X -U "$DB_ADMIN" -d "$DATABASE" -Atqc \
  "select pg_catalog.pg_get_userbyid(p.proowner)||'|'||pg_catalog.pg_get_userbyid(c.relowner) from pg_catalog.pg_proc p, pg_catalog.pg_class c where p.oid='public.provision_first_platform_administrator(text,text,text,text)'::pg_catalog.regprocedure and c.oid='public.first_platform_admin_bootstrap_claim'::pg_catalog.regclass")
[[ "$OWNER_STATE" == 'cocinacore_first_admin_function_owner|cocinacore_schema_owner' ]] || fail 'provisioner re-run changed the exact 024 function/table owners'

if [[ "$MODE" == --repository-acceptance ]]; then
  STAGE=repository-acceptance
  (
    cd "$ROOT/frontend"
    export COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true COCINACORE_SEPARATE_AUTH_DB=true
    export SIGNUP_TEST_ADMIN_URL="$ADMIN_URL" AUTH_DATABASE_URL="$AUTH_URL" DATABASE_URL="$RUNTIME_URL"
    export COCINACORE_LIBRARY_SELECTION_TEST=1 RUN_M5_U3_DB_INTEGRATION=1
    "$NODE_22" node_modules/vitest/vitest.mjs run --maxWorkers=1 --no-file-parallelism --reporter=verbose \
      src/lib/db/repositories/library-selection.integration.test.ts \
      src/lib/db/repositories/cookingSessionRepository.integration.test.ts \
      src/lib/db/repositories/fortnight-budget.integration.test.ts \
      src/lib/db/repositories/household-market.integration.test.ts
  )
  printf '%s\n' 'PASS restricted repository integration on canonical migrations 001-036; disposable database only.'
  exit 0
fi

if [[ "$MODE" == --release-acceptance ]]; then
  STAGE=current-schema-integration
  # Independent low-privilege probe identities, only in the marked tmpfs fixture.
  docker --context desktop-linux exec "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" -c "
    create role cocinacore_metrics_public_probe login password 'metrics_probe_disposable_only';
    grant connect on database signup_real_disposable to cocinacore_metrics_public_probe;
    grant usage on schema public to cocinacore_metrics_public_probe;
    create role cocinacore_global_public_probe login password 'writer_probe_disposable_only';
    grant connect on database signup_real_disposable to cocinacore_global_public_probe;
    grant usage on schema public to cocinacore_global_public_probe;" >/dev/null
  # Populate the exact existing document/RAG test fixture identities.
  docker --context desktop-linux exec "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" -c "
    insert into public.tenants(id,name) values
      ('99100000-0000-4000-8000-000000000001','Document fixture A'),
      ('99100000-0000-4000-8000-000000000002','Document fixture B');
    insert into public.users(id,email,password_hash,tenant_id,role) values
      ('99100000-0000-4000-8000-000000000003','020d3-a1@example.test','fixture','99100000-0000-4000-8000-000000000001','owner'),
      ('99100000-0000-4000-8000-000000000004','020d3-a2@example.test','fixture','99100000-0000-4000-8000-000000000001','member'),
      ('99100000-0000-4000-8000-000000000005','020d3-b1@example.test','fixture','99100000-0000-4000-8000-000000000002','owner');
    insert into public.tenant_memberships(tenant_id,user_id,role) values
      ('99100000-0000-4000-8000-000000000001','99100000-0000-4000-8000-000000000003','owner'),
      ('99100000-0000-4000-8000-000000000001','99100000-0000-4000-8000-000000000004','member'),
      ('99100000-0000-4000-8000-000000000002','99100000-0000-4000-8000-000000000005','owner');" >/dev/null
  docker --context desktop-linux exec -i "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" <"$ROOT/scripts/tests/020d3-document-fixtures.sql" >/dev/null
  (
    cd "$ROOT/frontend"
    export COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true COCINACORE_SEPARATE_AUTH_DB=true
    export SIGNUP_TEST_ADMIN_URL="$ADMIN_URL" AUTH_DATABASE_URL="$AUTH_URL" DATABASE_URL="$RUNTIME_URL"
    export OWNER_METRICS_DATABASE_URL="postgresql://cocinacore_owner_metrics:$METRICS_PASSWORD@127.0.0.1:$PORT/$DATABASE"
    export OWNER_GLOBAL_WRITER_DATABASE_URL="postgresql://cocinacore_global_writer:$WRITER_PASSWORD@127.0.0.1:$PORT/$DATABASE"
    export OWNER_METRICS_PUBLIC_PROBE_DATABASE_URL="postgresql://cocinacore_metrics_public_probe:metrics_probe_disposable_only@127.0.0.1:$PORT/$DATABASE"
    export OWNER_GLOBAL_WRITER_PUBLIC_PROBE_DATABASE_URL="postgresql://cocinacore_global_public_probe:writer_probe_disposable_only@127.0.0.1:$PORT/$DATABASE"
    export COCINACORE_SIGNUP_BOOTSTRAP_ENABLED=true COCINACORE_SIGNUP_REAL_SCHEMA_TEST=1 COCINACORE_SIGNUP_BOOTSTRAP_TEST=1
    export COCINACORE_IDENTITY_RLS_TEST=1 COCINACORE_INVENTORY_RLS_TEST=1 COCINACORE_PLANS_HISTORY_SHOPPING_RLS_TEST=1 COCINACORE_CULINARY_PROFILE_RLS_TEST=1
    export COCINACORE_DOCUMENTS_RAG_RLS_TEST=1 COCINACORE_TENANT_INVITATIONS_RLS_TEST=1 COCINACORE_OWNER_METRICS_RLS_TEST=1 COCINACORE_OWNER_GLOBAL_WRITER_RLS_TEST=1
    export COCINACORE_OWNER_METRICS_DB_ENABLED=true COCINACORE_OWNER_GLOBAL_WRITER_ENABLED=false
    "$NODE_22" node_modules/vitest/vitest.mjs run --maxWorkers=1 --no-file-parallelism --reporter=verbose \
      src/app/api/auth/signup/signup-bootstrap-http.integration.test.ts \
      src/lib/db/repositories/signup-bootstrap.integration.test.ts \
      src/lib/db/repositories/identity-rls.integration.test.ts \
      src/lib/db/repositories/inventory-rls.integration.test.ts \
      src/lib/db/repositories/shoppingListTransfer.integration.test.ts \
      src/lib/db/repositories/plans-history-shopping-rls.integration.test.ts \
      src/lib/db/repositories/culinaryProfileRls.integration.test.ts \
      src/lib/db/repositories/documents-rag-rls.integration.test.ts \
      src/lib/db/repositories/tenant-invitations-rls.integration.test.ts \
      src/lib/owner/metrics.integration.test.ts \
      src/lib/owner/global-writer.integration.test.ts
    COCINACORE_CURRENT_RELEASE_SCHEMA_TEST=1 \
      "$NODE_22" node_modules/vitest/vitest.mjs run --maxWorkers=1 --reporter=verbose \
        src/app/api/auth/signup/signup-real-schema.integration.test.ts \
        --testNamePattern='loads M5 sessions and M6 teacher context|runs M5 creation/completion and concurrent idempotent reconciliation'
  )
  STAGE=current-schema-wrong-auth
  docker --context desktop-linux exec "$CONTAINER" psql -X -v ON_ERROR_STOP=1 -U "$DB_ADMIN" -d "$DATABASE" -c "
    create role cocinacore_wrong_auth login password 'signup_wrong_auth_disposable_only';
    grant connect on database signup_real_disposable to cocinacore_wrong_auth;
    grant usage on schema public to cocinacore_wrong_auth;
    grant select on public.users to cocinacore_wrong_auth;" >/dev/null
  (
    cd "$ROOT/frontend"
    export COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true COCINACORE_SEPARATE_AUTH_DB=true
    export SIGNUP_TEST_ADMIN_URL="$ADMIN_URL" DATABASE_URL="$RUNTIME_URL"
    export AUTH_DATABASE_URL="postgresql://cocinacore_wrong_auth:signup_wrong_auth_disposable_only@127.0.0.1:$PORT/$DATABASE"
    export COCINACORE_SIGNUP_WRONG_ROLE_TEST=1 COCINACORE_SIGNUP_BOOTSTRAP_TEST=0 COCINACORE_SIGNUP_REAL_SCHEMA_TEST=0
    "$NODE_22" node_modules/vitest/vitest.mjs run --maxWorkers=1 --reporter=verbose \
      src/app/api/auth/signup/signup-bootstrap-http.integration.test.ts
  )
  printf '%s\n' 'PASS current release integration on canonical migrations 001-036; disposable database only.'
  exit 0
fi

STAGE=first-admin-integration
(
  cd "$ROOT/frontend"
  COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=true \
    COCINACORE_FIRST_ADMIN_BOOTSTRAP_TEST=1 \
    SIGNUP_TEST_ADMIN_URL="$ADMIN_URL" FIRST_ADMIN_PROVISIONER_URL="$PROVISIONER_URL" \
    AUTH_DATABASE_URL="$AUTH_URL" DATABASE_URL="$RUNTIME_URL" \
    "$NODE_22" node_modules/vitest/vitest.mjs run \
      src/lib/db/repositories/first-platform-admin-bootstrap.integration.test.ts \
      --maxWorkers=1 --reporter=dot
)
STAGE=installer-contract
"$NODE_22" --test "$ROOT/frontend/scripts/bootstrap-first-platform-admin.test.js"
printf '%s\n' 'PASS first platform-admin provisioning on canonical migrations 001-036; no persistent database or live credentials were used.'
