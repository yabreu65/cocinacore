import { configuredTariffs, estimateUsage } from './usage-pricing';
import type { UsageAlertNotice } from './usage-alerts';
import { randomUUID } from 'node:crypto';
export interface UsageLedgerRow { tenant_id: string; user_id: string; feature: string; requests: number; input: string | null; output: string | null; usd: string | null; priced: number }
export interface UsageLedgerMonthlyRow { tenant_id: string; usd: string | null; priced: number; requests: number }
export interface UsageLedgerResponse { enabled: boolean; rows: UsageLedgerRow[]; alerts?: UsageAlertNotice[] }
type Endpoint = 'responses' | 'embeddings';
type Outcome = 'completed' | 'incomplete' | 'failed' | 'unknown';
const object = (v: unknown): Record<string, unknown> => v && typeof v === 'object' ? v as Record<string, unknown> : {};
const token = (v: unknown): number | null => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0 ? v : null;
export function usageMetadata(endpoint: Endpoint, payload: unknown) {
  const body = object(payload), usage = object(body.usage);
  const input = token(endpoint === 'embeddings' ? usage.prompt_tokens : usage.input_tokens);
  const cached = token(object(usage.input_tokens_details).cached_tokens);
  return { model: typeof body.model === 'string' ? body.model : null, input, cached: cached !== null && input !== null && cached <= input ? cached : null, output: endpoint === 'embeddings' ? null : token(usage.output_tokens) };
}
export async function recordUsageAttempt(endpoint: Endpoint, requestedModel: string, payload: unknown, outcome: Outcome, feature: string) {
  if (process.env.OPENAI_USAGE_LEDGER_ENABLED !== 'true') return;
  try {
    const { getCurrentUser } = await import('@/lib/auth/server');
    const user = await getCurrentUser();
    if (!user?.tenant) { console.warn('openai_usage.unattributed'); return; }
    const { scopedTransaction } = await import('@/lib/db');
    const usage = usageMetadata(endpoint, payload);
    const price = estimateUsage(usage.model, endpoint, usage.input, usage.cached, usage.output, configuredTariffs());
    await scopedTransaction({tenantId:user.tenant.tenantId,userId:user.id}, async client => {
      await client.query('insert into public.openai_usage_ledger (attempt_id,tenant_id,user_id,feature,endpoint,requested_model,effective_model,outcome,input_tokens,cached_input_tokens,output_tokens,estimated_usd,tariff_version) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)', [randomUUID(),user.tenant!.tenantId,user.id,feature,endpoint,requestedModel,usage.model,outcome,usage.input,usage.cached,usage.output,price?.usd??null,price?.version??null]);
    }, {deadlineAt:Date.now()+1500});
  } catch { console.warn('openai_usage.persistence_failed'); }
}
