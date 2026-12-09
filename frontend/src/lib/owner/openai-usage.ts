import { z } from 'zod';
import type { ModelUsage, OpenAIUsageSummary, UsageCosts } from './openai-usage-types';

const endpoints = {
  costs: '/v1/organization/costs',
  generation: '/v1/organization/usage/completions',
  embeddings: '/v1/organization/usage/embeddings',
} as const;
type Lane = keyof typeof endpoints;
const pageSchema = z.object({
  data: z.array(z.object({ start_time: z.number().int(), end_time: z.number().int(), results: z.array(z.unknown()) })),
  has_more: z.boolean(),
  next_page: z.string().nullable().optional(),
});
const count = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const usageSchema = z.object({ project_id: z.string(), model: z.string().nullable(), input_tokens: count, num_model_requests: count });
const generationSchema = usageSchema.extend({ output_tokens: count });
const costSchema = z.object({
  project_id: z.string(), line_item: z.string().nullable(),
  amount: z.object({ currency: z.string().regex(/^usd$/i), value: z.number().finite() }),
});

function budgetValue(): number | null {
  const value = process.env.OPENAI_MONTHLY_BUDGET_USD?.trim();
  if (!value || !/^\d{1,7}(?:\.\d{1,2})?$/.test(value)) return null;
  const budget = Number(value);
  return budget > 0 ? budget : null;
}

async function readResults(lane: Lane, key: string, project: string, start: number, end: number, signal: AbortSignal): Promise<unknown[]> {
  const results: unknown[] = [];
  const seenCursors = new Set<string>();
  const seenBuckets = new Set<string>();
  let cursor: string | undefined;
  for (let page = 0; page < 4; page++) {
    const url = new URL(endpoints[lane], 'https://api.openai.com');
    url.searchParams.set('start_time', String(start));
    url.searchParams.set('end_time', String(end));
    url.searchParams.set('bucket_width', '1d');
    url.searchParams.set('limit', '31');
    url.searchParams.append('project_ids', project);
    url.searchParams.append('group_by', 'project_id');
    url.searchParams.append('group_by', lane === 'costs' ? 'line_item' : 'model');
    if (cursor) url.searchParams.set('page', cursor);
    const response = await fetch(url, {
      method: 'GET', headers: { Authorization: 'Bearer ' + key },
      cache: 'no-store', redirect: 'error', signal,
    });
    if (!response.ok) throw new Error('Usage unavailable');
    const parsed = pageSchema.parse(await response.json());
    for (const bucket of parsed.data) {
      const id = bucket.start_time + ':' + bucket.end_time;
      if (seenBuckets.has(id) || bucket.start_time < start || bucket.start_time >= end || bucket.end_time <= bucket.start_time) throw new Error('Invalid usage buckets');
      seenBuckets.add(id);
      results.push(...bucket.results);
    }
    if (!parsed.has_more) return results;
    if (!parsed.next_page || seenCursors.has(parsed.next_page)) throw new Error('Invalid usage cursor');
    cursor = parsed.next_page;
    seenCursors.add(cursor);
  }
  throw new Error('Incomplete usage report');
}

function sumCosts(rows: unknown[], project: string): UsageCosts {
  const byLabel = new Map<string, number>();
  for (const raw of rows) {
    const row = costSchema.parse(raw);
    if (row.project_id !== project) throw new Error('Unexpected project');
    const label = row.line_item ?? 'Otros conceptos';
    byLabel.set(label, (byLabel.get(label) ?? 0) + row.amount.value);
  }
  const items = Array.from(byLabel, ([label, usd]) => ({ label, usd })).sort((a,b) => b.usd-a.usd);
  const totalUsd = items.reduce((total, item) => total + item.usd, 0);
  if (!Number.isFinite(totalUsd)) throw new Error('Invalid amount');
  return { totalUsd, items };
}

function sumUsage(rows: unknown[], project: string, lane: 'generation' | 'embeddings'): ModelUsage[] {
  const models = new Map<string, ModelUsage>();
  for (const raw of rows) {
    const row = usageSchema.parse(raw);
    if (row.project_id !== project) throw new Error('Unexpected project');
    const output = lane === 'generation' ? generationSchema.parse(raw).output_tokens : 0;
    const model = row.model ?? 'Modelo sin identificar';
    const entry = models.get(model) ?? { model, inputTokens: 0, outputTokens: 0, requests: 0 };
    entry.inputTokens += row.input_tokens;
    entry.outputTokens += output;
    entry.requests += row.num_model_requests;
    if (![entry.inputTokens,entry.outputTokens,entry.requests].every(Number.isSafeInteger)) throw new Error('Invalid totals');
    models.set(model,entry);
  }
  return [...models.values()].sort((a,b) => b.requests-a.requests);
}

async function optional<T>(work: () => Promise<T>): Promise<T | null> {
  try { return await work(); } catch { return null; }
}

/** Server-only reporting credential. Call only after platform-owner authorization. */
export async function getOpenAIUsageSummary(now = new Date()): Promise<OpenAIUsageSummary> {
  const start = Math.floor(Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),1)/1000);
  const end = Math.max(start+1,Math.floor(now.getTime()/1000));
  const budgetUsd = budgetValue();
  const base = {
    from: new Date(start*1000).toISOString(), through: new Date(end*1000).toISOString(),
    costs: null, generation: null, embeddings: null, budgetUsd, remainingBudgetUsd: null,
  };
  const key = process.env.OPENAI_ADMIN_KEY?.trim();
  const project = process.env.OPENAI_USAGE_PROJECT_ID?.trim();
  if (!key || !/^sk-admin-[A-Za-z0-9_-]+$/.test(key) || key === process.env.OPENAI_API_KEY?.trim() || !project || !/^proj_[A-Za-z0-9_-]+$/.test(project)) {
    return { ...base,status:'not_configured' };
  }
  const signal = AbortSignal.timeout(10_000);
  const [costs,generation,embeddings] = await Promise.all([
    optional(async()=>sumCosts(await readResults('costs',key,project,start,end,signal),project)),
    optional(async()=>sumUsage(await readResults('generation',key,project,start,end,signal),project,'generation')),
    optional(async()=>sumUsage(await readResults('embeddings',key,project,start,end,signal),project,'embeddings')),
  ]);
  const available = [costs,generation,embeddings].filter(value=>value!==null).length;
  return {
    ...base,status:available===3?'ok':available===0?'unavailable':'partial',costs,generation,embeddings,
    remainingBudgetUsd: costs!==null && budgetUsd!==null ? budgetUsd-costs.totalUsd : null,
  };
}
