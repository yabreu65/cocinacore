import { renderToStaticMarkup } from 'react-dom/server';
import { describe,expect,it } from 'vitest';
import type { OpenAIUsageSummary } from '@/lib/owner/openai-usage-types';
import OpenAIUsagePanel, { UsageSummary } from './OpenAIUsagePanel';
const base:OpenAIUsageSummary={
  status:'ok',from:'2026-12-01T00:00:00Z',through:'2026-12-08T12:00:00Z',
  costs:{totalUsd:4,items:[{label:'input_tokens',usd:4}]},
  generation:[{model:'test-model',inputTokens:100,outputTokens:20,requests:2}],
  embeddings:[],budgetUsd:5,remainingBudgetUsd:1,
};
describe('owner OpenAI usage display',()=>{
  it('shows official billing and budget as distinct concepts',()=>{
    const html=renderToStaticMarkup(<UsageSummary data={base}/>);
    expect(html).toContain('Gasto oficial del proyecto');
    expect(html).toContain('Presupuesto restante estimado');
    expect(html).toContain('US$ 4.00');
    expect(html).toContain('US$ 1.00');
    expect(html).toContain('80 %');
    expect(html).toContain('test-model');
    expect(html).toContain('Desglose oficial de costos');
  });
  it('does not disguise missing metrics as zero or calculate a balance from incomplete data',()=>{
    const html=renderToStaticMarkup(<UsageSummary data={{...base,status:'partial',costs:null,remainingBudgetUsd:null,generation:null}}/>);
    expect(html).toContain('No disponible');
    expect(html).toContain('no representan cero');
    expect(html).not.toContain('US$ 0.00');
  });
  it('identifies budget overspend and preserves a negative remaining amount',()=>{
    const html=renderToStaticMarkup(<UsageSummary data={{...base,costs:{totalUsd:6,items:[]},remainingBudgetUsd:-1}}/>);
    expect(html).toContain('Presupuesto alcanzado o superado');
    expect(html).toContain('US$ -1.00');
  });
  it('links to actual billing without claiming the account credit is known',()=>{
    const html=renderToStaticMarkup(<OpenAIUsagePanel/>);
    expect(html).toContain('El presupuesto restante no es el saldo prepago');
    expect(html).toContain('Ver saldo real en OpenAI');
    expect(html).toContain('https://platform.openai.com/settings/organization/billing/overview');
  });
});
