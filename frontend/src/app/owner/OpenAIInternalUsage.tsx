'use client';
import { useEffect, useState } from 'react';
import type { UsageLedgerResponse } from '@/lib/ai/usage-ledger';
const readLedger = async (response: Response): Promise<UsageLedgerResponse> => {
 const body: unknown = await response.json();
 return body as UsageLedgerResponse;
};
export default function OpenAIInternalUsage(){
 const [days,setDays]=useState(30);
 const [data,setData]=useState<UsageLedgerResponse|null>(null);
 const [error,setError]=useState(false);
 useEffect(()=>{const c=new AbortController();setData(null);setError(false);fetch('/api/owner/openai-ledger?days='+days,{cache:'no-store',signal:c.signal}).then(r=>{if(!r.ok)throw Error();return readLedger(r);}).then(v=>{if(!c.signal.aborted)setData(v);}).catch(()=>{if(!c.signal.aborted)setError(true);});return()=>c.abort();},[days]);
 return <section className="grid gap-3 rounded-xl border border-bistro-border p-4"><h4 className="font-semibold">Consumo interno por familia y usuario</h4><label className="text-sm">Período <select value={days} onChange={e=>setDays(Number(e.target.value))} className="ml-2 rounded border p-2"><option value={1}>Últimas 24 horas</option><option value={7}>Últimos 7 días</option><option value={30}>Últimos 30 días</option></select></label><p className="text-xs">Registro interno desde su activación. Los costos estimados no equivalen a la factura oficial.</p>{data?.alerts?.map(a=><p key={a.tenantId} role="status" className="rounded-lg border border-bistro-warning p-3 text-sm">{a.level==='exceeded'?'Límite alcanzado':'Aviso: 80 % del límite'} · Familia {a.tenantId} · US$ {a.estimated.toFixed(4)} / {a.limit.toFixed(2)} este mes UTC. {a.partial?'Estimación parcial. ':''}No bloquea solicitudes.</p>)}{error?<p role="alert">Consulta no disponible.</p>:!data?<p role="status">Consultando…</p>:!data.enabled?<p>Registro pendiente de activación.</p>:data.rows.length===0?<p>Sin registros en este período.</p>:<ul className="grid gap-2">{data.rows.map(r=><li key={r.tenant_id+r.user_id+r.feature} className="rounded border p-3 text-sm break-words"><p className="font-semibold">{r.feature} · {r.requests} solicitudes</p><p>Familia: {r.tenant_id}</p><p>Usuario: {r.user_id}</p><p>Entrada: {r.input??'No disponible'} · Salida: {r.output??'No disponible'}</p><p>Costo estimado: {r.usd===null?'No disponible':'US$ '+r.usd} ({r.priced}/{r.requests} solicitudes con tarifa)</p></li>)}</ul>}</section>;
}
