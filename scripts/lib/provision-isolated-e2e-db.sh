#!/usr/bin/env bash
# PM-CC-002: provisión canónica 001..039 sobre PostgreSQL desechable para los E2E conectados.
# Requiere ejecutarse desde <repo>/frontend con:
#   admin_url, migration_admin_password, runtime_password, auth_password,
#   metrics_password, global_writer_password, first_admin_password exportados.
# Usa únicamente loopback 127.0.0.1:5435, imágenes locales y sin proveedores externos.
set -Eeuo pipefail
for required in admin_url migration_admin_password runtime_password auth_password metrics_password global_writer_password first_admin_password; do
  [[ -n "${!required:-}" ]] || { echo "Falta variable requerida: $required" >&2; exit 1; }
done
export COCINACORE_SKIP_DOTENV=1
export COCINACORE_SEPARATED_DB_LANES_ENABLED=true
export BOOTSTRAP_DATABASE_URL="$admin_url"
export MIGRATION_ADMIN_PASSWORD="$migration_admin_password"
export MIGRATION_DATABASE_URL="postgresql://migration_admin:${migration_admin_password}@127.0.0.1:5435/cocinacore_local_db"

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
MIGRATION_EXPECTED_PENDING=020_tenant_rls_hardening.sql,021_inventory_price_reference.sql,022_real_consumption_occurrences.sql,023_inventory_movement_retention.sql,024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate -- --verify-boundary 019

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

MIGRATION_EXPECTED_PENDING=020_tenant_rls_hardening.sql,021_inventory_price_reference.sql,022_real_consumption_occurrences.sql,023_inventory_movement_retention.sql,024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate -- --stop-after 020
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
MIGRATION_EXPECTED_PENDING=021_inventory_price_reference.sql,022_real_consumption_occurrences.sql,023_inventory_movement_retention.sql,024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate -- --stop-after 023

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
MIGRATION_EXPECTED_PENDING=024_first_platform_admin_bootstrap.sql,025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate -- --stop-after 024
MIGRATION_EXPECTED_PENDING=025_private_tenant_pdf_creation.sql,026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate -- --stop-after 025
MIGRATION_EXPECTED_PENDING=026_kitchen_equipment.sql,027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate -- --stop-after 026
MIGRATION_EXPECTED_PENDING=027_mobile_culinary_profile.sql,028_inventory_archive.sql,029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate
MIGRATION_EXPECTED_PENDING=029_owner_metrics_guard.bootstrap.sql,030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate:bootstrap
MIGRATION_EXPECTED_PENDING=030_household_budget.sql,031_household_leftovers.sql,032_household_fortnight_budget.sql,033_household_market.sql,034_openai_usage_ledger.sql,035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate
MIGRATION_EXPECTED_PENDING=035_owner_customer_metrics.bootstrap.sql,036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate:bootstrap
MIGRATION_EXPECTED_PENDING=036_global_book_editorial_classifications.sql,037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate
MIGRATION_EXPECTED_PENDING=037_owner_household_directory.bootstrap.sql,038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate:bootstrap
MIGRATION_EXPECTED_PENDING=038_ai_spend_control.sql,039_manual_billing.sql npm run db:migrate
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
