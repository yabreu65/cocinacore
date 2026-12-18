import { describe,it,expect } from 'vitest';
import { estimateUsage } from './usage-pricing';
const tariffs={example:{version:'test-only',input:2,cached:1,output:8}};
describe('usage pricing',()=>{
 it('prices cached tokens separately',()=>expect(estimateUsage('example','responses',1000,500,200,tariffs)).toEqual({usd:'0.0031000000',version:'test-only'}));
 it('prices embeddings without output',()=>expect(estimateUsage('example','embeddings',1000,null,null,tariffs)?.usd).toBe('0.0020000000'));
 it('does not invent missing rates or usage',()=>{expect(estimateUsage('unknown','responses',1000,0,200,tariffs)).toBeNull();expect(estimateUsage('example','responses',1000,null,200,tariffs)).toBeNull();expect(estimateUsage('example','responses',1000,1001,200,tariffs)).toBeNull();});
});
