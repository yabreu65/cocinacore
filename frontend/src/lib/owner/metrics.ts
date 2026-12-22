import { Pool } from 'pg';
import { query } from '@/lib/db';
import { serverLogger } from '@/lib/serverLogger';
import { getSafeErrorReason } from '@/lib/safe-error-reason';

export interface OwnerMetrics {
  tenants: number;
  users: number;
  books: number;
  pdfs: number;
  chunks: number;
  reports: number;
  owners: number;
}

type MetricName = keyof OwnerMetrics;
type MetricRow = Record<MetricName, string | null>;
type CountRow = { count: string };
type LegacyMetricsState = { can_use_legacy_counts: boolean };
const metricNames: MetricName[] = [
  'tenants',
  'users',
  'books',
  'pdfs',
  'chunks',
  'reports',
  'owners',
];
let metricsPool: Pool | null = null;
let metricsPoolUrl: string | null = null;

type MetricsStage = 'configuration' | 'connection' | 'query' | 'result';

class MetricsResultError extends Error {
  constructor(readonly reason: 'metrics_missing_result' | 'metrics_unavailable_result' | 'metrics_invalid_result') {
    super('Owner metrics are unavailable.');
  }
}

function metricsFailureReason(stage: MetricsStage, error: unknown): string {
  if (error instanceof MetricsResultError) return error.reason;
  if (stage === 'configuration') return 'metrics_configuration_invalid';
  const code = typeof error === 'object' && error !== null && 'code' in error
    ? error.code
    : undefined;
  switch (code) {
    case '42501': return 'db_permission_denied';
    case '28000':
    case '28P01': return 'db_authentication_failed';
    case '42P01':
    case '42703':
    case '3D000': return 'db_schema_unavailable';
    default: return getSafeErrorReason(error);
  }
}

function getMetricsPool(): Pool {
  const url = process.env.OWNER_METRICS_DATABASE_URL?.trim();
  if (!url) throw new Error('Owner metrics database is not configured.');
  if (url === process.env.DATABASE_URL?.trim() || url === process.env.AUTH_DATABASE_URL?.trim()) {
    throw new Error('Owner metrics database must use a separate connection.');
  }
  if (metricsPool && metricsPoolUrl !== url)
    throw new Error('Owner metrics configuration changed; restart the process.');
  if (!metricsPool) {
    metricsPool = new Pool({
      connectionString: url,
      max: 2,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
    metricsPoolUrl = url;
    metricsPool.on('error', (error) => {
      serverLogger.error('owner.metrics.pool_error', { reason: getSafeErrorReason(error) });
    });
  }
  return metricsPool;
}

function parseMetrics(row: MetricRow | undefined): OwnerMetrics {
  if (!row) throw new MetricsResultError('metrics_missing_result');
  if (metricNames.some((name) => row[name] === null)) {
    throw new MetricsResultError('metrics_unavailable_result');
  }
  if (metricNames.some((name) => !/^\d+$/.test(row[name] ?? ''))) {
    throw new MetricsResultError('metrics_invalid_result');
  }
  const values = metricNames.map((name) => Number(row[name]));
  if (values.some((value) => !Number.isSafeInteger(value))) {
    throw new MetricsResultError('metrics_invalid_result');
  }
  return {
    tenants: values[0],
    users: values[1],
    books: values[2],
    pdfs: values[3],
    chunks: values[4],
    reports: values[5],
    owners: values[6],
  };
}

/** Call only after verifying the server-side session and platform-owner authorization. */
export async function getOwnerMetrics(): Promise<OwnerMetrics> {
  const enabled = process.env.COCINACORE_OWNER_METRICS_DB_ENABLED;
  if (enabled === undefined || enabled === 'false') {
    const state = await query<LegacyMetricsState>(`
      select count(*) = 7 and bool_and(not relrowsecurity and not relforcerowsecurity)
        as can_use_legacy_counts
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in (
          'tenants', 'users', 'global_books', 'global_pdf_library', 'book_chunks',
          'premium_review_reports', 'platform_owners'
        )
    `);
    if (state.rows[0]?.can_use_legacy_counts !== true) {
      throw new Error('Owner metrics are unavailable; review RLS configuration.');
    }
    const results = await Promise.all([
      query<CountRow>(`select count(t.id)::text as count from public.tenants t
        where t.tenant_type = 'home' and exists (select 1 from public.users u where u.tenant_id=t.id
          and not exists (select 1 from public.platform_owners p where p.user_id=u.id))`),
      query<CountRow>(`select count(u.id)::text as count from public.users u
        where not exists (select 1 from public.platform_owners p where p.user_id=u.id)`),
      query<CountRow>('select count(*)::text as count from public.global_books'),
      query<CountRow>('select count(*)::text as count from public.global_pdf_library'),
      query<CountRow>(
        'select count(*)::text as count from public.book_chunks where global_book_id is not null'
      ),
      query<CountRow>('select count(*)::text as count from public.premium_review_reports'),
      query<CountRow>('select count(*)::text as count from public.platform_owners'),
    ]);
    return {
      tenants: Number(results[0].rows[0]?.count ?? '0'),
      users: Number(results[1].rows[0]?.count ?? '0'),
      books: Number(results[2].rows[0]?.count ?? '0'),
      pdfs: Number(results[3].rows[0]?.count ?? '0'),
      chunks: Number(results[4].rows[0]?.count ?? '0'),
      reports: Number(results[5].rows[0]?.count ?? '0'),
      owners: Number(results[6].rows[0]?.count ?? '0'),
    };
  }
  if (enabled !== 'true') throw new Error('Invalid owner metrics configuration.');
  let client;
  let stage: MetricsStage = 'configuration';
  try {
    const pool = getMetricsPool();
    stage = 'connection';
    client = await pool.connect();
    stage = 'query';
    const result = await client.query<MetricRow>(
      'select tenants, users, books, pdfs, chunks, reports, owners from public.owner_global_metrics'
    );
    stage = 'result';
    return parseMetrics(result.rows[0]);
  } catch (error) {
    serverLogger.error('owner.metrics.query_failed', { stage, reason: metricsFailureReason(stage, error) });
    throw new Error('Owner metrics are unavailable.');
  } finally {
    client?.release();
  }
}

export const householdTrialStates = ['En prueba', 'Prueba vencida', 'Bloqueo registrado', 'Prueba programada', 'Sin fechas válidas'] as const;
export type HouseholdTrialState = typeof householdTrialStates[number];

export interface OwnerHousehold {
  id: string;
  name: string;
  created_at: string;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  customer_count: number;
  trial_status: HouseholdTrialState;
}

interface DirectoryRow {
  expected_count: string | null;
  total: string;
  in_trial: string;
  expired: string;
  blocked: string;
  matching: string;
  page: string;
  household_id: string | null;
  household_name: string | null;
  created_at: string | null;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  customer_count: string | null;
  trial_status: HouseholdTrialState | null;
}

function directoryCount(value: string | null): number {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
    throw new Error('Invalid household directory count.');
  }
  return Number(value);
}

export const HOUSEHOLDS_PAGE_SIZE = 24;

/** Read only after verifying the authenticated platform-owner session. No auth-lane fallback. */
export async function getOwnerHouseholds(filters: { q: string; status: HouseholdTrialState | ''; page: number }) {
  if (process.env.COCINACORE_OWNER_METRICS_DB_ENABLED !== 'true') {
    throw new Error('Household directory requires the isolated metrics capability.');
  }
  if (filters.q.length > 120 || !Number.isSafeInteger(filters.page) || filters.page < 1 || filters.page > 1000000 ||
      (filters.status !== '' && !householdTrialStates.includes(filters.status))) {
    throw new Error('Invalid household directory filters.');
  }
  try {
    const result = await getMetricsPool().query<DirectoryRow>(`
      with directory as materialized (
        select household_id, household_name, created_at, trial_started_at, trial_ends_at, customer_count,
          case
            when trial_soft_blocked_at is not null then 'Bloqueo registrado'
            when trial_started_at is null or trial_ends_at is null or trial_ends_at <= trial_started_at then 'Sin fechas válidas'
            when trial_started_at > now() then 'Prueba programada'
            when trial_ends_at <= now() then 'Prueba vencida'
            else 'En prueba'
          end as trial_status
        from public.owner_household_directory
      ), summary as (
        select count(*) as total,
          count(*) filter (where trial_status='En prueba') as in_trial,
          count(*) filter (where trial_status='Prueba vencida') as expired,
          count(*) filter (where trial_status='Bloqueo registrado') as blocked
        from directory
      ), matches as materialized (
        select * from directory
        where ($1='' or strpos(lower(household_name),lower($1))>0)
          and ($2='' or trial_status=$2)
      ), pagination as (
        select count(*) as matching,
          least($3::bigint, greatest(1, (count(*)+$4::bigint-1)/$4::bigint)) as page from matches
      )
      select m.tenants::text as expected_count, s.total::text, s.in_trial::text, s.expired::text, s.blocked::text,
        p.matching::text, p.page::text, d.household_id, d.household_name, d.created_at::text,
        d.trial_started_at::text, d.trial_ends_at::text, d.customer_count::text, d.trial_status
      from public.owner_global_metrics m cross join summary s cross join pagination p
      left join lateral (
        select * from matches order by created_at desc, household_id
        limit $4 offset (p.page-1)*$4
      ) d on true
      order by d.created_at desc nulls last,d.household_id
    `, [filters.q, filters.status, filters.page, HOUSEHOLDS_PAGE_SIZE]);
    const first = result.rows[0];
    if (!first) throw new Error('Household directory unavailable.');
    const total = directoryCount(first.total);
    if (directoryCount(first.expected_count) !== total) throw new Error('Household directory count mismatch.');
    const matching = directoryCount(first.matching);
    const page = directoryCount(first.page);
    const households: OwnerHousehold[] = result.rows.flatMap((row) => {
      if (row.household_id === null && matching === 0) return [];
      if (!row.household_id || row.household_name === null || !row.created_at || !row.trial_status ||
          !householdTrialStates.includes(row.trial_status)) throw new Error('Invalid household directory row.');
      const count = directoryCount(row.customer_count);
      if (count < 1) throw new Error('Invalid customer count.');
      return [{
        id: row.household_id, name: row.household_name, created_at: row.created_at,
        trial_started_at: row.trial_started_at, trial_ends_at: row.trial_ends_at,
        customer_count: count, trial_status: row.trial_status,
      }];
    });
    if (households.length !== Math.min(HOUSEHOLDS_PAGE_SIZE, Math.max(0, matching - (page - 1) * HOUSEHOLDS_PAGE_SIZE))) {
      throw new Error('Incomplete household directory.');
    }
    return {
      total, inTrial: directoryCount(first.in_trial), expired: directoryCount(first.expired),
      blocked: directoryCount(first.blocked), matching, page,
      pages: Math.max(1, Math.ceil(matching / HOUSEHOLDS_PAGE_SIZE)), households,
    };
  } catch (error) {
    serverLogger.error('owner.households.query_failed', { reason: getSafeErrorReason(error) });
    throw new Error('Household directory is unavailable.');
  }
}
