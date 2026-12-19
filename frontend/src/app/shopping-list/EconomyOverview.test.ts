import { describe, expect, it } from 'vitest';
import { overviewText } from './EconomyOverview';

const empty = { budget:null, spend:null, savings:null, restock:null };
describe('family economy overview', () => {
  it('distinguishes loading, unavailable and a missing budget from a zero limit', () => {
    expect(overviewText(null,'budget').value).toBe('Consultando…');
    expect(overviewText(empty,'budget').value).toBe('No disponible');
    expect(overviewText({...empty,budget:{settings:null,canManage:true}},'budget').value).toBe('Sin definir');
    expect(overviewText({...empty,budget:{settings:{weekly:'0.00',monthly:null,currency:'ARS',timeZone:'UTC'},canManage:true}},'budget').value).toBe('ARS 0');
  });
  it('shows a fourteen-day limit when it is the only configured budget', () => {
    expect(overviewText({ ...empty, budget: { settings: { weekly: null, monthly: null, fortnight: '15000.00', fortnightStart: '2026-12-01', currency: 'ARS', timeZone: 'UTC' }, canManage: true } }, 'budget')).toEqual({ value: 'ARS 15.000', note: 'Límite de 14 días' });
  });
  it('keeps separate currencies and communicates missing prices', () => {
    const monthlySpend={total:3,covered:2,subtotals:[{currency:'ARS' as const,amount:'85000.00'},{currency:'USD' as const,amount:'10.50'}]};
    const result=overviewText({...empty,spend:{timeZone:'UTC',week:{start:'2026-12-14',end:'2026-12-21'},month:{start:'2026-12-01',end:'2027-01-01'},weeklySpend:monthlySpend,monthlySpend}},'spend');
    expect(result.value).toBe('ARS 85.000 · USD 10,5');
    expect(result.note).toBe('2 de 3 compras con importe');
  });
  it('does not label incomplete comparison as savings or count review/listed suggestions as purchases', () => {
    const period={month:'2026-11',timeZone:'UTC',total:1,covered:0,subtotals:[]};
    expect(overviewText({...empty,savings:{latest:period,previous:{...period,month:'2026-10'},comparisons:[]}},'savings').value).toBe('Sin comparación concluyente');
    const base={name:'Arroz',key:'arroz',reason:'Fixture',available:null,minimum:null,quantity:null,unit:null};
    expect(overviewText({...empty,restock:[{...base,status:'review'},{...base,key:'huevo',status:'listed'},{...base,key:'tomate',status:'buy'}]},'restock')).toEqual({value:'1 producto',note:'1 por revisar · según mínimos'});
  });
});
