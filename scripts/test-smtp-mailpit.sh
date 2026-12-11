#!/usr/bin/env bash
# Real SMTP transport smoke test; synthetic address, no application databases.
set -Eeuo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
cd "$ROOT"
umask 077
MODE=${1:-}
[[ -z "$MODE" || "$MODE" == --real-db ]]
if [[ "$MODE" == --real-db ]]; then
  [[ "${COCINACORE_SIGNUP_BOOTSTRAP_TEST:-}" == 1 ]]
fi
unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
[[ $(docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}') == unix://* ]]
PROJECT=cc-f03-mailpit-test
if [[ -n $(docker --context desktop-linux ps -aq --filter "label=com.docker.compose.project=$PROJECT") ]] ||
   docker --context desktop-linux network inspect "${PROJECT}_edge" >/dev/null 2>&1; then
  echo 'Disposable test project already exists; refusing to reuse it.'
  exit 1
fi
if lsof -nP -iTCP:8026 -iTCP:1026 -sTCP:LISTEN >/dev/null 2>&1; then
  echo 'Test ports occupied; refusing to reuse another mailbox.'
  exit 1
fi
TMP=$(mktemp -d)
touch "$TMP/unused.env"
export CC_APP_IMAGE=unused-test-image CC_OPERATIONS_IMAGE=unused-test-image
export CC_APP_ENV="$TMP/unused.env" CC_POSTGRES_ENV="$TMP/unused.env" CC_REDIS_ENV="$TMP/unused.env"
export CC_STORAGE_ENV="$TMP/unused.env" CC_STORAGE_INIT_ENV="$TMP/unused.env" CC_OPERATIONS_ENV="$TMP/unused.env"
export CC_LOCAL_PORT=4396 CC_MAILPIT_UI_PORT=8026
cat >"$TMP/host-test-only.yml" <<'YML'
services:
  mailpit:
    ports:
      - '127.0.0.1:1026:1025'
YML
cc() { docker --context desktop-linux compose -p "$PROJECT" -f docker-compose.standalone.yml -f docker-compose.standalone.local.yml -f docker-compose.standalone.mailpit.yml -f "$TMP/host-test-only.yml" "$@"; }
cleanup() {
  rc=$?
  trap - EXIT
  cc stop mailpit >/dev/null 2>&1 || true
  cc rm -f mailpit >/dev/null 2>&1 || true
  if docker --context desktop-linux network inspect "${PROJECT}_data" >/dev/null 2>&1; then
    docker --context desktop-linux network rm "${PROJECT}_data" >/dev/null || rc=1
  fi
  if docker --context desktop-linux network inspect "${PROJECT}_edge" >/dev/null 2>&1; then
    docker --context desktop-linux network rm "${PROJECT}_edge" >/dev/null || rc=1
  fi
  rm -f "$TMP/host-test-only.yml" "$TMP/unused.env"
  rmdir "$TMP"
  exit "$rc"
}
trap cleanup EXIT
cc up -d --no-deps --pull never mailpit
[[ $(docker --context desktop-linux port "$PROJECT-mailpit-1" 8025/tcp) == 127.0.0.1:8026 ]]
[[ $(docker --context desktop-linux port "$PROJECT-mailpit-1" 1025/tcp) == 127.0.0.1:1026 ]]
for i in $(seq 1 30); do
  if curl -fsS --max-time 2 http://127.0.0.1:8026/api/v1/messages >/dev/null 2>&1; then break; fi
  sleep 1
done
curl -fsS --max-time 2 http://127.0.0.1:8026/api/v1/messages >/dev/null
(cd frontend && COCINACORE_MAILPIT_TEST=1 ./node_modules/.bin/vitest run src/lib/email/smtp-mailpit.integration.test.ts)

if [[ "$MODE" == --real-db ]]; then
  (cd frontend && COCINACORE_SMTP_REAL_DB_TEST=1 ./node_modules/.bin/vitest run     src/app/api/auth/signup/signup-bootstrap-http.integration.test.ts -t 'creates account, owner membership and session; login and duplicate work')
fi
