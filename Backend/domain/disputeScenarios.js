'use strict';
// Advisory projections only. They cannot release a guard, create a receivable, or post a settlement.
function cents(value){
 const text=String(value);if(!/^\d+(?:\.\d{1,2})?$/.test(text))throw Error('Invalid monetary snapshot');
 const [whole,fraction='']=text.split('.');const n=Number(whole)*100+Number(fraction.padEnd(2,'0'));if(!Number.isSafeInteger(n))throw Error('Monetary snapshot out of range');return n;
}
function scenarios(row){
 const due=cents(row.merchant_due),paid=cents(row.paid_amount),remaining=Math.max(0,due-paid);
 return {advisory:true,changesBalance:false,reviewRequired:true,status:row.dispute_status||null,orderState:row.estado,subsidyState:row.state,disputedCents:row.disputed_cents??null,customerPaidCents:cents(row.customer_paid),originalDueCents:due,alreadyPaidCents:paid,options:[
  {id:'maintain',remainingCents:remaining,recoveryReviewCents:0},
  {id:'reverse',remainingCents:0,recoveryReviewCents:paid}
 ]};
}
module.exports={scenarios};
