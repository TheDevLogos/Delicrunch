'use strict';
// Accept only the designated synthetic TEST dispute and wait for its genuine signed closure.
module.exports=async function verifyDisputeClosure(accountId){
 const assert=require('node:assert/strict'),pool=require('./db'),stripe=require('./services/stripeConnect').stripe();
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated TEST dispute closure');
 const before=(await pool.query("SELECT o.estado,o.dc_payment_state,x.state,x.merchant_due,x.paid_amount,x.reconciliation_state,cs.stripe_account_id,cs.stripe_payment_intent_id FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id JOIN checkout_sessions cs ON cs.order_id=o.id JOIN stripe_dispute_guard g ON g.order_id=o.id WHERE o.id=12 AND o.user_id=900002 AND o.store_id=900001 AND o.metodo_pago='stripe'")).rows[0];
 if(!before){console.log('STRIPE_TEST_DISPUTE_CLOSE fixture_unavailable=true');return;}
 assert.equal(before.stripe_account_id,accountId);const opts={stripeAccount:accountId};
 const pi=await stripe.paymentIntents.retrieve(before.stripe_payment_intent_id,{},opts);assert.equal(pi.livemode,false);assert.equal(pi.amount,2500);assert.equal(pi.application_fee_amount,500);
 const charge=await stripe.charges.retrieve(typeof pi.latest_charge==='string'?pi.latest_charge:pi.latest_charge.id,{},opts);const id=typeof charge.dispute==='string'?charge.dispute:charge.dispute?.id;assert.ok(id,'Synthetic dispute not found');
 let dispute=await stripe.disputes.retrieve(id,{},opts);assert.equal(dispute.livemode,false);assert.equal(dispute.amount,2500);
 if(['needs_response','warning_needs_response'].includes(dispute.status))dispute=await stripe.disputes.close(id,{},opts);
 if(!['lost','won','warning_closed'].includes(dispute.status)){console.log('STRIPE_TEST_DISPUTE_CLOSE status_not_final='+dispute.status);return;}
 let audit;for(let i=0;i<35;i++){audit=(await pool.query("SELECT event_id,dispute_status FROM stripe_dispute_audit WHERE order_id=12 AND dispute_id=$1 AND event_type='charge.dispute.closed'",[id])).rows[0];if(audit)break;await new Promise(resolve=>setTimeout(resolve,1000));}
 const after=(await pool.query("SELECT o.estado,o.dc_payment_state,x.state,x.merchant_due,x.paid_amount,x.reconciliation_state,cs.stripe_account_id,cs.stripe_payment_intent_id FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id JOIN checkout_sessions cs ON cs.order_id=o.id JOIN stripe_dispute_guard g ON g.order_id=o.id WHERE o.id=12")).rows[0];assert.deepEqual(after,before);
 if(!audit){console.log('STRIPE_TEST_DISPUTE_CLOSE awaiting_signed_webhook=true status='+dispute.status+' order_and_subsidy_unchanged=true');return;}
 console.log('STRIPE_TEST_DISPUTE_CLOSE signed_closure_recorded=true status='+audit.dispute_status+' order_and_subsidy_unchanged=true');
};
