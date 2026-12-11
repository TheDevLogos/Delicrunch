'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),{inspect}=require('../domain/stripeReconciliation');
function fixture(){return {order:{livemode:false,amount_cents:2500,platform_fee_cents:500,payment_intent_id:'pi_1',account_id:'acct_1'},paymentIntent:{id:'pi_1',livemode:false,status:'succeeded',amount:2500,currency:'mxn',application_fee_amount:500,latest_charge:'ch_1'},charge:{id:'ch_1',livemode:false,status:'succeeded',paid:true,refunded:false,amount_refunded:0,disputed:false,payment_intent:'pi_1',amount:2500,currency:'mxn',application_fee_amount:500,balance_transaction:'txn_merchant',application_fee:'fee_1'},merchantBalance:{id:'txn_merchant',object:'balance_transaction',source:'ch_1',currency:'mxn',amount:2500,fee:500,net:2000,status:'pending',fee_details:[{type:'application_fee',currency:'mxn',amount:500}]},applicationFee:{id:'fee_1',object:'application_fee',charge:'ch_1',account:'acct_1',livemode:false,currency:'mxn',amount:500,amount_refunded:0,refunded:false,balance_transaction:'txn_platform'},platformBalance:{id:'txn_platform',object:'balance_transaction',source:'fee_1',currency:'mxn',amount:500,fee:0,net:500,status:'pending'}};}
test('matches both balance entries while retaining pending availability',()=>{const x=inspect(fixture());assert.equal(x.status,'matched');assert.equal(x.merchant_net_cents,2000);assert.equal(x.platform_net_cents,500);assert.equal(x.merchant_balance_status,'pending');});
test('rejects incomplete, refunded, wrong-account and altered financial evidence',()=>{for(const mutate of [x=>delete x.platformBalance,x=>x.charge.refunded=true,x=>x.charge.amount_refunded=1,x=>x.charge.disputed=true,x=>x.applicationFee.account='acct_other',x=>x.applicationFee.amount_refunded=1,x=>x.merchantBalance.source='ch_other',x=>x.merchantBalance.net++,x=>x.merchantBalance.fee_details[0].amount--,x=>x.platformBalance.amount++,x=>x.charge.livemode=true]){const x=fixture();mutate(x);assert.equal(inspect(x).status,'pending');}});
test('rejects malformed, fractional and negative balance evidence without throwing',()=>{
 for(const mutate of [
  x=>{x.merchantBalance.fee=-1;x.merchantBalance.net=2501;},
  x=>{x.merchantBalance.fee=500.5;x.merchantBalance.net=1999.5;},
  x=>{x.merchantBalance.fee_details.push(null);},
  x=>{x.merchantBalance.fee_details.push({type:'other',currency:'mxn',amount:-1});},
  x=>{x.platformBalance.fee=-1;x.platformBalance.net=501;},
  x=>{x.platformBalance.fee=0.5;x.platformBalance.net=499.5;},
 ]) {const x=fixture();mutate(x);assert.equal(inspect(x).status,'pending');}
});
test('provider review scopes the charge to its merchant and never mutates state',async()=>{
 const {review}=require('../services/stripeReconciliationReview');const x=fixture();x.paymentIntent.latest_charge={...x.charge,balance_transaction:x.merchantBalance};x.applicationFee.balance_transaction=x.platformBalance;let calls=[];
 const stripe={paymentIntents:{retrieve:async(id,params,options)=>{calls.push({id,options});return x.paymentIntent;}},applicationFees:{retrieve:async(id)=>{calls.push({id});return x.applicationFee;}}};
 const row={metodo_pago:'stripe',dc_payment_state:'paid',subsidy_state:'earned',stripe_account_id:'acct_1',stripe_payment_intent_id:'pi_1',total:25,platform_fee_cents:500};
 const result=await review(stripe,row,'test');assert.equal(result.status,'matched');assert.equal(calls[0].options.stripeAccount,'acct_1');assert.equal(calls[1].id,'fee_1');
 const refund={...row,dc_payment_state:'refunded'};calls=[];assert.equal((await review(stripe,refund,'test')).reason,'order_not_eligible');assert.equal(calls.length,0);
 x.paymentIntent.latest_charge.amount_refunded=1;assert.equal((await review(stripe,row,'test')).reason,'refund_or_dispute');
});
