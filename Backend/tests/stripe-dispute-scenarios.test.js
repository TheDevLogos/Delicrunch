'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{scenarios}=require('../domain/disputeScenarios');
const row={merchant_due:'30.00',paid_amount:'0.00',customer_paid:'25.00',estado:'confirmado',state:'reserved',dispute_status:'lost',disputed_cents:2500};
test('DC-12 compares a reserved amount without presenting it as payable',()=>{const x=scenarios(row);assert.equal(x.advisory,true);assert.equal(x.changesBalance,false);assert.equal(x.subsidyState,'reserved');assert.equal(x.originalDueCents,3000);assert.equal(x.options[0].remainingCents,3000);assert.equal(x.options[1].remainingCents,0);});
test('an already partially paid subsidy separates reversal from recovery review',()=>{const x=scenarios({...row,estado:'recogido',state:'earned',paid_amount:'12.50',dispute_status:'won'});assert.equal(x.options[0].remainingCents,1750);assert.equal(x.options[1].recoveryReviewCents,1250);});
test('rejects invalid or imprecise amounts instead of rounding money',()=>{for(const due of ['-1','3.001','nan','1e3'])assert.throws(()=>scenarios({...row,merchant_due:due}));});
