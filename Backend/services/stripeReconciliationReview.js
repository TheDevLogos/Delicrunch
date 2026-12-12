'use strict';
const {inspect}=require('../domain/stripeReconciliation');
const ref=x=>typeof x==='string'?x:x?.id;
async function review(stripe,row,mode) {
 if(!row || row.metodo_pago!=='stripe' || !row.stripe_account_id || !row.stripe_payment_intent_id)return {status:'pending',reason:'missing_order_or_reference'};
 if(row.dc_payment_state!=='paid' || !['reserved','earned'].includes(row.subsidy_state))return {status:'pending',reason:'order_not_eligible'};
 if(!['test','live'].includes(mode))return {status:'pending',reason:'unknown_mode'};
 const options={stripeAccount:row.stripe_account_id};
 const pi=await stripe.paymentIntents.retrieve(row.stripe_payment_intent_id,{expand:['latest_charge.balance_transaction']},options);
 const charge=pi.latest_charge;
 if(!charge || typeof charge!=='object')return {status:'pending',reason:'missing_charge'};
 // Avoid reporting a refunded purchase as eligible, even if its historical fee exists.
 if(charge.refunded || Number(charge.amount_refunded)>0 || charge.disputed)return {status:'pending',reason:'refund_or_dispute'};
 const feeId=ref(charge.application_fee);
 if(!feeId)return {status:'pending',reason:'application_fee_unavailable'};
 const applicationFee=await stripe.applicationFees.retrieve(feeId,{expand:['balance_transaction']});
 return inspect({paymentIntent:pi,charge,merchantBalance:charge.balance_transaction,applicationFee,platformBalance:applicationFee.balance_transaction,order:{livemode:mode==='live',amount_cents:Math.round(Number(row.total)*100),platform_fee_cents:Number(row.platform_fee_cents),payment_intent_id:row.stripe_payment_intent_id,account_id:row.stripe_account_id}});
}
module.exports={review};
