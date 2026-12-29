/* eslint-disable @typescript-eslint/no-require-imports */
// Read-only PG16 contracts for the exact 020 and 021 capability states.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const ACTIVATION_ATTESTATION_SHA256 =
  '62e96281227b57c71e00879a2b019cf57beaa3e376e775c0a4d574dde38ab841';

const INVENTORY_021_ATTESTATION_SHA256 =
  '637be0a5b5c875f1f74d9088843fe2442024984e8f8d24365997301575072631';

const OCCURRENCE_022_ATTESTATION_SHA256 = '1e21e5bc69286f9b5230f0c323ad89dbbbf35c3c0bcac1d0f519f5776d34391f';

const RETENTION_023_ATTESTATION_SHA256 = '6ce4c11587c78500e8e2b8ba5ecb51bf0151625165c4b7badc606925f0946ddf';
const FIRST_ADMIN_024_ATTESTATION_SHA256 = '096240c8246b34f33599dfcdaaa8ee919b2b225968b6114d1f9e0f08bcfef87f';
const FIRST_ADMIN_024_INVENTORY_ATTESTATION_SHA256 = 'a4de388c8f60fd4bc735bf75ed6f70ff249bb8aa2a246615114aaceab4623771';

const PRIVATE_PDF_025_INVENTORY_ATTESTATION_SHA256 = '71793cce59481043e7fe53a067b9c59768e8d0dd3b988d588cde12fd778fe455';

const KITCHEN_EQUIPMENT_026_INVENTORY_ATTESTATION_SHA256 = '6f083f68e04a5e86fb4505c490686e208e86ae77a3f7ce3ce061b6246db46117';

const MOBILE_PROFILE_027_INVENTORY_ATTESTATION_SHA256 = '39800c5449dfc74a0dd85cb1525f4420024a3e1da12c1aadbaba83f128ae7b2c';

const INVENTORY_ARCHIVE_028_ATTESTATION_SHA256 = '13bc0f10235bd4b1475da9b8d9a5e0bad3f7a12f8843b3cb8d3da34ff3ec5202';

const METRICS_GUARD_029_ATTESTATION_SHA256 = 'b4ded04cde9ce78c10f346e738b2aa9081c55599ac0c3875c0b86abcd120e0f1';

const HOUSEHOLD_BUDGET_030_ATTESTATION_SHA256 = 'a7a4a09e0e2b9c7402f85b36863a36450b95ab97710934c5db9b44c01511c628';

const LEFTOVERS_031_ATTESTATION_SHA256 = 'b2180c57a1aebb9e333c869738da5a0ac56080e223e3675a08202236ed91bf92';

const FORTNIGHT_032_ATTESTATION_SHA256 = '5df304704ecb5575dea4b4b8031ed71a85a332e0820deed0e6d77139ee0b1269';

const HOUSEHOLD_MARKET_033_ATTESTATION_SHA256 = 'f92af099390b4f6366b8950585d92d30c63a0394fb877ec3218ee8074f40d0c7';

function loadActivationAttestation(version = '020') {
  if (version === '039') {
    const inventory = fs.readFileSync(path.join(__dirname, 'activated-capabilities-039-inventory.sql'));
    if (crypto.createHash('sha256').update(inventory).digest('hex') !== '22cb632e08cd368a8618f43aa59db81feffb70af58a8f406c3e67c68b2712279') throw new Error('Untrusted 039 inventory attestation');
    const prior = loadActivationAttestation('038');
    const baseline = fs.readFileSync(path.join(__dirname, 'activated-capabilities-038-inventory.sql'),'utf8');
    if (!prior.endsWith(baseline)) throw new Error('Unexpected 038 contract');
    return prior.slice(0,-baseline.length) + inventory.toString('utf8');
  }
  if (version === '038') {
    const inventory = fs.readFileSync(path.join(__dirname, 'activated-capabilities-038-inventory.sql'));
    if (crypto.createHash('sha256').update(inventory).digest('hex') !== 'b0a428e77c2e6278775916c639cfc0ce8755b581658cbb8bc5cd9e84d2211655') throw new Error('Untrusted 038 inventory attestation');
    const prior = loadActivationAttestation('037');
    const baseline = fs.readFileSync(path.join(__dirname, 'activated-capabilities-037-inventory.sql'),'utf8');
    if (!prior.endsWith(baseline)) throw new Error('Unexpected 037 contract');
    return prior.slice(0,-baseline.length) + inventory.toString('utf8');
  }
  if (version === '037') {
    const inventory = fs.readFileSync(path.join(__dirname, 'activated-capabilities-037-inventory.sql'));
    if (crypto.createHash('sha256').update(inventory).digest('hex') !== '0d877e9a0c34c819c9c2d2c053d9ba1da89ddd4b5a027f20381790c2c920a233') throw new Error('Untrusted 037 inventory attestation');
    const prior = loadActivationAttestation('036');
    const baseline = fs.readFileSync(path.join(__dirname, 'activated-capabilities-036-inventory.sql'),'utf8');
    if (!prior.endsWith(baseline)) throw new Error('Unexpected 036 contract');
    return prior.slice(0,-baseline.length) + inventory.toString('utf8');
  }
  if (version === '036') {
    const inventory = fs.readFileSync(path.join(__dirname, 'activated-capabilities-036-inventory.sql'));
    if (crypto.createHash('sha256').update(inventory).digest('hex') !== '1318b5c4fd4ad91d86acccf6f8bb1af02ba348746699440b51e3638fa2c5ef2e') throw new Error('Untrusted 036 inventory attestation');
    const prior = loadActivationAttestation('035');
    const baseline = fs.readFileSync(path.join(__dirname, 'activated-capabilities-035-inventory.sql'),'utf8');
    if (!prior.endsWith(baseline)) throw new Error('Unexpected 035 contract');
    return prior.slice(0,-baseline.length) + inventory.toString('utf8');
  }
  if (version === '035') {
    const inventory = fs.readFileSync(path.join(__dirname, 'activated-capabilities-035-inventory.sql'));
    if (crypto.createHash('sha256').update(inventory).digest('hex') !== '0da6aef472a910460db8dae7558d9e6bed88214a1ad932d8f2f4ffd388dcb5e1') throw new Error('Untrusted 035 inventory attestation');
    const prior = loadActivationAttestation('034');
    const baseline = fs.readFileSync(path.join(__dirname, 'activated-capabilities-034-inventory.sql'),'utf8');
    if (!prior.endsWith(baseline)) throw new Error('Unexpected 034 contract');
    return prior.slice(0,-baseline.length) + inventory.toString('utf8');
  }
  if (version === '034') {
    const extra = fs.readFileSync(path.join(__dirname, 'activated-capabilities-034-ledger.sql'));
    if (crypto.createHash('sha256').update(extra).digest('hex') !== '6cb2a378a18b2309b8c00915459b3db938d022f99db7ea4caac065189774aeb0') throw new Error('Untrusted 034 attestation SQL');
    const inventory = fs.readFileSync(path.join(__dirname, 'activated-capabilities-034-inventory.sql'));
    if (crypto.createHash('sha256').update(inventory).digest('hex') !== 'f3567035af0c4d6ebbf36271dd9b696f98e84e485abf5fb69e8bebd66959a9f0') throw new Error('Untrusted 034 inventory attestation');
    const prior = loadActivationAttestation('033');
    const baseline = fs.readFileSync(path.join(__dirname, 'activated-capabilities-033-inventory.sql'),'utf8');
    if (!prior.endsWith(baseline)) throw new Error('Unexpected 033 contract');
    return extra.toString('utf8') + '\n' + prior.slice(0,-baseline.length) + inventory.toString('utf8');
  }
  if (!['020','021','022','023','024','025','026','027','028','029','030','031','032','033'].includes(version)) {
    throw new Error('ACTIVATED_CAPABILITIES_ATTESTATION_MISMATCH: unsupported catalog version.');
  }
  const filename = version !== '020'
    ? 'activated-capabilities-021-attestation.sql'
    : 'activated-capabilities-attestation.sql';
  const expectedHash = version !== '020' ? INVENTORY_021_ATTESTATION_SHA256 : ACTIVATION_ATTESTATION_SHA256;
  const sql = fs.readFileSync(path.join(__dirname, filename));
  if (crypto.createHash('sha256').update(sql).digest('hex') !== expectedHash) {
    throw new Error('ACTIVATED_CAPABILITIES_ATTESTATION_MISMATCH: untrusted attestation SQL.');
  }
  if (version === '023') {
    const extra = fs.readFileSync(path.join(__dirname, 'activated-capabilities-023-retention.sql'));
    if (crypto.createHash('sha256').update(extra).digest('hex') !== RETENTION_023_ATTESTATION_SHA256) throw new Error('ACTIVATED_CAPABILITIES_ATTESTATION_MISMATCH: untrusted 023 attestation SQL.');
    return extra.toString('utf8') + '\n' + loadActivationAttestation('022');
  }
  if (version === '024' || version === '025' || version === '026' || version === '027' || version === '028' || version === '029' || version === '030' || version === '031' || version === '032' || version === '033') {
    const extra = fs.readFileSync(path.join(__dirname, 'activated-capabilities-024-first-admin.sql'));
    if (crypto.createHash('sha256').update(extra).digest('hex') !== FIRST_ADMIN_024_ATTESTATION_SHA256) throw new Error('ACTIVATED_CAPABILITIES_ATTESTATION_MISMATCH: untrusted 024 attestation SQL.');
    const files = [
      ['activated-capabilities-023-retention.sql', RETENTION_023_ATTESTATION_SHA256],
      ['activated-capabilities-022-occurrences.sql', OCCURRENCE_022_ATTESTATION_SHA256],
      version === '033'
        ? ['activated-capabilities-033-inventory.sql', HOUSEHOLD_MARKET_033_ATTESTATION_SHA256]
        : version === '032'
        ? ['activated-capabilities-032-inventory.sql', FORTNIGHT_032_ATTESTATION_SHA256]
        : version === '031'
        ? ['activated-capabilities-031-inventory.sql', LEFTOVERS_031_ATTESTATION_SHA256]
        : version === '030'
        ? ['activated-capabilities-030-inventory.sql', HOUSEHOLD_BUDGET_030_ATTESTATION_SHA256]
        : version === '029'
        ? ['activated-capabilities-029-inventory.sql', METRICS_GUARD_029_ATTESTATION_SHA256]
        : version === '028'
        ? ['activated-capabilities-028-inventory.sql', INVENTORY_ARCHIVE_028_ATTESTATION_SHA256]
        : version === '027'
        ? ['activated-capabilities-027-inventory.sql', MOBILE_PROFILE_027_INVENTORY_ATTESTATION_SHA256]
        : version === '026'
        ? ['activated-capabilities-026-inventory.sql', KITCHEN_EQUIPMENT_026_INVENTORY_ATTESTATION_SHA256]
        : version === '025'
        ? ['activated-capabilities-025-inventory.sql', PRIVATE_PDF_025_INVENTORY_ATTESTATION_SHA256]
        : ['activated-capabilities-024-inventory.sql', FIRST_ADMIN_024_INVENTORY_ATTESTATION_SHA256],
    ];
    const trustedSql = files.map(([filename, expected]) => {
      const sql = fs.readFileSync(path.join(__dirname, filename));
      if (crypto.createHash('sha256').update(sql).digest('hex') !== expected) {
        throw new Error(`ACTIVATED_CAPABILITIES_ATTESTATION_MISMATCH: untrusted ${filename}.`);
      }
      return sql.toString('utf8');
    });
    return [extra.toString('utf8'), ...trustedSql].join('\n');
  }
  if (version === '022') {
    const extra = fs.readFileSync(path.join(__dirname, 'activated-capabilities-022-occurrences.sql'));
    if (crypto.createHash('sha256').update(extra).digest('hex') !== OCCURRENCE_022_ATTESTATION_SHA256) throw new Error('ACTIVATED_CAPABILITIES_ATTESTATION_MISMATCH: untrusted 022 attestation SQL.');
    return extra.toString('utf8') + '\n' + sql.toString('utf8');
  }
  return sql.toString('utf8');
}

async function attestActivatedCapabilities(client, version = '020') {
  let result;
  try {
    result = await client.query(loadActivationAttestation(version));
  } catch (error) {
    const message = String(error && error.message ? error.message : error).slice(0, 400);
    const position = error && error.position ? ` at SQL position ${error.position}` : '';
    throw new Error(`ACTIVATED_CAPABILITIES_MISMATCH: ${message}${position}`);
  }
  const finalResult = Array.isArray(result) ? result.at(-1) : result;
  const state = finalResult && finalResult.rows ? finalResult.rows[0]?.activation_state : undefined;
  if (state !== 'active' && state !== 'pending') {
    throw new Error('ACTIVATED_CAPABILITIES_MISMATCH: invalid activation state result.');
  }
  if (version !== '020' && state !== 'active') {
    throw new Error('ACTIVATED_CAPABILITIES_MISMATCH: ACTIVATION_PENDING: post-020 migrations require active 020 capabilities.');
  }
  return state;
}

module.exports = { attestActivatedCapabilities, loadActivationAttestation };
