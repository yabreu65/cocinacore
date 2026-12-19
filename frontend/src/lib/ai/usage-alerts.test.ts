import {describe,it,expect} from 'vitest';
import {usageAlert} from './usage-alerts';
describe('family budget alerts',()=>{
 it('warns at 80 percent',()=>expect(usageAlert(4,5,2,2)?.level).toBe('warning'));
 it('flags exceeded and partial coverage',()=>expect(usageAlert(5,5,2,3)).toMatchObject({level:'exceeded',partial:true}));
 it('does not report unpriced usage as zero',()=>expect(usageAlert(0,5,0,3)).toBeNull());
 it('ignores invalid limits',()=>expect(usageAlert(4,0,2,2)).toBeNull());
});
