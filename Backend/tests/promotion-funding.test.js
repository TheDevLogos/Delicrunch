const test=require('node:test'),assert=require('node:assert/strict');
const {cashRecoveryQuote,stripeFundedQuote,stripeFundedSnapshot}=require('../domain/promotionFunding');

test('small admin coupon uses the 20 percent cash policy and leaves a traceable platform receivable',()=>{
 const q=cashRecoveryQuote(100,5);
 assert.equal(q.grossFee,20);
 assert.equal(q.netRecovery,4);
 assert.equal(q.adminDue,0);
 assert.equal(q.adminReceivable,16);
 assert.equal(q.merchantFinal,79);
});

test('large admin coupon becomes an explicit merchant payable after the 20 percent offset',()=>{
 const q=cashRecoveryQuote(100,50);
 assert.equal(q.grossFee,20);
 assert.equal(q.netRecovery,40);
 assert.equal(q.commissionOffset,20);
 assert.equal(q.adminDue,20);
 assert.equal(q.adminReceivable,0);
 assert.equal(q.merchantFinal,70);
});

test('cash-funded promotion amounts conserve cents across order and discount sizes',()=>{
 for(let cents=5100;cents<20000;cents+=137){
  const gross=cents/100,discount=50,q=cashRecoveryQuote(gross,discount),toCents=v=>Math.round(v*100);
  assert.equal(cents-toCents(discount)+toCents(q.adminDue)-toCents(q.adminReceivable),toCents(q.merchantFinal));
  assert.equal(toCents(q.netRecovery)+toCents(q.recoveryDeduction),toCents(discount));
 }
});

test('funded card quote keeps the agreed cash-policy merchant outcome',()=>{
 const q=stripeFundedQuote(100,50);
 assert.deepEqual([q.customerCents,q.feeCents,q.receivedCents,q.supplementCents,q.targetCents],[5000,1000,4000,3000,7000]);
});
test('funded card quote reconciles cents to the existing cash-policy outcome',()=>{
 for(let g=1000;g<20000;g+=137)for(let d=0;d<=g;d+=211){
  const q=stripeFundedQuote(g/100,d/100),cash=cashRecoveryQuote(g/100,d/100);
  assert.equal(q.receivedCents+q.supplementCents,Math.round(cash.merchantFinal*100));
  assert.equal(q.customerCents+q.discountCents,q.grossCents);
 }
});

test('Stripe subsidy snapshot records the external liability separately from the charge',()=>{
 const s=stripeFundedSnapshot(100,50);
 assert.equal(s.customerPaid,50);assert.equal(s.applicationFee,10);
 assert.equal(s.merchantChargedNet,40);assert.equal(s.merchantFinal,70);
 assert.equal(s.adminDue,30);assert.equal(s.netRecovery,30);
 assert.equal(s.settlementMethod,'external');assert.equal(s.reconciliationState,'pending');
});
