#!/bin/bash
# PC04.1 disposable harness: real-PostgreSQL integration for the AI spend gate.
# Private PostgreSQL only: pgvector:pg16, tmpfs data, loopback port, container
# removed on exit (ownership-verified). Applies migrations 001..019 via the
# official runner, then 034+038+fixtures directly, then runs the gate suite.
set -euo pipefail
export PATH="/Users/yoryiabreu/.nvm/versions/node/v22.22.3/bin:/opt/homebrew/opt/postgresql@16/bin:/usr/local/bin:/usr/bin:/bin"
[[ $(node -p 'process.version') == v22.22.3 ]]

W=/Users/yoryiabreu/proyectos/cocinacore-worktrees/cc-adm03-20261222
IMAGE=pgvector/pgvector:pg16
TS=$(date +%s)-$$
NAME="cocinacore-ai-spend-gate-$TS"
DB=ai_spend_disposable
CONTAINER=''
cleanup() {
  local status=$?
  trap - EXIT INT TERM
  if [[ -n "$CONTAINER" ]]; then
    label=$(docker inspect --format '{{index .Config.Labels "cocinacore.ai-spend-gate.disposable"}}' "$CONTAINER" 2>/dev/null || true)
    if [[ "$label" == "$NAME" ]]; then
      docker rm -f "$CONTAINER" >/dev/null
      echo "Removed private disposable $NAME"
    else
      echo "FAIL: ownership mismatch; container left running" >&2
      status=1
    fi
  fi
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

CONTAINER=$(docker run --pull=never --rm -d --name "$NAME" \
  --label "cocinacore.ai-spend-gate.disposable=$NAME" \
  -e POSTGRES_PASSWORD=ai_spend_disposable_only -e POSTGRES_DB="$DB" \
  --publish '127.0.0.1::5432' --tmpfs /var/lib/postgresql/data:rw,nosuid,size=512m "$IMAGE")
mounts=$(docker inspect --format '{{range .Mounts}}{{println .Type}}{{end}}' "$CONTAINER")
[[ -z "$mounts" ]] || { echo 'FAIL: unexpected persistent mount' >&2; exit 1; }
PORT=$(docker port "$CONTAINER" 5432/tcp | sed -n 's/^127\.0\.0\.1://p' | head -1)
[[ "$PORT" =~ ^[0-9]+$ ]]
echo "Private PostgreSQL: $NAME loopback port $PORT (tmpfs)"
for i in $(seq 60); do
  docker exec "$CONTAINER" pg_isready -U postgres -d "$DB" >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$CONTAINER" pg_isready -U postgres -d "$DB"

ADMIN_URL="postgresql://postgres:ai_spend_disposable_only@127.0.0.1:$PORT/$DB"

# fixture roles required by migrations 018-019 and the RLS harness
docker exec -i "$CONTAINER" psql -X -U postgres -d "$DB" -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
create role cocinacore_user nologin nosuperuser nobypassrls nocreatedb nocreaterole noinherit noreplication;
SQL

cd "$W"
COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=false \
  DATABASE_URL="$ADMIN_URL" unset MIGRATIONS_DIR 2>/dev/null || true
COCINACORE_SKIP_DOTENV=1 COCINACORE_SEPARATED_DB_LANES_ENABLED=false \
  DATABASE_URL="$ADMIN_URL" node frontend/scripts/run-migrations.js --stop-after 019

# prepared-lane fixtures for 020..037 would exceed this harness; the spend gate
# needs exactly: 034 ledger + 038 tables + 020's runtime_identity_probe + tenants/users.
# 020-derived fixtures the 034/038 policies reference (034/038 are post-020):
docker exec -i "$CONTAINER" psql -X -U postgres -d "$DB" -v ON_ERROR_STOP=1 <<'SQL' >/dev/null
create role cocinacore_schema_owner nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit;
create role cocinacore_runtime_rls login password 'runtime_gate_only' nosuperuser nocreatedb nocreaterole noreplication nobypassrls inherit;
create role cocinacore_auth login password 'auth_gate_only' nosuperuser nocreatedb nocreaterole noreplication nobypassrls inherit;
create role cocinacore_identity_probe nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit;
create role cocinacore_metrics_view_owner nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit;
create role cocinacore_global_writer_view_owner nologin nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit;
create role cocinacore_owner_metrics login password 'metrics_gate_only' nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit;
create role cocinacore_global_writer login password 'writer_gate_only' nosuperuser nocreatedb nocreaterole noreplication nobypassrls noinherit;
grant cocinacore_identity_probe, cocinacore_metrics_view_owner, cocinacore_global_writer_view_owner to cocinacore_runtime_rls;
-- membership inheritance gives the runtime role SELECT on owner-owned relations
-- (the real 020 attestation relies on this same mechanism)
grant usage on schema public to cocinacore_runtime_rls, cocinacore_auth;
-- 020 already created platform_owners/premium_review_reports (migrations 001-019
-- include the pre-020 schema); add only the metrics-owner grants the runtime inherits
grant select (user_id, requires_manual_review) on public.platform_owners to cocinacore_metrics_view_owner;
grant select on public.premium_review_reports to cocinacore_metrics_view_owner;
create view public.runtime_identity_probe as select 1 as available;
alter view public.runtime_identity_probe owner to cocinacore_identity_probe;
create view public.owner_metrics_rls_guard as select true as available where false;
alter view public.owner_metrics_rls_guard owner to cocinacore_metrics_view_owner;
SQL

docker cp "$W/db/migrations/034_openai_usage_ledger.sql" "$CONTAINER:/tmp/m034.sql" >/dev/null
docker cp "$W/db/migrations/038_ai_spend_control.sql" "$CONTAINER:/tmp/m038.sql" >/dev/null
docker exec -i "$CONTAINER" psql -X -U postgres -d "$DB" -v ON_ERROR_STOP=1 \
  -f /tmp/m034.sql >/dev/null
docker exec -i "$CONTAINER" psql -X -U postgres -d "$DB" -v ON_ERROR_STOP=1 \
  -f /tmp/m038.sql >/dev/null
echo "Migrations 034 + 038 applied"

cd frontend
COCINACORE_SKIP_DOTENV=1 \
  COCINACORE_AI_SPEND_GATE_TEST=1 \
  AI_SPEND_ADMIN_URL="$ADMIN_URL" \
  AI_SPEND_RUNTIME_URL="postgresql://cocinacore_runtime_rls:runtime_gate_only@127.0.0.1:$PORT/$DB" \
  node node_modules/vitest/vitest.mjs run \
  src/lib/ai/spend-gate.integration.test.ts \
  src/lib/ai/spend-security.integration.test.ts \
  --maxWorkers=1 --reporter=verbose
