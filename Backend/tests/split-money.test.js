const test=require('node:test'),assert=require('node:assert/strict');const {splitMoney}=require('../domain/splitMoney');
// Synthetic tariff for arithmetic only; this is not Mercado Pago's contracted price.
const rule={verified:true,rateBps:400,fixedCents:100,taxBps:1600};
test('administration absorbs processing within 18%; seller receives 82%',()=>{assert.deepEqual(splitMoney(100,rule),{grossFee:18,processingFee:5.8,applicationFee:12.2,sellerNet:82});});
test('unverified tariffs and fees above the commission block checkout',()=>{assert.throws(()=>splitMoney(100,{...rule,verified:false}),/verificar/);assert.throws(()=>splitMoney(1,rule),/supera/);assert.throws(()=>splitMoney(NaN,rule),/inválido/);});
test('rounding conserves every cent across different pack totals',()=>{for(const amount of [19.99,57.85,100,132.41,999.99]){const q=splitMoney(amount,rule);assert.equal(Math.round((q.applicationFee+q.processingFee+q.sellerNet)*100),Math.round(amount*100));assert.equal(Math.round((q.applicationFee+q.processingFee)*100),Math.round(amount*18));}});
