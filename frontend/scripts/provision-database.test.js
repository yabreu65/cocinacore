'use strict';

// eslint-disable-next-line @typescript-eslint/no-require-imports -- Keep this test's Node harness in CommonJS.
const assert = require('node:assert/strict');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Keep this test's Node harness in CommonJS.
const test = require('node:test');
// eslint-disable-next-line @typescript-eslint/no-require-imports -- Load the trusted migration fixture.
const migrationManifest = require('../../db/migrations/manifest.json');
const {
  assertPublicSchemaAcl,
  assertReservedRoleOwnership,
  assertRuntimeAclRows,
  assertRuntimeLedgerPolicy,
  attestLedger,
  attestBaselineCatalog,
  backfillTrustedLegacyChecksums,
  expectedCatalog,
  inspectReservedRoles,
  resolveLegacy017OwnerProfile,
  resolveCapabilityAttestationVersion,
  RUNTIME_LEDGER_POLICY,
  RUNTIME_ROLE,
  RUNTIME_TABLE_PRIVILEGES,
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Load the provisioner's CommonJS exports directly.
} = require('./provision-database');
const {
  LEGACY_UNVERIFIABLE,
  MANIFEST_BACKFILL,
  MIGRATION_FILE,
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- Load the migration ledger contract directly.
} = require('./migration-ledger-contract');

const appliedFilename = '014_culinary_profile_field_constraints.sql';
const addition = {
  kind: 'function',
  schema: 'public',
  identity: 'public.is_valid_culinary_profile_text_list',
};
const additionIdentity = 'public.is_valid_culinary_profile_text_list()';
const runtimeAclFixture = () =>
  Object.entries(RUNTIME_TABLE_PRIVILEGES).map(([table_name, privileges]) => ({
    table_name,
    exists: true,
    owner: 'cocinacore_schema_owner',
    direct_privileges: [...privileges],
    effective_privileges: [...privileges],
    grantable_privileges: [],
    public_grants: false,
  }));
const emptyCatalog = () => ({
  schemas: { rows: [] },
  tables: { rows: [] },
  otherRelations: { rows: [] },
  functions: { rows: [] },
  indexes: { rows: [] },
  constraints: { rows: [] },
  types: { rows: [] },
  triggers: { rows: [] },
  extensions: { rows: [] },
});

function fixture({
  schemas = [],
  tables = [],
  functions = [],
  constraints = [],
  migrations = [{ filename: appliedFilename, catalogAdditions: [addition] }],
  transferable = [],
} = {}) {
  const catalog = {
    ...emptyCatalog(),
    schemas: { rows: schemas },
    tables: { rows: tables },
    functions: { rows: functions },
    constraints: { rows: constraints },
  };
  let queryIndex = 0;
  const client = {
    async query() {
      const key = [
        'schemas',
        'tables',
        'otherRelations',
        'functions',
        'indexes',
        'constraints',
        'types',
        'triggers',
        'extensions',
      ][queryIndex++];
      return catalog[key];
    },
  };
  const manifest = {
    migrations,
    baselineObjects: {
      transferable,
      dependent: { indexes: [], constraints: [], types: [] },
    },
    extensions: [],
  };
  return { client, manifest };
}

function historicalFunction(owner = 'cocinacore') {
  return {
    kind: 'function',
    schema: 'public',
    name: 'historical_baseline_function',
    arguments: '',
    expectedLegacyOwner: 'cocinacore',
    targetOwner: 'cocinacore_schema_owner',
    row: {
      identity: 'public.historical_baseline_function()',
      owner,
      security_definer: false,
    },
  };
}

async function attest(
  options = {},
  ownerState = 'legacy',
  applied = [appliedFilename],
  legacyOwnerProfile
) {
  const targetOptions =
    ownerState === 'target' && options.constraints === undefined
      ? {
          ...options,
          constraints: [
            { identity: 'public.schema_migrations.schema_migrations_checksum_source_check' },
          ],
        }
      : options;
  const { client, manifest } = fixture(targetOptions);
  return attestBaselineCatalog(
    client,
    manifest,
    ownerState,
    new Set(applied),
    legacyOwnerProfile,
    ownerState === 'target' ? 'provenance' : undefined
  );
}

function isControlledBaselineMismatch(error) {
  return (
    error instanceof Error &&
    !(error instanceof TypeError) &&
    /BASELINE_MISMATCH/.test(error.message)
  );
}

function ledgerClient(columns, invariants, rows) {
  const results = [{ rows: columns }, { rows: [invariants] }, { rows }];
  return {
    query: async () => results.shift(),
  };
}

function checksummedLedgerRows(count) {
  return migrationManifest.migrations.slice(0, count).map((migration, index) => ({
    filename: migration.filename,
    applied_at: new Date(Date.UTC(2026, 0, index + 1)),
    checksum: migration.sha256,
  }));
}

test('catalog inventory includes only declared prepared capabilities after 020', () => {
  const migration020 = migrationManifest.migrations.find((entry) => entry.filename.startsWith('020_'));
  assert.ok(migration020);
  const prepared = migrationManifest.preparedCapabilities.objects;
  const preparedFunctions = prepared.filter((object) => object.kind === 'function').map((object) => object.identity);
  const preparedViews = prepared.filter((object) => object.kind === 'view').map((object) => object.identity);
  const catalogFunctions = preparedFunctions.map((identity) =>
    identity.startsWith('public.signup_new_account(')
      ? 'public.signup_new_account(p_email text, p_password_hash text, p_full_name text, p_terms_accepted_at timestamp with time zone, p_terms_version text)'
      : identity,
  );

  const before020 = expectedCatalog(migrationManifest, new Set(), catalogFunctions);
  const after020 = expectedCatalog(migrationManifest, new Set([migration020.filename]), catalogFunctions);

  assert.deepEqual(before020.otherRelations, []);
  assert.deepEqual(after020.otherRelations, preparedViews);
  for (const view of preparedViews) {
    const [, name] = view.split('.');
    assert.equal(before020.types.includes(`public.${name}`), false);
    assert.equal(before020.types.includes(`public._${name}`), false);
    assert.equal(after020.types.includes(`public.${name}`), true);
    assert.equal(after020.types.includes(`public._${name}`), true);
  }
  for (const identity of catalogFunctions) {
    assert.equal(before020.functions.includes(identity), false);
    assert.equal(after020.functions.includes(identity), true);
  }
});

test('reserved-role inspection admits only the exact first-admin function-owner membership', async () => {
  const roles = [
    ['migration_admin', true, null, null],
    ['cocinacore_schema_owner', false, null, null],
    ['cocinacore_first_admin_function_owner', false, null, 'CocinaCore first platform-admin function owner v1'],
    ['cocinacore_first_admin_provisioner', true, ['search_path=pg_catalog, public', 'row_security=on'], 'CocinaCore first platform-admin provisioner v1'],
  ].map(([rolname, rolcanlogin, rolconfig, role_comment]) => ({
    rolname,
    rolcanlogin,
    rolinherit: false,
    rolsuper: false,
    rolcreatedb: false,
    rolcreaterole: false,
    rolreplication: false,
    rolbypassrls: false,
    rolconnlimit: -1,
    rolvaliduntil: null,
    rolconfig,
    role_comment,
  }));
  const membership = (granted_role, member_role) => ({
    granted_role,
    member_role,
    admin_option: false,
    inherit_option: false,
    set_option: true,
  });
  const baseMembership = membership('cocinacore_schema_owner', 'migration_admin');
  const firstAdminMembership = membership('cocinacore_first_admin_function_owner', 'cocinacore_schema_owner');
  const inspect = (memberships) => inspectReservedRoles({
    query: async (sql, [names]) => {
      if (sql.includes('from pg_catalog.pg_roles')) {
        const rows = roles.filter((role) => names.includes(role.rolname));
        return { rows, rowCount: rows.length };
      }
      if (sql.includes('from pg_catalog.pg_auth_members')) {
        const rows = memberships
          .filter((row) => names.includes(row.granted_role) || names.includes(row.member_role))
          .sort((left, right) => left.granted_role.localeCompare(right.granted_role) || left.member_role.localeCompare(right.member_role));
        return { rows, rowCount: rows.length };
      }
      throw new Error('unexpected query');
    },
  });

  assert.equal(await inspect([baseMembership, firstAdminMembership]), 'established');
  await assert.rejects(
    inspect([baseMembership, firstAdminMembership, membership('cocinacore_first_admin_provisioner', 'cocinacore_schema_owner')]),
    /reserved database roles have unexpected memberships/,
  );
});

test('runtime ACL contract grants only the operations required by production SQL paths', () => {
  assert.equal(RUNTIME_ROLE, 'cocinacore_user');
  assert.equal(Object.keys(RUNTIME_TABLE_PRIVILEGES).length, 31);
  assert.deepEqual(RUNTIME_TABLE_PRIVILEGES.schema_migrations, ['SELECT']);
  assert.deepEqual(RUNTIME_TABLE_PRIVILEGES.users, ['SELECT', 'INSERT', 'UPDATE']);
  assert.deepEqual(RUNTIME_TABLE_PRIVILEGES.sessions, ['SELECT', 'INSERT', 'UPDATE', 'DELETE']);
  for (const deliberatelyUnprivileged of [
    'premium_recipes',
    'premium_recipe_reviews',
    'recipe_ai_ratings',
    'saved_premium_recipes',
    'user_meal_plan_inventory_suggestions',
    'user_meal_plan_optimization_snapshots',
  ]) {
    assert.deepEqual(RUNTIME_TABLE_PRIVILEGES[deliberatelyUnprivileged], []);
  }
});

test('runtime ACL attestation accepts the fixed contract and controlled incomplete subset', () => {
  assert.doesNotThrow(() => assertRuntimeAclRows(runtimeAclFixture()));
  const incomplete = runtimeAclFixture();
  incomplete.find((row) => row.table_name === 'sessions').direct_privileges = ['SELECT'];
  incomplete.find((row) => row.table_name === 'sessions').effective_privileges = ['SELECT'];
  assert.throws(() => assertRuntimeAclRows(incomplete), /RUNTIME_ACL_MISMATCH/);
  assert.doesNotThrow(() => assertRuntimeAclRows(incomplete, { allowMissing: true }));
});

test('runtime ACL attestation rejects excess, PUBLIC, and grant-option privileges', () => {
  const excess = runtimeAclFixture();
  excess.find((row) => row.table_name === 'users').direct_privileges.push('DELETE');
  assert.throws(() => assertRuntimeAclRows(excess, { allowMissing: true }), /RUNTIME_ACL_MISMATCH/);

  const publicGrant = runtimeAclFixture();
  publicGrant.find((row) => row.table_name === 'tenants').public_grants = true;
  assert.throws(() => assertRuntimeAclRows(publicGrant), /RUNTIME_ACL_MISMATCH/);

  const grantOption = runtimeAclFixture();
  grantOption.find((row) => row.table_name === 'book_chunks').grantable_privileges = ['INSERT'];
  assert.throws(() => assertRuntimeAclRows(grantOption), /RUNTIME_ACL_MISMATCH/);
});

test('ledger runtime policy is SELECT-only, single-role, and fail-closed on drift', () => {
  assert.doesNotThrow(() => assertRuntimeLedgerPolicy([], { allowAbsent: true }));
  assert.throws(() => assertRuntimeLedgerPolicy([]), /RUNTIME_LEDGER_MISMATCH/);
  assert.doesNotThrow(() =>
    assertRuntimeLedgerPolicy([
      {
        polname: RUNTIME_LEDGER_POLICY.name,
        polcmd: 'r',
        polpermissive: true,
        runtime_only: true,
        using_expression: 'true',
        check_expression: null,
      },
    ])
  );
  assert.throws(
    () =>
      assertRuntimeLedgerPolicy([
        {
          polname: RUNTIME_LEDGER_POLICY.name,
          polcmd: '*',
          polpermissive: true,
          runtime_only: true,
          using_expression: 'true',
          check_expression: null,
        },
      ]),
    /RUNTIME_LEDGER_MISMATCH/
  );
});

test('admits an applied 014-declared function for both legacy and target ownership', async () => {
  for (const ownerState of ['legacy', 'target']) {
    const owner = ownerState === 'legacy' ? 'cocinacore' : 'cocinacore_schema_owner';
    await assert.doesNotReject(
      attest(
        { functions: [{ identity: additionIdentity, owner, security_definer: false }] },
        ownerState
      )
    );
  }
});

test('admits only the exact 024 function as a dedicated SECURITY DEFINER owner addition', async () => {
  const migration = {
    filename: '024_first_platform_admin_bootstrap.sql',
    catalogAdditions: [
      {
        kind: 'function',
        schema: 'public',
        identity: 'public.provision_first_platform_administrator',
      },
    ],
  };
  const { client, manifest } = fixture({
    schemas: [{ identity: 'public', owner: 'cocinacore_schema_owner' }],
    functions: [
      {
        identity: 'public.provision_first_platform_administrator(text,text,text,text)',
        owner: 'cocinacore_first_admin_function_owner',
        security_definer: true,
      },
    ],
    migrations: [migration],
    transferable: [
      {
        kind: 'schema',
        schema: 'public',
        expectedLegacyOwner: 'cocinacore',
        targetOwner: 'cocinacore_schema_owner',
      },
    ],
  });

  await assert.doesNotReject(
    attestBaselineCatalog(
      client,
      manifest,
      'target',
      new Set([migration.filename]),
      undefined,
      'checksummed'
    )
  );
});

test('rejects a wrong 024 function owner and keeps SECURITY DEFINER disallowed elsewhere', async () => {
  const migration = {
    filename: '024_first_platform_admin_bootstrap.sql',
    catalogAdditions: [
      {
        kind: 'function',
        schema: 'public',
        identity: 'public.provision_first_platform_administrator',
      },
    ],
  };
  const { client, manifest } = fixture({
    schemas: [{ identity: 'public', owner: 'cocinacore_schema_owner' }],
    functions: [
      {
        identity: 'public.provision_first_platform_administrator(text,text,text,text)',
        owner: 'cocinacore_schema_owner',
        security_definer: false,
      },
    ],
    migrations: [migration],
    transferable: [
      {
        kind: 'schema',
        schema: 'public',
        expectedLegacyOwner: 'cocinacore',
        targetOwner: 'cocinacore_schema_owner',
      },
    ],
  });
  await assert.rejects(
    attestBaselineCatalog(
      client,
      manifest,
      'target',
      new Set([migration.filename]),
      undefined,
      'checksummed'
    ),
    /BASELINE_MISMATCH: applied function owner differs/
  );
  await assert.rejects(
    attest(
      {
        functions: [{ identity: additionIdentity, owner: 'cocinacore_schema_owner', security_definer: true }],
      },
      'target'
    ),
    /Managed function security mode differs from the trusted baseline/
  );
});

test('admits the fixed production-017 owner profile only when explicitly selected', async () => {
  const productionProfile = {
    objectOwner: 'cocinacore_user',
    publicSchemaOwner: 'cocinacore_user',
  };
  await assert.doesNotReject(
    attest(
      {
        schemas: [{ identity: 'public', owner: 'cocinacore_user' }],
        tables: [{ identity: 'public.historical_table', owner: 'cocinacore_user' }],
        transferable: [
          {
            kind: 'schema',
            schema: 'public',
            expectedLegacyOwner: 'pg_database_owner',
            targetOwner: 'cocinacore_schema_owner',
          },
          {
            kind: 'table',
            schema: 'public',
            name: 'historical_table',
            expectedLegacyOwner: 'cocinacore',
            targetOwner: 'cocinacore_schema_owner',
          },
        ],
        functions: [
          { identity: additionIdentity, owner: 'cocinacore_user', security_definer: false },
        ],
      },
      'legacy',
      [appliedFilename],
      productionProfile
    )
  );
  await assert.rejects(
    attest({
      functions: [
        { identity: additionIdentity, owner: 'cocinacore_user', security_definer: false },
      ],
    }),
    /BASELINE_MISMATCH: applied function owner differs/
  );
});

test('selects only fixed legacy-017 owner profiles from the sentinel function', async () => {
  const client = (functionOwner) => ({
    query: async () => ({ rows: [{ function_owner: functionOwner }] }),
  });

  assert.deepEqual(await resolveLegacy017OwnerProfile(client('cocinacore_user')), {
    objectOwner: 'cocinacore_user',
    publicSchemaOwner: 'cocinacore_user',
  });
  assert.equal(await resolveLegacy017OwnerProfile(client('cocinacore')), undefined);
  await assert.rejects(() => resolveLegacy017OwnerProfile(client('unexpected_owner')));
  await assert.rejects(() => resolveLegacy017OwnerProfile({ query: async () => ({ rows: [] }) }));
});

test('classifies the exact ordered 001-017 ledger before any provisioner DDL', async () => {
  const statements = [];
  const columns = [
    { attname: 'filename', data_type: 'text', attnotnull: true },
    {
      attname: 'applied_at',
      data_type: 'timestamp with time zone',
      attnotnull: true,
      default_expression: 'now()',
    },
  ];
  const client = {
    async query(statement) {
      statements.push(statement);
      if (statements.length === 1) return { rows: columns };
      if (statements.length === 2) {
        return { rows: [{ relrowsecurity: true, primary_keys: 1, public_grants: 0 }] };
      }
      return {
        rows: migrationManifest.migrations.slice(0, 17).map((entry, index) => ({
          filename: entry.filename,
          applied_at: new Date(Date.UTC(2026, 0, index + 1)),
        })),
      };
    },
  };

  const result = await attestLedger(client, migrationManifest, false);
  assert.equal(result.legacyState, 'production-017-unverifiable');
  assert.equal(result.appliedMigrations.size, 17);
  assert.match(statements[2], /order by applied_at, filename/);
  assert.ok(
    statements.every(
      (statement) => !/^\s*(alter|update|insert|delete|create|drop)\b/i.test(statement)
    )
  );
});

test('preserves unknown historical checksums as NULL with explicit legacy provenance', async () => {
  const statements = [];
  const client = {
    async query(statement, values = []) {
      statements.push({ statement, values });
      return { rowCount: 1 };
    },
  };

  await backfillTrustedLegacyChecksums(client, migrationManifest, 'production-017-unverifiable');

  const updates = statements.filter(({ statement }) => /^update /i.test(statement));
  assert.equal(updates.length, 17);
  assert.equal(updates.filter(({ values }) => values[1] === 'manifest_backfill').length, 10);
  const unverifiable = updates.filter(({ values }) => values[0] === 'legacy_unverifiable');
  assert.equal(unverifiable.length, 7);
  assert.ok(unverifiable.every(({ statement }) => /set checksum_source=\$1/.test(statement)));
  assert.ok(unverifiable.every(({ statement }) => !/set checksum=/.test(statement)));
  assert.ok(
    statements.some(({ statement }) => /alter column checksum_source set not null/.test(statement))
  );
  assert.ok(
    statements.some(({ statement }) =>
      /add constraint schema_migrations_checksum_source_check/.test(statement)
    )
  );
});

test('attests established checksummed and provenance ledger modes without conflating them', async () => {
  const sharedColumns = [
    { attname: 'filename', data_type: 'text', attnotnull: true },
    {
      attname: 'applied_at',
      data_type: 'timestamp with time zone',
      attnotnull: true,
      default_expression: 'now()',
    },
  ];
  const commonInvariants = {
    relrowsecurity: true,
    primary_keys: 1,
    public_grants: 0,
    checksum_source_constraints: 0,
    checksum_source_definition: null,
  };
  const checksummed = await attestLedger(
    ledgerClient(
      [...sharedColumns, { attname: 'checksum', data_type: 'text', attnotnull: true }],
      commonInvariants,
      checksummedLedgerRows(19)
    ),
    migrationManifest,
    true
  );
  assert.equal(checksummed.ledgerMode, 'checksummed');
  assert.equal(checksummed.appliedMigrations.size, 19);

  const provenanceColumns = [
    ...sharedColumns,
    { attname: 'checksum', data_type: 'text', attnotnull: false },
    { attname: 'checksum_source', data_type: 'text', attnotnull: true },
  ];
  const provenanceRows = migrationManifest.migrations.slice(0, 19).map((migration, index) => {
    const isUnverifiable = index >= 10 && index < 17;
    return {
      filename: migration.filename,
      applied_at: new Date(Date.UTC(2026, 0, index + 1)),
      checksum: isUnverifiable ? null : migration.sha256,
      checksum_source: isUnverifiable
        ? LEGACY_UNVERIFIABLE
        : index < 10
          ? MANIFEST_BACKFILL
          : MIGRATION_FILE,
    };
  });
  const provenance = await attestLedger(
    ledgerClient(
      provenanceColumns,
      {
        ...commonInvariants,
        checksum_source_constraints: 1,
        checksum_source_definition:
          "CHECK ((((checksum_source = 'legacy_unverifiable'::text) AND (checksum IS NULL)) OR ((checksum_source = ANY (ARRAY['manifest_backfill'::text, 'migration_file'::text])) AND (checksum IS NOT NULL))))",
      },
      provenanceRows
    ),
    migrationManifest,
    true
  );
  assert.equal(provenance.ledgerMode, 'provenance');
  assert.equal(provenance.appliedMigrations.size, 19);
});

test('rejects an altered provenance constraint and refuses legacy shape as established', async () => {
  const columns = [
    { attname: 'filename', data_type: 'text', attnotnull: true },
    {
      attname: 'applied_at',
      data_type: 'timestamp with time zone',
      attnotnull: true,
      default_expression: 'now()',
    },
    { attname: 'checksum', data_type: 'text', attnotnull: false },
    { attname: 'checksum_source', data_type: 'text', attnotnull: true },
  ];
  const invariants = {
    relrowsecurity: true,
    primary_keys: 1,
    public_grants: 0,
    checksum_source_constraints: 1,
    checksum_source_definition: 'CHECK (true)',
  };
  await assert.rejects(
    attestLedger(ledgerClient(columns, invariants, []), migrationManifest, true),
    /BASELINE_MISMATCH: migration ledger security\/primary-key contract is invalid/
  );
  await assert.rejects(
    attestLedger(
      ledgerClient(columns.slice(0, 2), { ...invariants, checksum_source_constraints: 0 }, []),
      migrationManifest,
      true
    ),
    /Legacy ledger columns mismatch/
  );
});

test('rejects an applied declared function with the wrong owner', async () => {
  await assert.rejects(
    attest({
      functions: [
        { identity: additionIdentity, owner: 'unexpected_owner', security_definer: false },
      ],
    }),
    /BASELINE_MISMATCH: applied function owner differs/
  );
});

test('rejects same-name overloads as ambiguous applied-function identity', async () => {
  await assert.rejects(
    attest({
      functions: [
        { identity: additionIdentity, owner: 'cocinacore', security_definer: false },
        {
          identity: 'public.is_valid_culinary_profile_text_list(integer)',
          owner: 'cocinacore',
          security_definer: false,
        },
      ],
    }),
    /BASELINE_MISMATCH/
  );
});

test('rejects a changed owner on a historical baseline function', async () => {
  const baseline = historicalFunction('unexpected_owner');
  const { row, ...declaration } = baseline;
  const options = { transferable: [declaration], functions: [row] };
  await assert.rejects(
    attest(options, 'legacy', []),
    /BASELINE_MISMATCH: unexpected owner for function/
  );
});

test('rejects a physical function from an unapplied migration as unexpected catalog state', async () => {
  await assert.rejects(
    attest(
      {
        migrations: [{ filename: appliedFilename, catalogAdditions: [addition] }],
        functions: [{ identity: additionIdentity, owner: 'cocinacore', security_definer: false }],
      },
      'legacy',
      []
    ),
    isControlledBaselineMismatch
  );
});

test('does not admit an undeclared function', async () => {
  await assert.rejects(
    attest({
      functions: [
        { identity: 'public.untrusted_function()', owner: 'cocinacore', security_definer: false },
      ],
    }),
    isControlledBaselineMismatch
  );
});

test('rejects unknown catalog objects with a controlled contract error', async () => {
  await assert.rejects(
    attest({
      functions: [
        { identity: additionIdentity, owner: 'cocinacore', security_definer: false },
        { identity: 'public.unexpected_function()', owner: 'cocinacore', security_definer: false },
      ],
    }),
    isControlledBaselineMismatch
  );
});

test('checks PUBLIC schema ACL through the pseudo-role ACL entry', async () => {
  let statement;
  await assertPublicSchemaAcl({
    async query(text) {
      statement = text;
      return { rows: [{ public_usage: true, public_create: false }] };
    },
  });
  assert.match(statement, /a\.grantee\s*=\s*0/);
  assert.match(statement, /pg_catalog\.aclexplode/);
  assert.doesNotMatch(statement, /has_schema_privilege/);

  await assert.rejects(
    assertPublicSchemaAcl({
      async query() {
        return { rows: [{ public_usage: true, public_create: true }] };
      },
    }),
    /public schema ACL does not match/
  );
});

test('preserves custom pg-prefixed schemas in the role ownership and ACL audits', async () => {
  const statements = [];
  const client = {
    async query(text) {
      statements.push(text);
      if (statements.length === 2) return { rows: [{ count: 0 }] };
      return { rows: [], rowCount: 0 };
    },
  };

  await assertReservedRoleOwnership(
    client,
    { baselineObjects: { transferable: [] }, migrations: [] },
    new Set()
  );

  assert.equal(statements.length, 3);
  for (const statement of statements.slice(0, 2)) {
    assert.ok(statement.includes("n.nspname not like 'pg!_%' escape '!'"));
  }
});

test('qualifies relation-bound migration additions exactly once', () => {
  const migration = {
    filename: '018_test.sql',
    catalogAdditions: [
      { kind: 'index', schema: 'public', identity: 'cooking_sessions.idx_sessions' },
      { kind: 'constraint', schema: 'public', identity: 'cooking_sessions.sessions_owner' },
      { kind: 'trigger', schema: 'public', identity: 'cooking_sessions.sessions_guard' },
    ],
  };
  const actual = expectedCatalog(
    {
      baselineObjects: {
        transferable: [],
        dependent: { indexes: [], constraints: [], types: [] },
      },
      extensions: [],
      migrations: [migration],
    },
    new Set([migration.filename]),
    []
  );

  assert.deepEqual(actual.indexes, ['public.cooking_sessions.idx_sessions']);
  assert.deepEqual(actual.constraints, ['public.cooking_sessions.sessions_owner']);
  assert.deepEqual(actual.triggers, ['public.cooking_sessions.sessions_guard']);
  assert.throws(
    () =>
      expectedCatalog(
        {
          baselineObjects: {
            transferable: [],
            dependent: { indexes: [], constraints: [], types: [] },
          },
          extensions: [],
          migrations: [
            {
              ...migration,
              catalogAdditions: [
                {
                  kind: 'index',
                  schema: 'public',
                  identity: 'public.cooking_sessions.idx_sessions',
                },
              ],
            },
          ],
        },
        new Set([migration.filename]),
        []
      ),
    /BASELINE_MISMATCH: invalid index identity/
  );
});

test('provisioner resuelve el contrato de capacidades 034 cuando 034 ya está aplicada', () => {
  assert.equal(
    resolveCapabilityAttestationVersion(
      new Set(['033_household_market.sql', '034_openai_usage_ledger.sql'])
    ),
    '034'
  );
});

test('provisioner resuelve el contrato de capacidades 033 cuando solo 033 está aplicada', () => {
  assert.equal(
    resolveCapabilityAttestationVersion(new Set(['033_household_market.sql'])),
    '033'
  );
});

test('provisioner resuelve null cuando ninguna migración de capacidades está aplicada', () => {
  assert.equal(resolveCapabilityAttestationVersion(new Set(['001_bootstrap.sql'])), null);
});

test('provisioner resolves 035 after the owner customer metrics migration', () => {
  assert.equal(resolveCapabilityAttestationVersion(new Set(['034_openai_usage_ledger.sql', '035_owner_customer_metrics.bootstrap.sql'])), '035');
});

test('provisioner resolves 036 after editorial classification', () => {
  assert.equal(resolveCapabilityAttestationVersion(new Set(['035_owner_customer_metrics.bootstrap.sql', '036_global_book_editorial_classifications.sql'])), '036');
});

test('provisioner resolves 037 after the household directory bootstrap', () => {
  assert.equal(resolveCapabilityAttestationVersion(new Set(['036_global_book_editorial_classifications.sql', '037_owner_household_directory.bootstrap.sql'])), '037');
});

test('provisioner resolves 038 after the AI spend control migration', () => {
  assert.equal(resolveCapabilityAttestationVersion(new Set(['037_owner_household_directory.bootstrap.sql', '038_ai_spend_control.sql'])), '038');
});

test('selects the billing capability attestation when migration 039 is applied', () => {
  assert.equal(
    resolveCapabilityAttestationVersion(new Set(['038_ai_spend_control.sql', '039_manual_billing.sql'])),
    '039',
  );
});

test('admits only the exact 038 spend gate function as SECURITY DEFINER under the schema owner', async () => {
  const migration = {
    filename: '038_ai_spend_control.sql',
    catalogAdditions: [
      {
        kind: 'function',
        schema: 'public',
        identity: 'public.request_ai_spend_reservation',
      },
    ],
  };
  const build = (owner, securityDefiner = true) =>
    fixture({
      schemas: [{ identity: 'public', owner: 'cocinacore_schema_owner' }],
      functions: [
        {
          identity: 'public.request_ai_spend_reservation(date,uuid,uuid,text,text,bigint)',
          owner,
          security_definer: securityDefiner,
        },
      ],
      migrations: [migration],
      transferable: [
        {
          kind: 'schema',
          schema: 'public',
          expectedLegacyOwner: 'cocinacore',
          targetOwner: 'cocinacore_schema_owner',
        },
      ],
    });

  const admitted = build('cocinacore_schema_owner');
  await assert.doesNotReject(
    attestBaselineCatalog(
      admitted.client,
      admitted.manifest,
      'target',
      new Set([migration.filename]),
      undefined,
      'checksummed'
    )
  );

  const wrongOwner = build('cocinacore_first_admin_function_owner');
  await assert.rejects(
    attestBaselineCatalog(
      wrongOwner.client,
      wrongOwner.manifest,
      'target',
      new Set([migration.filename]),
      undefined,
      'checksummed'
    ),
    /Managed function security mode differs from the trusted baseline/
  );
});
