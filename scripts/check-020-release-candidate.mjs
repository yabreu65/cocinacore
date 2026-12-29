#!/usr/bin/env node

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SCRIPT_DIR, "..");
const PROTECTED_BASE = "915d395aab4da8a3888d66292caa6ad259d84b9c";
const EXPECTED_020_SHA256 =
  "1fbadb829792902ef19bdb0abd2c20e39409360986c9844d9cab3105df6eb33a";
const EXPECTED_020_BYTES = 130680;
const EXPECTED_020_ENTRY = {
  id: "020",
  filename: "020_tenant_rls_hardening.sql",
  lane: "migration",
  sha256: EXPECTED_020_SHA256,
  byteLength: EXPECTED_020_BYTES,
  transactional: "required",
  legacyChecksumBackfillAllowed: false,
  catalogAdditions: [],
};
const REQUIRED_FILES = [
  "frontend/src/lib/db.ts",
  "frontend/src/lib/auth/session.ts",
  "frontend/src/app/api/auth/signup/route.ts",
  "frontend/src/app/api/auth/login/route.ts",
  "frontend/src/app/api/auth/password-reset/request/route.ts",
  "frontend/src/app/api/auth/password-reset/update/route.ts",
  "frontend/src/lib/db/repositories/signupBootstrapRepository.ts",
  "frontend/src/lib/owner/metrics.ts",
  "frontend/src/lib/owner/global-writer.ts",
  "frontend/src/lib/recipes/server-rag-context.ts",
  "frontend/src/lib/db/repositories/bookChunkRepository.ts",
  "frontend/src/app/api/owner/global-pdfs/route.ts",
  "scripts/provision-020-inert-capabilities.sql",
  "scripts/provision-signup-bootstrap-roles.sql",
  "scripts/provision-runtime-role.sql",
  "scripts/provision-auth-role.sql",
  "scripts/provision-owner-metrics-role.sql",
  "scripts/provision-global-writer-role.sql",
  "frontend/scripts/activate-020-capabilities.js",
  "frontend/scripts/prepared-capabilities-attestation.js",
  "frontend/scripts/prepared-capabilities-attestation.sql",
  "frontend/scripts/activated-capabilities-attestation.js",
  "frontend/scripts/activated-capabilities-attestation.sql",
  "scripts/test-020e-b-recovery.sh",
  "docs/ops/rls-020e-b-recovery-runbook.md",
  "docs/ops/rls-020e-c-release-readiness.md",
];
const FIRST_ADMIN_REQUIRED_FILES = [
  "frontend/scripts/activated-capabilities-024-first-admin.sql",
  "frontend/scripts/activated-capabilities-024-inventory.sql",
  "frontend/scripts/bootstrap-first-platform-admin.js",
  "scripts/provision-first-platform-admin-roles.sql",
  "scripts/test-first-platform-admin-bootstrap.sh",
];
const LEGACY_016_017_FILES = [
  "scripts/migrate-pawtech-production.sh",
  ".github/workflows/migrate-production.yml",
];

function fail(message) {
  console.error(`NO-GO: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const args = {
    root: REPO_ROOT,
    releaseSha: undefined,
    approvalReference: undefined,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const option = argv[index];
    if (option === "--help") {
      console.log(
        "Usage: node scripts/check-020-release-candidate.mjs [--root DIR] [--release-sha SHA --owner-approval-reference REF]",
      );
      process.exit(0);
    }
    if (
      !["--root", "--release-sha", "--owner-approval-reference"].includes(
        option,
      )
    )
      fail("unknown option");
    const value = argv[index + 1];
    if (!value || value.startsWith("--")) fail(`missing value for ${option}`);
    index += 1;
    if (option === "--root") args.root = path.resolve(value);
    if (option === "--release-sha") args.releaseSha = value;
    if (option === "--owner-approval-reference") args.approvalReference = value;
  }
  if (args.releaseSha && !args.approvalReference)
    fail(
      "release SHA mode requires a distinct M6-020 owner approval reference",
    );
  if (!args.releaseSha && args.approvalReference)
    fail("owner approval reference is only valid with release SHA mode");
  if (args.releaseSha && !/^[0-9a-f]{40}$/.test(args.releaseSha))
    fail("release SHA must be a full 40-character lowercase commit SHA");
  if (args.approvalReference && /^U5(?:-|$)/i.test(args.approvalReference))
    fail("the legacy U5 approval reference is not approval for M6 020");
  if (args.approvalReference && !args.approvalReference.trim())
    fail("M6-020 owner approval reference must not be empty");
  if (args.approvalReference) {
    const approval =
      /^M6-020:([0-9a-f]{40}):([A-Za-z0-9][A-Za-z0-9._/-]*)$/i.exec(
        args.approvalReference,
      );
    if (!approval)
      fail(
        "owner approval reference must use M6-020:<release-sha>:<record-id>",
      );
    if (approval[1].toLowerCase() !== args.releaseSha)
      fail("owner approval reference must bind to the exact release SHA");
  }
  if (args.releaseSha && args.root !== REPO_ROOT)
    fail("--root cannot be combined with release SHA mode");
  return args;
}

function git(args, options = {}) {
  try {
    return execFileSync("git", args, { cwd: REPO_ROOT, ...options });
  } catch {
    fail("required local Git object or ref is unavailable");
  }
}

function readCandidate(relativePath, candidateRoot, releaseSha) {
  if (releaseSha) return git(["show", `${releaseSha}:${relativePath}`]);
  try {
    return readFileSync(path.join(candidateRoot, relativePath));
  } catch {
    fail(`required candidate file is missing: ${relativePath}`);
  }
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function parseJson(buffer, name) {
  try {
    return JSON.parse(buffer.toString("utf8"));
  } catch {
    fail(`${name} is not valid JSON`);
  }
}

function checkIntegratedRelease(releaseSha) {
  if (!git(["cat-file", "-e", `${releaseSha}^{commit}`], { stdio: "ignore" }))
    return;
  try {
    execFileSync(
      "git",
      ["merge-base", "--is-ancestor", releaseSha, "refs/remotes/origin/main"],
      {
        cwd: REPO_ROOT,
        stdio: "ignore",
      },
    );
  } catch {
    fail(
      "release SHA is not integrated into the locally available origin/main ref",
    );
  }
}

function checkCandidate({ candidateRoot, releaseSha }) {
  const migrationPath = "db/migrations/020_tenant_rls_hardening.sql";
  const migration = readCandidate(migrationPath, candidateRoot, releaseSha);
  if (
    migration.length !== EXPECTED_020_BYTES ||
    sha256(migration) !== EXPECTED_020_SHA256
  )
    fail(
      "canonical migration 020 checksum or byte length differs from the reviewed contract",
    );
  console.log("PASS canonical migration 020 checksum and byte length");

  const manifest = parseJson(
    readCandidate("db/migrations/manifest.json", candidateRoot, releaseSha),
    "migration manifest",
  );
  if (!Array.isArray(manifest.migrations))
    fail("manifest migration list is missing");
  const expectedIds = Array.from({ length: 20 }, (_, index) =>
    String(index + 1).padStart(3, "0"),
  );
  const entries = manifest.migrations;
  // Historical release authorization remains bound to exactly 001–020.
  // CI may validate separately pinned successor artifacts through 033.
  const successor = !releaseSha && [21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34,35,36,37,38,39].includes(entries.length);
  const occurrenceSuccessor = !releaseSha && [22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34,35,36,37,38,39].includes(entries.length);
  const retentionSuccessor = !releaseSha && [23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34,35,36,37,38,39].includes(entries.length);
  const firstAdminSuccessor = !releaseSha && [24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34,35,36,37,38,39].includes(entries.length);
  const privatePdfSuccessor = !releaseSha && [25, 26, 27, 28, 29, 30, 31, 32, 33, 34,35,36,37,38,39].includes(entries.length);
  const equipmentSuccessor = !releaseSha && [26, 27, 28, 29, 30, 31, 32, 33, 34,35,36,37,38,39].includes(entries.length);
  const mobileProfileSuccessor = !releaseSha && [27, 28, 29, 30, 31, 32, 33, 34,35,36,37,38,39].includes(entries.length);
  const archiveSuccessor = !releaseSha && [28, 29, 30, 31, 32, 33, 34,35,36,37,38,39].includes(entries.length);
  const metricsGuardSuccessor = !releaseSha && [29, 30, 31, 32, 33, 34,35,36,37,38,39].includes(entries.length);
  const budgetSuccessor = !releaseSha && [30,31,32,33,34,35,36,37,38,39].includes(entries.length);
  const leftoversSuccessor = !releaseSha && [31,32,33,34,35,36,37,38,39].includes(entries.length);
  const fortnightSuccessor = !releaseSha && [32,33,34,35,36,37,38,39].includes(entries.length);
  const householdMarketSuccessor = !releaseSha && [33, 34,35,36,37,38,39].includes(entries.length);
  const openaiUsageSuccessor = !releaseSha && [34,35,36,37,38,39].includes(entries.length);
  const ownerCustomerMetricsSuccessor = !releaseSha && [35,36,37,38,39].includes(entries.length);
  const editorialClassificationSuccessor = !releaseSha && [36,37,38,39].includes(entries.length);
  const householdsSuccessor = !releaseSha && [37,38,39].includes(entries.length);
  const aiSpendSuccessor = !releaseSha && [38,39].includes(entries.length);
  const manualBillingSuccessor = !releaseSha && entries.length === 39;
  if (
    entries.length !== (manualBillingSuccessor ? 39 : aiSpendSuccessor ? 38 : householdsSuccessor ? 37 : editorialClassificationSuccessor ? 36 : ownerCustomerMetricsSuccessor ? 35 : openaiUsageSuccessor ? 34 : householdMarketSuccessor ? 33 : fortnightSuccessor ? 32 : leftoversSuccessor ? 31 : budgetSuccessor ? 30 : metricsGuardSuccessor ? 29 : archiveSuccessor ? 28 : mobileProfileSuccessor ? 27 : equipmentSuccessor ? 26 : privatePdfSuccessor ? 25 : firstAdminSuccessor ? 24 : retentionSuccessor ? 23 : occurrenceSuccessor ? 22 : successor ? 21 : expectedIds.length) ||
    entries.slice(0, 20).some((entry, index) => entry.id !== expectedIds[index])
  )
    fail("manifest migration sequence must contain the exact 001 through 020 prefix");
  if (successor) {
    const entry = entries[20];
    const relativePath = "db/migrations/021_inventory_price_reference.sql";
    const file = readCandidate(relativePath, candidateRoot, releaseSha);
    if (entry.id !== "021" || entry.filename !== "021_inventory_price_reference.sql" ||
        entry.lane !== "migration" || entry.transactional !== "required" ||
        entry.legacyChecksumBackfillAllowed !== false || entry.byteLength !== file.length ||
        entry.sha256 !== "90f3f0c401f8383c1d073d6717fce46b1bf8cc4347216097c3c5ab653f904a19" ||
        sha256(file) !== entry.sha256 ||
        JSON.stringify(entry.catalogAdditions) !== JSON.stringify([
          {kind: "constraint", schema: "public", identity: "tenants.tenants_currency_code_check"},
          {kind: "constraint", schema: "public", identity: "recipe_inventory_items.recipe_inventory_price_reference_check"}
        ]))
      fail("unreviewed migration 021 successor");
    console.log("PASS reviewed 021 successor present in working-tree artifact check only");
  }

  if (occurrenceSuccessor) {
    const entry = entries[21];
    const file = readCandidate("db/migrations/022_real_consumption_occurrences.sql", candidateRoot, releaseSha);
    const expected = {"id": "022", "filename": "022_real_consumption_occurrences.sql", "lane": "migration", "sha256": "371ad525d4081e801da81e9802a44af745b0091931be061af818f6ceabe073e3", "byteLength": 710, "transactional": "required", "legacyChecksumBackfillAllowed": false, "catalogAdditions": [{"kind": "constraint", "schema": "public", "identity": "real_consumption_items.real_consumption_items_ingredient_index_check"}, {"kind": "constraint", "schema": "public", "identity": "real_consumption_items.real_consumption_items_occurrence_key"}, {"kind": "index", "schema": "public", "identity": "real_consumption_items.real_consumption_items_occurrence_key"}]};
    if (JSON.stringify(entry) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256)
      fail("unreviewed migration 022 successor");
    console.log("PASS exact 022 successor in working-tree artifact check only");
  }

  if (retentionSuccessor) {
    const entry = entries[22];
    const file = readCandidate("db/migrations/023_inventory_movement_retention.sql", candidateRoot, releaseSha);
    const expected = {"id": "023", "filename": "023_inventory_movement_retention.sql", "lane": "migration", "sha256": "553a90822a22f0d46b1fdfa5bd9c97cf8129c9125c477c4af5fc0654497bebba", "byteLength": 1835, "transactional": "required", "legacyChecksumBackfillAllowed": false, "catalogAdditions": []};
    if (JSON.stringify(entry) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256)
      fail("unreviewed migration 023 successor");
    console.log("PASS exact 023 successor in working-tree artifact check only");
  }

  if (firstAdminSuccessor) {
    const entry = entries[23];
    const file = readCandidate("db/migrations/024_first_platform_admin_bootstrap.sql", candidateRoot, releaseSha);
    const expected = {
      id: "024",
      filename: "024_first_platform_admin_bootstrap.sql",
      lane: "migration",
      sha256: "2a43c9ea728735865073a25185a6ed724dfb1a4444eb9e5f39200b4e67d79944",
      byteLength: 10338,
      transactional: "required",
      legacyChecksumBackfillAllowed: false,
      catalogAdditions: [
        { kind: "table", schema: "public", identity: "public.first_platform_admin_bootstrap_claim" },
        { kind: "index", schema: "public", identity: "first_platform_admin_bootstrap_claim.first_platform_admin_bootstrap_claim_pkey" },
        { kind: "constraint", schema: "public", identity: "first_platform_admin_bootstrap_claim.first_platform_admin_bootstrap_claim_pkey" },
        { kind: "constraint", schema: "public", identity: "first_platform_admin_bootstrap_claim.first_platform_admin_bootstrap_claim_singleton_check" },
        { kind: "constraint", schema: "public", identity: "first_platform_admin_bootstrap_claim.first_platform_admin_bootstrap_claim_email_check" },
        { kind: "constraint", schema: "public", identity: "first_platform_admin_bootstrap_claim.first_platform_admin_bootstrap_claim_approval_reference_check" },
        { kind: "function", schema: "public", identity: "public.provision_first_platform_administrator" },
      ],
    };
    if (JSON.stringify(entry) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256)
      fail("unreviewed migration 024 successor");
    console.log("PASS exact 024 successor in working-tree artifact check only");
  }

  if (privatePdfSuccessor) {
    const entry = entries[24];
    const file = readCandidate("db/migrations/025_private_tenant_pdf_creation.sql", candidateRoot, releaseSha);
    const expected = {
      id: "025",
      filename: "025_private_tenant_pdf_creation.sql",
      lane: "migration",
      sha256: "6e630b5f95c9327363aee4ca42ecabccc5fec52c8a73bacf3fe6d20d30a5c9e3",
      byteLength: 2500,
      transactional: "required",
      legacyChecksumBackfillAllowed: false,
      catalogAdditions: [],
    };
    if (JSON.stringify(entry) !== JSON.stringify(expected) ||
        file.length !== expected.byteLength || sha256(file) !== expected.sha256)
      fail("unreviewed migration 025 successor");
    console.log("PASS exact 025 successor in working-tree artifact check only");
  }

  if (equipmentSuccessor) {
    const entry = entries[25];
    const file = readCandidate("db/migrations/026_kitchen_equipment.sql", candidateRoot, releaseSha);
    const expected = {
    "id": "026",
    "filename": "026_kitchen_equipment.sql",
    "lane": "migration",
    "sha256": "48b11d361287edf21e3192cbb4196dad9b5dff862db10a472e91c625dc073791",
    "byteLength": 710,
    "transactional": "required",
    "legacyChecksumBackfillAllowed": false,
    "catalogAdditions": [
        {
            "kind": "constraint",
            "schema": "public",
            "identity": "user_culinary_profiles.user_culinary_profiles_kitchen_equipment_check"
        }
    ]
};
    const inventory = readCandidate("frontend/scripts/activated-capabilities-026-inventory.sql", candidateRoot, releaseSha);
    if (JSON.stringify(entry) !== JSON.stringify(expected) || file.length !== expected.byteLength ||
        sha256(file) !== expected.sha256 || sha256(inventory) !== '6f083f68e04a5e86fb4505c490686e208e86ae77a3f7ce3ce061b6246db46117')
      fail("unreviewed migration 026 successor");
    console.log("PASS exact 026 successor in working-tree artifact check only");
  }

  if (mobileProfileSuccessor) {
    const entry = entries[26];
    const file = readCandidate("db/migrations/027_mobile_culinary_profile.sql", candidateRoot, releaseSha);
    const inventory = readCandidate("frontend/scripts/activated-capabilities-027-inventory.sql", candidateRoot, releaseSha);
    const expected = {"id": "027", "filename": "027_mobile_culinary_profile.sql", "lane": "migration", "sha256": "135bf5adacce82a6d8acc1e5794ea6794bc63dbc52b511056cb79b476ead9cc2", "byteLength": 558, "transactional": "required", "legacyChecksumBackfillAllowed": false, "catalogAdditions": [{"kind": "constraint", "schema": "public", "identity": "user_culinary_profiles.user_culinary_profiles_mobile_sections_check"}]};
    if (JSON.stringify(entry) !== JSON.stringify(expected) || file.length !== expected.byteLength ||
        sha256(file) !== expected.sha256 || sha256(inventory) !== '39800c5449dfc74a0dd85cb1525f4420024a3e1da12c1aadbaba83f128ae7b2c')
      fail("unreviewed migration 027 successor");
    console.log("PASS exact 027 successor in working-tree artifact check only");
  }

  if (archiveSuccessor) {
    const entry = entries[27];
    const file = readCandidate("db/migrations/028_inventory_archive.sql", candidateRoot, releaseSha);
    const inventory = readCandidate("frontend/scripts/activated-capabilities-028-inventory.sql", candidateRoot, releaseSha);
    const expected = {"id": "028", "filename": "028_inventory_archive.sql", "lane": "migration", "sha256": "7193fc1d874c64d4e4c6ea2c1a457ecf017ebeab24d9d23321636eee0987e674", "byteLength": 248, "transactional": "required", "legacyChecksumBackfillAllowed": false, "catalogAdditions": []};
    if (JSON.stringify(entry) !== JSON.stringify(expected) || file.length !== expected.byteLength ||
        sha256(file) !== expected.sha256 || sha256(inventory) !== '13bc0f10235bd4b1475da9b8d9a5e0bad3f7a12f8843b3cb8d3da34ff3ec5202')
      fail("unreviewed migration 028 successor");
    console.log("PASS exact 028 successor in working-tree artifact check only");
  }

  if (metricsGuardSuccessor) {
    const entry = entries[28];
    const file = readCandidate("db/migrations/029_owner_metrics_guard.bootstrap.sql", candidateRoot, releaseSha);
    const attestation = readCandidate("frontend/scripts/activated-capabilities-029-inventory.sql", candidateRoot, releaseSha);
    const expected = {"id":"029","filename":"029_owner_metrics_guard.bootstrap.sql","lane":"bootstrap","sha256":"dee9e052c808058f54698f95f35f9272eadad8d5b7f3872077028a5afe10d4bf","byteLength":37411,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[]};
    if (JSON.stringify(entry) !== JSON.stringify(expected) || file.length !== expected.byteLength ||
        sha256(file) !== expected.sha256 || sha256(attestation) !== 'b4ded04cde9ce78c10f346e738b2aa9081c55599ac0c3875c0b86abcd120e0f1')
      fail("unreviewed migration 029 successor");
    console.log("PASS exact 029 successor in working-tree artifact check only");
  }

  if (budgetSuccessor) {
    const entry = entries[29];
    const file = readCandidate("db/migrations/030_household_budget.sql", candidateRoot, releaseSha);
    const attestation = readCandidate("frontend/scripts/activated-capabilities-030-inventory.sql", candidateRoot, releaseSha);
    const expected = {"id":"030","filename":"030_household_budget.sql","lane":"migration","sha256":"3bc267cd083214a12fdd106b4ac263f7fe0dc20d9a2445603161c2456259fed1","byteLength":1350,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[{"kind":"constraint","schema":"public","identity":"tenants.tenants_budget_check"}]};
    if (JSON.stringify(entry) !== JSON.stringify(expected) || file.length !== expected.byteLength ||
        sha256(file) !== expected.sha256 || sha256(attestation) !== "a7a4a09e0e2b9c7402f85b36863a36450b95ab97710934c5db9b44c01511c628")
      fail("unreviewed migration 030 successor");
    console.log("PASS exact 030 successor in working-tree artifact check only");
  }

  if (leftoversSuccessor) {
    const expected = {"id":"031","filename":"031_household_leftovers.sql","lane":"migration","sha256":"48ceaf8ad9eef3f0e1a81db5f8d7435cd251525505ee4d88bb6cd899840cf6d6","byteLength":2491,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[{"kind":"table","schema":"public","identity":"public.household_leftovers"},{"kind":"index","schema":"public","identity":"household_leftovers.household_leftovers_pkey"},{"kind":"index","schema":"public","identity":"household_leftovers.household_leftovers_tenant_idx"},{"kind":"constraint","schema":"public","identity":"household_leftovers.household_leftovers_pkey"},{"kind":"constraint","schema":"public","identity":"household_leftovers.household_leftovers_tenant_id_fkey"},{"kind":"constraint","schema":"public","identity":"household_leftovers.household_leftovers_user_id_fkey"},{"kind":"constraint","schema":"public","identity":"household_leftovers.leftovers_name_check"},{"kind":"constraint","schema":"public","identity":"household_leftovers.leftovers_portions_check"},{"kind":"constraint","schema":"public","identity":"household_leftovers.leftovers_storage_check"},{"kind":"constraint","schema":"public","identity":"household_leftovers.leftovers_revision_check"}]};
    const file = readCandidate("db/migrations/031_household_leftovers.sql", candidateRoot, releaseSha);
    const attestation = readCandidate("frontend/scripts/activated-capabilities-031-inventory.sql", candidateRoot, releaseSha);
    if (JSON.stringify(entries[30]) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256 || sha256(attestation) !== 'b2180c57a1aebb9e333c869738da5a0ac56080e223e3675a08202236ed91bf92') fail("unreviewed migration 031 successor");
    console.log("PASS exact 031 successor in working-tree artifact check only");
  }
  if (fortnightSuccessor) {
    const expected = {"id":"032","filename":"032_household_fortnight_budget.sql","lane":"migration","sha256":"276d92030a9b7b250563710f9410dac69680883d44f740fad69e0e349125b379","byteLength":725,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[{"kind":"constraint","schema":"public","identity":"tenants.tenants_budget_fortnight_check"}]};
    const file = readCandidate("db/migrations/032_household_fortnight_budget.sql", candidateRoot, releaseSha);
    const attestation = readCandidate("frontend/scripts/activated-capabilities-032-inventory.sql", candidateRoot, releaseSha);
    if (JSON.stringify(entries[31]) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256 || sha256(attestation) !== '5df304704ecb5575dea4b4b8031ed71a85a332e0820deed0e6d77139ee0b1269') fail("unreviewed migration 032 successor");
    console.log("PASS exact 032 successor in working-tree artifact check only");
  }
  if (householdMarketSuccessor) {
    const expected = {"id":"033","filename":"033_household_market.sql","lane":"migration","sha256":"b1a90106786a49fd89a18a4076648e1539fc3675d5e22eb320d040eff18b4814","byteLength":886,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[{"kind":"constraint","schema":"public","identity":"recipe_inventory_items.inventory_item_kind_check"},{"kind":"constraint","schema":"public","identity":"shopping_list_items.shopping_item_kind_check"}]};
    const file = readCandidate("db/migrations/033_household_market.sql", candidateRoot, releaseSha);
    const attestation = readCandidate("frontend/scripts/activated-capabilities-033-inventory.sql", candidateRoot, releaseSha);
    if (JSON.stringify(entries[32]) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256 || sha256(attestation) !== 'f92af099390b4f6366b8950585d92d30c63a0394fb877ec3218ee8074f40d0c7') fail("unreviewed migration 033 successor");
    console.log("PASS exact 033 successor in working-tree artifact check only");
  }
  if (openaiUsageSuccessor) {
    const expected = {"id":"034","filename":"034_openai_usage_ledger.sql","lane":"migration","sha256":"1dbab0240bc95747ef0c7c8ef5adfed704db54903f9b3232b25055b2aeef7539","byteLength":2237,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[{"kind":"table","schema":"public","identity":"public.openai_usage_ledger"},{"kind":"index","schema":"public","identity":"openai_usage_ledger.openai_usage_ledger_pkey"},{"kind":"index","schema":"public","identity":"openai_usage_ledger.openai_usage_ledger_occurred_idx"},{"kind":"index","schema":"public","identity":"openai_usage_ledger.openai_usage_ledger_family_idx"},{"kind":"constraint","schema":"public","identity":"openai_usage_ledger.openai_usage_ledger_pkey"},{"kind":"constraint","schema":"public","identity":"openai_usage_ledger.openai_usage_identity_check"},{"kind":"constraint","schema":"public","identity":"openai_usage_ledger.openai_usage_endpoint_check"},{"kind":"constraint","schema":"public","identity":"openai_usage_ledger.openai_usage_outcome_check"},{"kind":"constraint","schema":"public","identity":"openai_usage_ledger.openai_usage_tokens_check"},{"kind":"constraint","schema":"public","identity":"openai_usage_ledger.openai_usage_cost_check"}]};
    const file = readCandidate("db/migrations/034_openai_usage_ledger.sql", candidateRoot, releaseSha);
    const inventory = readCandidate("frontend/scripts/activated-capabilities-034-inventory.sql", candidateRoot, releaseSha);
    const ledger = readCandidate("frontend/scripts/activated-capabilities-034-ledger.sql", candidateRoot, releaseSha);
    if (JSON.stringify(entries[33]) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256 || sha256(inventory) !== 'f3567035af0c4d6ebbf36271dd9b696f98e84e485abf5fb69e8bebd66959a9f0' || sha256(ledger) !== '6cb2a378a18b2309b8c00915459b3db938d022f99db7ea4caac065189774aeb0') fail("unreviewed migration 034 successor");
    console.log("PASS exact 034 successor in working-tree artifact check only");
  }
  if (ownerCustomerMetricsSuccessor) {
    const expected = {"id":"035","filename":"035_owner_customer_metrics.bootstrap.sql","lane":"bootstrap","sha256":"90e9fd2d055b47f09d4a338bf80744bdf0a2e5e3c11108fba4fd70f28372001d","byteLength":39052,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[]};
    const file = readCandidate("db/migrations/035_owner_customer_metrics.bootstrap.sql", candidateRoot, releaseSha);
    const inventory = readCandidate("frontend/scripts/activated-capabilities-035-inventory.sql", candidateRoot, releaseSha);
    if (JSON.stringify(entries[34]) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256 || sha256(inventory) !== "0da6aef472a910460db8dae7558d9e6bed88214a1ad932d8f2f4ffd388dcb5e1") fail("unreviewed migration 035 successor");
    console.log("PASS exact 035 successor in working-tree artifact check only");
  }
  if (editorialClassificationSuccessor) {
    const expected = {"id":"036","filename":"036_global_book_editorial_classifications.sql","lane":"migration","sha256":"c7006c589eb1524281fd06965cd076dd42c3cc7a9fe92734180fd851514c4a45","byteLength":2919,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[{"kind":"table","schema":"public","identity":"public.global_book_editorial_classifications"},{"kind":"index","schema":"public","identity":"global_book_editorial_classifications.global_book_editorial_classifications_pkey"},{"kind":"constraint","schema":"public","identity":"global_book_editorial_classifications.global_book_editorial_classifications_pkey"},{"kind":"constraint","schema":"public","identity":"global_book_editorial_classifications.global_book_editorial_classifications_book_id_fkey"},{"kind":"constraint","schema":"public","identity":"global_book_editorial_classifications.editorial_regions_check"},{"kind":"constraint","schema":"public","identity":"global_book_editorial_classifications.editorial_country_check"},{"kind":"constraint","schema":"public","identity":"global_book_editorial_classifications.editorial_specialties_check"},{"kind":"constraint","schema":"public","identity":"global_book_editorial_classifications.editorial_revision_check"}]};
    const file = readCandidate("db/migrations/036_global_book_editorial_classifications.sql", candidateRoot, releaseSha);
    const inventory = readCandidate("frontend/scripts/activated-capabilities-036-inventory.sql", candidateRoot, releaseSha);
    if (JSON.stringify(entries[35]) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256 || sha256(inventory) !== "1318b5c4fd4ad91d86acccf6f8bb1af02ba348746699440b51e3638fa2c5ef2e") fail("unreviewed migration 036 successor");
    console.log("PASS exact 036 successor in working-tree artifact check only");
  }
  if (householdsSuccessor) {
    const expected = {"id":"037","filename":"037_owner_household_directory.bootstrap.sql","lane":"bootstrap","sha256":"81b099e3b13a2147fa189eee6676927be38939c7c2ae723fa2164ff957822545","byteLength":40138,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[{"kind":"view","schema":"public","identity":"public.owner_household_directory"}]};
    const file = readCandidate("db/migrations/037_owner_household_directory.bootstrap.sql", candidateRoot, releaseSha);
    const inventory = readCandidate("frontend/scripts/activated-capabilities-037-inventory.sql", candidateRoot, releaseSha);
    if (JSON.stringify(entries[36]) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256 || sha256(inventory) !== "0d877e9a0c34c819c9c2d2c053d9ba1da89ddd4b5a027f20381790c2c920a233") fail("unreviewed migration 037 successor");
    console.log("PASS exact 037 successor in working-tree artifact check only");
  }
  if (aiSpendSuccessor) {
    const expected = {"id":"038","filename":"038_ai_spend_control.sql","lane":"migration","sha256":"49d008dbde7a0ba9cea2f04a6a183a25f22a54a91f3b5fdf2d5b6b21ac0216ab","byteLength":16987,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[{"kind":"table","schema":"public","identity":"public.ai_spend_budget"},{"kind":"index","schema":"public","identity":"ai_spend_budget.ai_spend_budget_pkey"},{"kind":"constraint","schema":"public","identity":"ai_spend_budget.ai_spend_budget_pkey"},{"kind":"constraint","schema":"public","identity":"ai_spend_budget.ai_spend_budget_period_month_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_budget.ai_spend_budget_monthly_budget_micro_usd_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_budget.ai_spend_budget_updated_by_fkey"},{"kind":"table","schema":"public","identity":"public.ai_spend_household_limits"},{"kind":"index","schema":"public","identity":"ai_spend_household_limits.ai_spend_household_limits_pkey"},{"kind":"index","schema":"public","identity":"ai_spend_household_limits.ai_spend_household_limits_tenant_idx"},{"kind":"constraint","schema":"public","identity":"ai_spend_household_limits.ai_spend_household_limits_pkey"},{"kind":"constraint","schema":"public","identity":"ai_spend_household_limits.ai_spend_household_limits_limit_micro_usd_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_household_limits.ai_spend_household_limits_period_month_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_household_limits.ai_spend_household_limits_tenant_id_fkey"},{"kind":"constraint","schema":"public","identity":"ai_spend_household_limits.ai_spend_household_limits_updated_by_fkey"},{"kind":"table","schema":"public","identity":"public.ai_spend_reservations"},{"kind":"index","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_pkey"},{"kind":"index","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_period_idx"},{"kind":"index","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_active_idx"},{"kind":"constraint","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_pkey"},{"kind":"constraint","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_feature_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_period_month_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_status_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_reserved_micro_usd_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_settled_micro_usd_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_attempt_id_fkey"},{"kind":"constraint","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_tenant_id_fkey"},{"kind":"constraint","schema":"public","identity":"ai_spend_reservations.ai_spend_reservations_user_id_fkey"},{"kind":"table","schema":"public","identity":"public.ai_spend_audit"},{"kind":"index","schema":"public","identity":"ai_spend_audit.ai_spend_audit_pkey"},{"kind":"index","schema":"public","identity":"ai_spend_audit.ai_spend_audit_period_idx"},{"kind":"constraint","schema":"public","identity":"ai_spend_audit.ai_spend_audit_pkey"},{"kind":"constraint","schema":"public","identity":"ai_spend_audit.ai_spend_audit_action_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_audit.ai_spend_audit_details_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_audit.ai_spend_audit_actor_fkey"},{"kind":"table","schema":"public","identity":"public.ai_spend_rejections"},{"kind":"index","schema":"public","identity":"ai_spend_rejections.ai_spend_rejections_pkey"},{"kind":"index","schema":"public","identity":"ai_spend_rejections.ai_spend_rejections_period_idx"},{"kind":"constraint","schema":"public","identity":"ai_spend_rejections.ai_spend_rejections_pkey"},{"kind":"constraint","schema":"public","identity":"ai_spend_rejections.ai_spend_rejections_reason_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_rejections.ai_spend_rejections_scope_check"},{"kind":"constraint","schema":"public","identity":"ai_spend_rejections.ai_spend_rejections_estimated_micro_usd_check"},{"kind":"function","schema":"public","identity":"public.request_ai_spend_reservation"}]};
    const file = readCandidate("db/migrations/038_ai_spend_control.sql", candidateRoot, releaseSha);
    const inventory = readCandidate("frontend/scripts/activated-capabilities-038-inventory.sql", candidateRoot, releaseSha);
    if (JSON.stringify(entries[37]) !== JSON.stringify(expected) || file.length !== expected.byteLength || sha256(file) !== expected.sha256 || sha256(inventory) !== "b0a428e77c2e6278775916c639cfc0ce8755b581658cbb8bc5cd9e84d2211655") fail("unreviewed migration 038 successor");
    console.log("PASS exact 038 successor in working-tree artifact check only");
  }
  if (manualBillingSuccessor) {
    const expected = {"id":"039","filename":"039_manual_billing.sql","lane":"migration","sha256":"1f31f8fabeb5cf18c7e4fff421c91d2d6fae309325d68f23c57501c71a5ec782","byteLength":6375,"transactional":"required","legacyChecksumBackfillAllowed":false,"catalogAdditions":[{"kind":"table","schema":"public","identity":"public.billing_offers"},{"kind":"table","schema":"public","identity":"public.billing_subscriptions"},{"kind":"table","schema":"public","identity":"public.billing_payments"},{"kind":"index","schema":"public","identity":"billing_offers.billing_offers_pkey"},{"kind":"constraint","schema":"public","identity":"billing_offers.billing_offers_bank_instructions_check"},{"kind":"constraint","schema":"public","identity":"billing_offers.billing_offers_country_check"},{"kind":"constraint","schema":"public","identity":"billing_offers.billing_offers_pkey"},{"kind":"constraint","schema":"public","identity":"billing_offers.billing_offers_plan_check"},{"kind":"constraint","schema":"public","identity":"billing_offers.billing_offers_price_minor_check"},{"kind":"index","schema":"public","identity":"billing_payments.billing_payments_one_pending"},{"kind":"index","schema":"public","identity":"billing_payments.billing_payments_pkey"},{"kind":"index","schema":"public","identity":"billing_payments.billing_payments_reference"},{"kind":"index","schema":"public","identity":"billing_payments.billing_payments_tenant_date"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_bank_reference_check"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_check"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_country_check"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_decided_by_fkey"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_decision_note_check"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_pkey"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_plan_check"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_price_minor_check"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_receipt_check"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_receipt_type_check"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_status_check"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_submitted_by_fkey"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_tenant_id_fkey"},{"kind":"constraint","schema":"public","identity":"billing_payments.billing_payments_tenant_name_check"},{"kind":"index","schema":"public","identity":"billing_subscriptions.billing_subscriptions_pkey"},{"kind":"constraint","schema":"public","identity":"billing_subscriptions.billing_subscriptions_pkey"},{"kind":"constraint","schema":"public","identity":"billing_subscriptions.billing_subscriptions_tenant_id_fkey"}]};
    const file = readCandidate('db/migrations/039_manual_billing.sql', candidateRoot, releaseSha);
    const inventory = readCandidate('frontend/scripts/activated-capabilities-039-inventory.sql', candidateRoot, releaseSha);
    if (JSON.stringify(entries[38]) !== JSON.stringify(expected) || file.length !== expected.byteLength ||
        sha256(file) !== expected.sha256 || sha256(inventory) !== '22cb632e08cd368a8618f43aa59db81feffb70af58a8f406c3e67c68b2712279') fail('unreviewed migration 039 successor');
    console.log('PASS exact 039 successor in working-tree artifact check only');
  }
  for (const id of expectedIds.slice(0, 19)) {
    const entry = entries.find((candidate) => candidate.id === id);
    if (!entry || typeof entry.filename !== "string")
      fail(`manifest entry ${id} is missing`);
    const relativePath = `db/migrations/${entry.filename}`;
    const file = readCandidate(relativePath, candidateRoot, releaseSha);
    if (sha256(file) !== entry.sha256 || file.length !== entry.byteLength)
      fail(`manifest checksum or byte length mismatch for migration ${id}`);
    const baseline = git(["show", `${PROTECTED_BASE}:${relativePath}`]);
    if (!baseline.equals(file))
      fail(`migration ${id} differs from protected pre-M6 baseline`);
  }
  console.log(
    "PASS migrations 001–019 retain the protected baseline bytes and manifest checksums",
  );

  const entry020 = entries[19];
  if (JSON.stringify(entry020) !== JSON.stringify(EXPECTED_020_ENTRY))
    fail(
      "manifest migration 020 entry differs from the reviewed fixed contract",
    );
  console.log("PASS exact migration 020 manifest entry and sequence");

  for (const relativePath of LEGACY_016_017_FILES) {
    const candidate = readCandidate(relativePath, candidateRoot, releaseSha);
    const baseline = git(["show", `${PROTECTED_BASE}:${relativePath}`]);
    // The historical release gate is unchanged. The 022 working-tree
    // candidate alone needs an exact, bounded M5 script successor to avoid
    // executing or verifying 020+ under the old 018/019 approval.
    if (occurrenceSuccessor && relativePath === "scripts/migrate-pawtech-production.sh") {
      if (sha256(baseline) !== "c5043b278998214b966a63c3933256b65a64d724f6c8a982107763bbf8382363" ||
          sha256(candidate) !== "fba81447d8328b70bb84b8c58f1b89fb8dd20906bf74ee1051dbcdfe9593262b")
        fail("unrecognized bounded M5 migration script successor");
      console.log("PASS exact M5 script successor; approval remains limited to 018/019");
      continue;
    }
    if (!candidate.equals(baseline))
      fail(
        `historical 016/017 migration mechanism must remain unchanged: ${relativePath}`,
      );
  }
  console.log("PASS historical migration workflow and release-mode artifacts remain pinned");

  const requiredFiles = firstAdminSuccessor
    ? [...REQUIRED_FILES, ...FIRST_ADMIN_REQUIRED_FILES]
    : REQUIRED_FILES;
  for (const relativePath of requiredFiles) {
    const file = readCandidate(relativePath, candidateRoot, releaseSha);
    if (file.length === 0)
      fail(`required release asset is empty: ${relativePath}`);
  }
  console.log(
    "PASS required application, capability, and recovery assets are present",
  );
}

const args = parseArgs(process.argv.slice(2));
if (args.releaseSha) checkIntegratedRelease(args.releaseSha);

if (!args.releaseSha) {
  for (const requiredPath of [
    "db/migrations/020_tenant_rls_hardening.sql",
    "db/migrations/manifest.json",
  ]) {
    try {
      if (!statSync(path.join(args.root, requiredPath)).isFile())
        fail(`candidate path is not a file: ${requiredPath}`);
    } catch {
      fail(`candidate file is missing: ${requiredPath}`);
    }
  }
}

checkCandidate({ candidateRoot: args.root, releaseSha: args.releaseSha });
if (args.releaseSha)
  console.log(
    `PASS integrated release SHA ${args.releaseSha} (approval reference recorded separately)`,
  );
console.log(
  "READ-ONLY: this check does not approve, provision, migrate, activate, deploy, or reopen signup",
);
