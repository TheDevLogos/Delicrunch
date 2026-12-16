'use strict';
// Compare the two Stripe balance entries without treating availability as a bank payout.
const id=x=>typeof x==='string'?x:x?.id;
const money=x=>Number.isSafeInteger(x)&&x>=0;
function inspect({paymentIntent,charge,merchantBalance,applicationFee,platformBalance,order}) {
 const pending=reason=>({status:'pending',reason});
 if(!paymentIntent||!charge||!order)return pending('missing_payment');
 if(paymentIntent.livemode!==order.livemode||charge.livemode!==order.livemode)return pending('mode_mismatch');
 if(paymentIntent.status!=='succeeded'||charge.status!=='succeeded'||!charge.paid)return pending('payment_not_succeeded');
 if(charge.refunded||Number(charge.amount_refunded)>0||charge.disputed)return pending('refund_or_dispute');
 const expected=Number(order.amount_cents),fee=Number(order.platform_fee_cents);
 if(!Number.isSafeInteger(expected)||!Number.isSafeInteger(fee)||fee<=0||expected<=fee)return pending('invalid_expected_amount');
 if(paymentIntent.id!==order.payment_intent_id||id(charge.payment_intent)!==paymentIntent.id||id(paymentIntent.latest_charge)!==charge.id||paymentIntent.amount!==expected||charge.amount!==expected||paymentIntent.currency!=='mxn'||charge.currency!=='mxn'||paymentIntent.application_fee_amount!==fee||charge.application_fee_amount!==fee)return pending('payment_mismatch');
 if(!merchantBalance||merchantBalance.object!=='balance_transaction'||id(charge.balance_transaction)!==merchantBalance.id||id(merchantBalance.source)!==charge.id||merchantBalance.currency!=='mxn'||merchantBalance.amount!==expected||!money(merchantBalance.fee)||!money(merchantBalance.net)||merchantBalance.net!==merchantBalance.amount-merchantBalance.fee)return pending('merchant_balance_mismatch');
 if(!Array.isArray(merchantBalance.fee_details)||merchantBalance.fee_details.some(x=>!x||!money(x.amount)||x.currency!=='mxn')||merchantBalance.fee_details.filter(x=>x.type==='application_fee').reduce((n,x)=>n+x.amount,0)!==fee||merchantBalance.fee_details.reduce((n,x)=>n+x.amount,0)!==merchantBalance.fee)return pending('merchant_fee_breakdown_mismatch');
 if(!applicationFee||applicationFee.object!=='application_fee'||id(charge.application_fee)!==applicationFee.id||id(applicationFee.charge)!==charge.id||id(applicationFee.account)!==order.account_id||applicationFee.livemode!==order.livemode||applicationFee.currency!=='mxn'||applicationFee.amount!==fee||applicationFee.amount_refunded!==0||applicationFee.refunded)return pending('application_fee_mismatch');
 if(!platformBalance||platformBalance.object!=='balance_transaction'||id(applicationFee.balance_transaction)!==platformBalance.id||id(platformBalance.source)!==applicationFee.id||platformBalance.currency!=='mxn'||platformBalance.amount!==fee||!money(platformBalance.fee)||!money(platformBalance.net)||platformBalance.net!==platformBalance.amount-platformBalance.fee)return pending('platform_balance_mismatch');
 if(!['pending','available'].includes(merchantBalance.status)||!['pending','available'].includes(platformBalance.status))return pending('balance_status_unknown');
 return {status:'matched',merchant_net_cents:merchantBalance.net,merchant_fee_cents:merchantBalance.fee,platform_net_cents:platformBalance.net,platform_fee_cents:platformBalance.fee,merchant_balance_status:merchantBalance.status,platform_balance_status:platformBalance.status};
}
module.exports={inspect};
