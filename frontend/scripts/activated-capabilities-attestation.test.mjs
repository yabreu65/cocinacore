import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';

const require = createRequire(import.meta.url);
const {
  attestActivatedCapabilities,
  loadActivationAttestation,
} = require('./activated-capabilities-attestation.js');

function mockClient(result, error) {
  const queries = [];
  return {
    queries,
    async query(sql) {
      queries.push(sql);
      if (error) throw new Error(error);
      return { rows: [{ activation_state: result }] };
    },
  };
}

describe('activated PostgreSQL state attestation', () => {
  for (const state of ['active', 'pending']) {
    it(`returns the fixed catalog result ${state}`, async () => {
      const client = mockClient(state);
      assert.equal(await attestActivatedCapabilities(client), state);
      assert.equal(client.queries.length, 1);
      assert.equal(client.queries[0], loadActivationAttestation());
      assert.match(client.queries[0], /ACTIVATED_CAPABILITIES_POLICY_MISMATCH/);
    });
  }

  it('reads the final result from PostgreSQL multi-statement queries', async () => {
    const client = {
      async query() {
        return [{ rows: [] }, { rows: [{ activation_state: 'pending' }] }];
      },
    };
    assert.equal(await attestActivatedCapabilities(client), 'pending');
  });

  it('selects the exact 021 catalog only when explicitly requested', async () => {
    const client = mockClient('active');
    assert.equal(await attestActivatedCapabilities(client, '021'), 'active');
    assert.equal(client.queries[0], loadActivationAttestation('021'));
    assert.notEqual(client.queries[0], loadActivationAttestation('020'));
    assert.match(client.queries[0], /INVENTORY_021_CONSTRAINT_MISMATCH/);
    assert.match(client.queries[0], /count\(\*\)=72/);
  });

  it('requires active 020 capabilities for 021', async () => {
    await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '021'), /ACTIVATION_PENDING/);
  });

  it('accepts the pinned 024 catalog only when 020 capabilities are active', async () => {
    const activeClient = mockClient('active');
    assert.equal(await attestActivatedCapabilities(activeClient, '024'), 'active');
    assert.equal(activeClient.queries.length, 1);
    assert.equal(activeClient.queries[0], loadActivationAttestation('024'));

    await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '024'), /ACTIVATION_PENDING/);
    const unsupportedClient = mockClient('active');
    await assert.rejects(attestActivatedCapabilities(unsupportedClient, '999'), /unsupported catalog version/);
    assert.equal(unsupportedClient.queries.length, 0);
  });

  it('pins 025 inventory and retains each earlier component without the 024 inventory', async () => {
    const inventory = readFileSync(new URL('./activated-capabilities-025-inventory.sql', import.meta.url));
    assert.equal(createHash('sha256').update(inventory).digest('hex'),
      '71793cce59481043e7fe53a067b9c59768e8d0dd3b988d588cde12fd778fe455');
    const sql = loadActivationAttestation('025');
    for (const name of ['activated-capabilities-024-first-admin.sql', 'activated-capabilities-023-retention.sql', 'activated-capabilities-022-occurrences.sql', 'activated-capabilities-025-inventory.sql']) {
      assert.ok(sql.includes(readFileSync(new URL(`./${name}`, import.meta.url), 'utf8')));
    }
    assert.ok(!sql.includes(readFileSync(new URL('./activated-capabilities-024-inventory.sql', import.meta.url), 'utf8')));
    assert.match(sql, /count\(\*\)=74 FROM actual/);
    assert.match(sql, /count\(\*\)=54 FROM expected/);
    const oldInventory = readFileSync(new URL('./activated-capabilities-024-inventory.sql', import.meta.url));
    assert.equal(createHash('sha256').update(oldInventory).digest('hex'),
      'a4de388c8f60fd4bc735bf75ed6f70ff249bb8aa2a246615114aaceab4623771');
    const text = inventory.toString();
    for (const [table, columns] of Object.entries({
      tenant_books: ['tenant_id', 'title', 'author', 'description'],
      tenant_pdf_library: ['tenant_id', 'tenant_book_id', 'storage_path', 'file_size_bytes', 'page_count', 'checksum_sha256', 'uploaded_by', 'processing_status', 'processed_chunks_count'],
    })) {
      for (const column of columns) assert.ok(text.includes(`('${table}','${column}','INSERT',false)`));
    }
    assert.match(text, /documents_tenant_books_insert','a','cocinacore_runtime_rls',true,'-','049b61188bb1ee07a817bc83960a81f7/);
    assert.match(text, /documents_tenant_pdfs_insert','a','cocinacore_runtime_rls',true,'-'/);
    assert.match(text, /AND \(tenant_book_id IS NOT NULL\)/);
    assert.match(text, /count\(\*\)=55 FROM expected/);

    await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '025'), /ACTIVATION_PENDING/);
  });

  it('pins 026 inventory and rejects pending capabilities without changing 025', async () => {
    const inventory = readFileSync(new URL('./activated-capabilities-026-inventory.sql', import.meta.url));
    assert.equal(createHash('sha256').update(inventory).digest('hex'), '6f083f68e04a5e86fb4505c490686e208e86ae77a3f7ce3ce061b6246db46117');
    const sql = loadActivationAttestation('026');
    assert.ok(sql.includes(inventory.toString()));
    assert.ok(!sql.includes(readFileSync(new URL('./activated-capabilities-025-inventory.sql', import.meta.url), 'utf8')));
    assert.match(sql, /KITCHEN_EQUIPMENT_026_COLUMN_OR_CONSTRAINT_MISMATCH/);
    assert.match(sql, /count\(\*\)=55 FROM expected/);
    assert.equal(await attestActivatedCapabilities(mockClient('active'), '026'), 'active');
    await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '026'), /ACTIVATION_PENDING/);
  });

  it('rejects modified 025 inventory without changing the 024 attestation', () => {
    const fs = require('node:fs');
    const original = fs.readFileSync;
    try {
      fs.readFileSync = function (filename, ...args) {
        const value = original.call(this, filename, ...args);
        return String(filename).endsWith('activated-capabilities-025-inventory.sql')
          ? Buffer.concat([Buffer.from(value), Buffer.from('\n-- tampered')]) : value;
      };
      assert.throws(() => loadActivationAttestation('025'), /untrusted activated-capabilities-025-inventory/);
      assert.doesNotThrow(() => loadActivationAttestation('024'));
    } finally {
      fs.readFileSync = original;
    }
  });

  it('requires both the 021 capability contract and 022 occurrence constraints', async () => {
    const client = mockClient('active');
    assert.equal(await attestActivatedCapabilities(client, '022'), 'active');
    assert.match(client.queries[0], /CONSUMPTION_022_UNIQUE_MISMATCH/);
    assert.match(client.queries[0], /CONSUMPTION_022_CHECK_MISMATCH/);
    assert.ok(client.queries[0].endsWith(loadActivationAttestation('021')));
    await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '022'), /ACTIVATION_PENDING/);
    await assert.rejects(attestActivatedCapabilities(mockClient(undefined,'CONSUMPTION_022_UNIQUE_MISMATCH'), '022'), /CONSUMPTION_022_UNIQUE_MISMATCH/);
  });

  it('requires the prior 022 contracts and the non-cascading 023 movement FK', async () => {
    const client = mockClient('active');
    assert.equal(await attestActivatedCapabilities(client, '023'), 'active');
    assert.match(client.queries[0], /INVENTORY_023_RETENTION_FK_MISMATCH/);
    assert.ok(client.queries[0].endsWith(loadActivationAttestation('022')));
    await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '023'), /ACTIVATION_PENDING/);
    await assert.rejects(attestActivatedCapabilities(mockClient(undefined, 'INVENTORY_023_RETENTION_FK_MISMATCH'), '023'), /INVENTORY_023_RETENTION_FK_MISMATCH/);
  });

  it('pins the 021 catalog bytes independently of the 020 contract', () => {
    assert.equal(createHash('sha256').update(loadActivationAttestation('021')).digest('hex'),
      '637be0a5b5c875f1f74d9088843fe2442024984e8f8d24365997301575072631');
  });

  it('rejects unknown activation results', async () => {
    await assert.rejects(
      attestActivatedCapabilities(mockClient('unknown')),
      /invalid activation state/
    );
  });

  it('fails closed on a PostgreSQL catalog mismatch', async () => {
    await assert.rejects(
      attestActivatedCapabilities(mockClient(undefined, 'ACTIVATED_CAPABILITIES_POLICY_MISMATCH')),
      /ACTIVATED_CAPABILITIES_MISMATCH.*ACTIVATED_CAPABILITIES_POLICY_MISMATCH/
    );
  });

  it('pins the read-only PG16 contract and fixed reviewed policy hashes', () => {
    const sql = loadActivationAttestation();
    const bytes = readFileSync(
      new URL('./activated-capabilities-attestation.sql', import.meta.url)
    );
    assert.equal(
      createHash('sha256').update(bytes).digest('hex'),
      '62e96281227b57c71e00879a2b019cf57beaa3e376e775c0a4d574dde38ab841'
    );
    assert.match(sql, /count\(\*\)=71/);
    assert.match(sql, /cocinacore_signup_bootstrap/);
    assert.match(sql, /cocinacore_global_writer_view_owner/);
    assert.match(sql, /owner_metrics_rls_guard/);
    assert.match(sql, /ACTIVATED_CAPABILITIES_RLS_MISMATCH/);
    assert.match(sql, /match_chunks/);
    assert.match(sql, /tenant_invitations/);
    assert.match(sql, /ACTIVATED_CAPABILITIES_RUNTIME_ACL_MISMATCH/);
    assert.match(sql, /ACTIVATED_CAPABILITIES_RUNTIME_COLUMN_ACL_MISMATCH/);
    assert.match(sql, /ACTIVATED_CAPABILITIES_RUNTIME_BOUNDARY_MISMATCH/);
  });
});

it('027 keeps table grants fixed and adds only the mobile section column grant', async () => {
  const sql = loadActivationAttestation('027');
  assert.match(sql, /count\(\*\)=55 FROM expected\),[\s\S]*?INTO valid,runtime_acl_diff/);
  assert.match(sql, /count\(\*\)=56 FROM expected\),[\s\S]*?INTO valid,runtime_column_acl_diff/);
  assert.match(sql, /'user_culinary_profiles','mobile_sections','UPDATE',false/);
  assert.match(sql, /MOBILE_PROFILE_027_COLUMN_OR_CONSTRAINT_MISMATCH/);
  assert.doesNotMatch(loadActivationAttestation('026'), /MOBILE_PROFILE_027_COLUMN_OR_CONSTRAINT_MISMATCH/);
  assert.equal(await attestActivatedCapabilities(mockClient('active'), '027'), 'active');
  await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '027'), /ACTIVATION_PENDING/);
});

it('028 preserves the prior checks and adds only the archive timestamp grant', async () => {
  const sql = loadActivationAttestation('028');
  assert.match(sql, /INVENTORY_ARCHIVE_028_COLUMN_MISMATCH/);
  assert.match(sql, /'recipe_inventory_items','archived_at','UPDATE',false/);
  assert.match(sql, /MOBILE_PROFILE_027_COLUMN_OR_CONSTRAINT_MISMATCH/);
  assert.doesNotMatch(loadActivationAttestation('027'), /INVENTORY_ARCHIVE_028_COLUMN_MISMATCH/);
  assert.equal(await attestActivatedCapabilities(mockClient('active'), '028'), 'active');
  await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '028'), /ACTIVATION_PENDING/);
});

it('029 pins the repaired metrics guard and retains all 028 checks', async () => {
  const inventory = readFileSync(new URL('./activated-capabilities-029-inventory.sql', import.meta.url));
  assert.equal(createHash('sha256').update(inventory).digest('hex'), 'b4ded04cde9ce78c10f346e738b2aa9081c55599ac0c3875c0b86abcd120e0f1');
  assert.equal(loadActivationAttestation('029'), loadActivationAttestation('028').replace('through migration 028', 'through migration 029').replace('8da147bc319c202a2ee4c8401c3d93ae', '5d0745f088ba6dc6c772378e61b3af56'));
  assert.equal(await attestActivatedCapabilities(mockClient('active'), '029'), 'active');
  await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '029'), /ACTIVATION_PENDING/);
});

it('030 preserves the 029 guard and checks only the new budget schema and column grants', async () => {
  const inventory = readFileSync(new URL('./activated-capabilities-030-inventory.sql', import.meta.url));
  assert.equal(createHash('sha256').update(inventory).digest('hex'), 'a7a4a09e0e2b9c7402f85b36863a36450b95ab97710934c5db9b44c01511c628');
  const sql = loadActivationAttestation('030');
  assert.match(sql, /HOUSEHOLD_BUDGET_030_SCHEMA_MISMATCH/);
  assert.match(sql, /HOUSEHOLD_BUDGET_030_UNEXPECTED_WRITE_ACCESS/);
  assert.match(sql, /count\(\*\)=61 FROM expected/);
  assert.match(sql, /5d0745f088ba6dc6c772378e61b3af56/);
  assert.doesNotMatch(loadActivationAttestation('029'), /HOUSEHOLD_BUDGET_030_SCHEMA_MISMATCH/);
  assert.equal(await attestActivatedCapabilities(mockClient('active'), '030'), 'active');
  await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '030'), /ACTIVATION_PENDING/);
});

it('031 retains the prior contracts and exact leftovers policies', async () => {
  const sql=loadActivationAttestation('031');
  assert.match(sql,/HOUSEHOLD_LEFTOVERS_031_SCHEMA_MISMATCH/);
  assert.match(sql,/HOUSEHOLD_BUDGET_030_SCHEMA_MISMATCH/);
  assert.match(sql,/leftovers_runtime_insert/);
  assert.doesNotMatch(loadActivationAttestation('030'),/leftovers_runtime_insert/);
  assert.equal(await attestActivatedCapabilities(mockClient('active'),'031'),'active');
  await assert.rejects(attestActivatedCapabilities(mockClient('pending'),'031'),/ACTIVATION_PENDING/);
});

it('pins 035 inventory, retains the 034 ledger and rejects pending activation or tampering', async () => {
  const inventory = readFileSync(new URL('./activated-capabilities-035-inventory.sql', import.meta.url));
  assert.equal(createHash('sha256').update(inventory).digest('hex'),
    '0da6aef472a910460db8dae7558d9e6bed88214a1ad932d8f2f4ffd388dcb5e1');
  const sql = loadActivationAttestation('035');
  assert.ok(sql.endsWith(inventory.toString()));
  assert.ok(sql.includes(readFileSync(new URL('./activated-capabilities-034-ledger.sql', import.meta.url), 'utf8')));
  assert.ok(!sql.includes(readFileSync(new URL('./activated-capabilities-034-inventory.sql', import.meta.url), 'utf8')));
  assert.match(sql, /OWNER_CUSTOMER_METRICS_035_COLUMN_ACL_MISMATCH/);
  assert.equal(await attestActivatedCapabilities(mockClient('active'), '035'), 'active');
  await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '035'), /ACTIVATION_PENDING/);
  const fs = require('node:fs');
  const original = fs.readFileSync;
  try {
    fs.readFileSync = function (filename, ...args) {
      if (String(filename).endsWith('activated-capabilities-035-inventory.sql')) return Buffer.from('modified');
      return original.call(this, filename, ...args);
    };
    assert.throws(() => loadActivationAttestation('035'), /Untrusted 035 inventory attestation/);
    assert.ok(loadActivationAttestation('034').length > 0);
  } finally {
    fs.readFileSync = original;
  }
});

it('pins 036 inventory, retains the 034 ledger and rejects pending activation or tampering', async () => {
  const inventory = readFileSync(new URL('./activated-capabilities-036-inventory.sql', import.meta.url));
  assert.equal(createHash('sha256').update(inventory).digest('hex'),
    '1318b5c4fd4ad91d86acccf6f8bb1af02ba348746699440b51e3638fa2c5ef2e');
  const sql = loadActivationAttestation('036');
  assert.ok(sql.endsWith(inventory.toString()));
  assert.ok(sql.includes(readFileSync(new URL('./activated-capabilities-034-ledger.sql', import.meta.url), 'utf8')));
  assert.ok(!sql.includes(readFileSync(new URL('./activated-capabilities-035-inventory.sql', import.meta.url), 'utf8')));
  assert.match(sql, /EDITORIAL_036_CONSTRAINT_MISMATCH/);
  assert.equal(await attestActivatedCapabilities(mockClient('active'), '036'), 'active');
  await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '036'), /ACTIVATION_PENDING/);
  const fs = require('node:fs');
  const original = fs.readFileSync;
  try {
    fs.readFileSync = function (filename, ...args) {
      if (String(filename).endsWith('activated-capabilities-036-inventory.sql')) return Buffer.from('modified');
      return original.call(this, filename, ...args);
    };
    assert.throws(() => loadActivationAttestation('036'), /Untrusted 036 inventory attestation/);
    assert.ok(loadActivationAttestation('034').length > 0);
  } finally {
    fs.readFileSync = original;
  }
});

it('pins both original and pg_dump-restored renderings of the 036 constraints in each current inventory', () => {
  const expectedForms = [
    "('editorial_country_check','e55a876931c52f4bacae240541f43096')",
    "('editorial_country_check','543d67f72089fac22f19696b167fde18')",
    "('editorial_regions_check','6fd3861382808a315e25b5a21bde3d1e')",
    "('editorial_regions_check','61825c51251e26518d45e14c41307c1a')",
    "('editorial_specialties_check','c3c49c438b701b0b6bf403bb5cc2b6e9')",
    "('editorial_specialties_check','40547592870de160ea697cd583ca17b8')",
  ];
  for (const version of ['036', '037', '038']) {
    const sql = readFileSync(new URL(`./activated-capabilities-${version}-inventory.sql`, import.meta.url), 'utf8');
    for (const form of expectedForms) assert.ok(sql.includes(form), `missing constraint form in ${version}: ${form}`);
  }
});

it('pins 038 inventory, retains the 037 contract and rejects pending activation or tampering', async () => {
  const inventory = readFileSync(new URL('./activated-capabilities-038-inventory.sql', import.meta.url));
  assert.equal(createHash('sha256').update(inventory).digest('hex'),
    'b0a428e77c2e6278775916c639cfc0ce8755b581658cbb8bc5cd9e84d2211655');
  const sql = loadActivationAttestation('038');
  assert.ok(sql.endsWith(inventory.toString()));
  assert.ok(!sql.includes(readFileSync(new URL('./activated-capabilities-037-inventory.sql', import.meta.url), 'utf8')));
  assert.match(sql, /AI_SPEND_038_FUNCTION_ACL_MISMATCH/);
  assert.match(sql, /AI_SPEND_038_TABLE_ACL_MISMATCH/);
  assert.doesNotMatch(sql, /owner_ai_spend_month/);
  assert.equal(await attestActivatedCapabilities(mockClient('active'), '038'), 'active');
  await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '038'), /ACTIVATION_PENDING/);
});

it('pins 037 inventory, retains the 034 ledger and rejects pending activation or tampering', async () => {
  const inventory = readFileSync(new URL('./activated-capabilities-037-inventory.sql', import.meta.url));
  assert.equal(createHash('sha256').update(inventory).digest('hex'),
    '0d877e9a0c34c819c9c2d2c053d9ba1da89ddd4b5a027f20381790c2c920a233');
  const sql = loadActivationAttestation('037');
  assert.ok(sql.endsWith(inventory.toString()));
  assert.ok(sql.includes(readFileSync(new URL('./activated-capabilities-034-ledger.sql', import.meta.url), 'utf8')));
  assert.ok(!sql.includes(readFileSync(new URL('./activated-capabilities-036-inventory.sql', import.meta.url), 'utf8')));
  assert.match(sql, /OWNER_HOUSEHOLD_DIRECTORY_037_CONTRACT_MISMATCH/);
  assert.equal(await attestActivatedCapabilities(mockClient('active'), '037'), 'active');
  await assert.rejects(attestActivatedCapabilities(mockClient('pending'), '037'), /ACTIVATION_PENDING/);
  const fs = require('node:fs');
  const original = fs.readFileSync;
  try {
    fs.readFileSync = function (filename, ...args) {
      if (String(filename).endsWith('activated-capabilities-037-inventory.sql')) return Buffer.from('modified');
      return original.call(this, filename, ...args);
    };
    assert.throws(() => loadActivationAttestation('037'), /Untrusted 037 inventory attestation/);
    assert.ok(loadActivationAttestation('034').length > 0);
  } finally {
    fs.readFileSync = original;
  }
});
