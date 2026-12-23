export type Tariff = { version:string; input:number; cached:number; output:number };
export function estimateUsage(model:string|null, endpoint:'responses'|'embeddings', input:number|null, cached:number|null, output:number|null, tariffs:Record<string,Tariff>) {
  if (!model || input===null || !Object.hasOwn(tariffs,model)) return null;
  const t=tariffs[model];
  if (!t || typeof t.version!=='string' || !t.version.trim() || ![t.input,t.cached,t.output].every(v=>Number.isFinite(v)&&v>=0)) return null;
  if (endpoint==='responses' && (output===null || (cached===null && t.cached!==t.input))) return null;
  const c=cached??0;
  if (![input,c,output??0].every(v=>Number.isSafeInteger(v)&&v>=0) || c>input) return null;
  const cost=((input-c)*t.input+c*t.cached+(endpoint==='responses'?(output??0)*t.output:0))/1e6;
  return Number.isFinite(cost)?{usd:cost.toFixed(10),version:t.version}:null;
}
const isTariffMap = (value: unknown): value is Record<string, Tariff> => value !== null && typeof value === 'object' && !Array.isArray(value);
export function configuredTariffs():Record<string,Tariff>{
  try {const v: unknown=JSON.parse(process.env.OPENAI_USAGE_TARIFFS_JSON??'{}');return isTariffMap(v)?v:{};}catch{return {};}
}

/** Tariff lookup for the embedding model (PC04.1 conservative estimate). */
export function getOpenAIEmbeddingTariff(model: string): Tariff | null {
  const tariffs = configuredTariffs();
  const t = tariffs[model];
  return t && typeof t.version === 'string' && t.version.trim() ? t : null;
}
