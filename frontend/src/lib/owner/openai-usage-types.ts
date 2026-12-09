export type ModelUsage = {
  model: string;
  inputTokens: number;
  outputTokens: number;
  requests: number;
};
export type UsageCosts = { totalUsd: number; items: { label: string; usd: number }[] };
export type OpenAIUsageSummary = {
  status: 'ok' | 'partial' | 'unavailable' | 'not_configured';
  from: string;
  through: string;
  costs: UsageCosts | null;
  generation: ModelUsage[] | null;
  embeddings: ModelUsage[] | null;
  budgetUsd: number | null;
  remainingBudgetUsd: number | null;
};
