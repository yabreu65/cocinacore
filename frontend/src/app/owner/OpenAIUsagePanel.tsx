'use client';
import OpenAIInternalUsage from './OpenAIInternalUsage';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ModelUsage, OpenAIUsageSummary } from '@/lib/owner/openai-usage-types';

const usd=(value:number|null|undefined)=>value==null?'No disponible':'US$ '+value.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:4});
const integer=(value:number)=>value.toLocaleString('es-AR');
function UsageRows({title,rows,output}:{title:string;rows:ModelUsage[]|null;output:boolean}) {
  return <section className="min-w-0 rounded-xl border border-bistro-border p-3">
    <h4 className="font-semibold">{title}</h4>
    {rows===null?<p className="mt-2 text-sm text-bistro-text-secondary">No disponible</p>:rows.length===0?<p className="mt-2 text-sm">Sin consumo registrado en este período.</p>:<ul className="mt-2 divide-y divide-bistro-border">
      {rows.map(row=><li key={row.model} className="py-2 text-sm"><p className="break-words font-semibold">{row.model}</p><p>{integer(row.inputTokens)} tokens de entrada{output?' · '+integer(row.outputTokens)+' de salida':''}</p><p className="text-bistro-text-secondary">{integer(row.requests)} solicitudes</p></li>)}
    </ul>}
  </section>;
}

export function UsageSummary({data}:{data:OpenAIUsageSummary}) {
  const ratio=data.costs && data.budgetUsd!==null?data.costs.totalUsd/data.budgetUsd:null;
  return <div className="grid gap-3">
    <p className="text-xs text-bistro-text-secondary">Período UTC: {data.from.slice(0,10)} al {data.through.slice(0,10)} · Datos consultados: {data.through.slice(0,16).replace('T',' ')} UTC. OpenAI puede contabilizar consumo con retraso.</p>
    <div className="grid gap-2 sm:grid-cols-3">
      {[['Gasto oficial del proyecto',usd(data.costs?.totalUsd)],['Presupuesto mensual configurado',usd(data.budgetUsd)],['Presupuesto restante estimado',usd(data.remainingBudgetUsd)]].map(([label,value])=><article key={label} className="min-w-0 rounded-xl border border-bistro-border bg-bistro-page p-4"><p className="text-sm text-bistro-text-secondary">{label}</p><p className="mt-2 break-words text-xl font-bold">{value}</p></article>)}
    </div>
    {ratio!==null && ratio>=0.8 && <p role="status" className="rounded-lg border border-bistro-warning p-3 text-sm font-semibold">{ratio>=1?'Presupuesto alcanzado o superado.':'Aviso: consumiste al menos el 80 % del presupuesto.'} Este aviso no detiene las llamadas ni recarga créditos.</p>}
    {data.status==='partial' && <p role="status" className="text-sm">Algunas métricas no están disponibles. Los campos sin datos no representan cero.</p>}
    {data.status==='unavailable' && <p role="alert" className="text-sm">OpenAI no devolvió un informe verificable. Intentá actualizar más tarde.</p>}
    {data.status==='not_configured' && <p className="text-sm">Consulta oficial pendiente de configuración en el servidor.</p>}
    {data.status!=='not_configured' && <>
      <div className="grid gap-2 md:grid-cols-2"><UsageRows title="Generación" rows={data.generation} output={true}/><UsageRows title="Embeddings" rows={data.embeddings} output={false}/></div>
      {data.costs && <details className="rounded-xl border border-bistro-border p-3"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Desglose oficial de costos</summary>{data.costs.items.length===0?<p className="text-sm">Sin costos registrados.</p>:<ul className="divide-y divide-bistro-border">{data.costs.items.map(item=><li key={item.label} className="flex flex-wrap justify-between gap-2 py-2 text-sm"><span className="min-w-0 break-words">{item.label}</span><span className="font-semibold">{usd(item.usd)}</span></li>)}</ul>}</details>}
    </>}
  </div>;
}
export default function OpenAIUsagePanel() {
  const [data,setData]=useState<OpenAIUsageSummary|null>(null);
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState('');
  const active=useRef<AbortController|null>(null);
  const refresh=useCallback(async()=>{
    if(active.current) return;
    const controller=new AbortController(); active.current=controller;
    setLoading(true);setError('');
    try {
      const response=await fetch('/api/owner/openai-usage',{credentials:'same-origin',cache:'no-store',signal:controller.signal});
      if(!response.ok) throw new Error('No se pudo consultar el consumo.');
      const result=await response.json() as OpenAIUsageSummary;
      if(!controller.signal.aborted) setData(result);
    } catch {
      if(!controller.signal.aborted) {setData(null);setError('No se pudo consultar el consumo. Intentá actualizar.');}
    } finally {
      if(active.current===controller){active.current=null;setLoading(false);}
    }
  },[]);
  useEffect(()=>{void refresh();const update=()=>void refresh();window.addEventListener('cocinacore-budget-updated',update);return()=>{window.removeEventListener('cocinacore-budget-updated',update);active.current?.abort();active.current=null;};},[refresh]);
  return <section aria-labelledby="openai-consumption-title" className="grid gap-3 rounded-2xl border border-bistro-border bg-white p-4 shadow-sm sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 id="openai-consumption-title" className="font-bistro-heading text-xl font-semibold">Consumo OpenAI</h3><button type="button" disabled={loading} onClick={()=>void refresh()} className="min-h-11 rounded-lg border border-bistro-border px-3 text-sm font-semibold disabled:opacity-50">{loading?'Consultando…':'Actualizar consumo'}</button></div>
    {loading && <p role="status" className="text-sm">Consultando costos y uso del proyecto…</p>}
    {error && <p role="alert" className="text-sm text-bistro-danger">{error}</p>}
    {data && <UsageSummary data={data}/>}
    <OpenAIInternalUsage/>
    <p className="text-xs text-bistro-text-secondary">El presupuesto restante no es el saldo prepago de la cuenta. El crédito real, las recargas y vencimientos se consultan en OpenAI.</p>
    <div className="flex flex-wrap gap-4 text-sm font-semibold text-bistro-action-primary"><a href="https://platform.openai.com/settings/organization/billing/overview" target="_blank" rel="noopener noreferrer" className="min-h-11 py-2 underline">Ver saldo real en OpenAI</a><a href="https://platform.openai.com/usage" target="_blank" rel="noopener noreferrer" className="min-h-11 py-2 underline">Ver uso oficial</a></div>
  </section>;
}
