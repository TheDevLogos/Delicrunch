'use strict';
const ref=x=>typeof x==='string'?x:x?.id;
// This snapshot establishes identity and final status, not payout or entitlement.
async function inspect(stripe,row,disputeId,mode){
 if(!row||!['test','live'].includes(mode)||!disputeId||!row.stripe_account_id||!row.stripe_payment_intent_id)return {status:'pending',reason:'missing_reference'};
 const options={stripeAccount:row.stripe_account_id};
 const dispute=await stripe.disputes.retrieve(disputeId,{},options);
 if(dispute.id!==disputeId||dispute.livemode!==(mode==='live')||!['won','lost','warning_closed'].includes(dispute.status))return {status:'pending',reason:'not_final_or_mode_mismatch'};
 const chargeId=ref(dispute.charge);if(!chargeId)return {status:'pending',reason:'missing_charge'};
 const charge=await stripe.charges.retrieve(chargeId,{},options);
 if(charge.id!==chargeId||ref(charge.payment_intent)!==row.stripe_payment_intent_id||charge.livemode!==(mode==='live')||charge.currency!=='mxn'||dispute.currency!=='mxn'||charge.amount!==Math.round(Number(row.total)*100)||!Number.isSafeInteger(dispute.amount)||dispute.amount<=0||dispute.amount>charge.amount)return {status:'pending',reason:'payment_mismatch'};
 return {status:'observed',dispute_status:dispute.status,amount_cents:dispute.amount,currency:dispute.currency,charge_refunded:!!charge.refunded,amount_refunded_cents:charge.amount_refunded||0,balance_transaction_count:Array.isArray(dispute.balance_transactions)?dispute.balance_transactions.length:null};
}
module.exports={inspect};
