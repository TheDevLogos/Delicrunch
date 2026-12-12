'use strict';
module.exports=async function verifyUiPayments(accountId){
 const pool=require('./db'),url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated UI payment verification');
 if((await pool.query('SELECT name FROM stripe_qa_runs WHERE name=$1 AND completed_at IS NOT NULL',['browser-checkout-v1'])).rows.length){console.log('STRIPE_TEST_UI browser_checkout_already_verified=true');return;}
 const stripe=require('./services/stripeConnect').stripe(),opts={stripeAccount:accountId};
 const result=await pool.query("SELECT o.id,o.dc_payment_state,cs.stripe_payment_intent_id FROM orders o JOIN checkout_sessions cs ON cs.order_id=o.id WHERE o.user_id=900002 AND o.store_id=900001 AND o.total=75 AND o.notas LIKE 'Validación checkout QA TEST%' AND EXISTS(SELECT 1 FROM order_items i WHERE i.order_id=o.id AND i.product_id=900001) ORDER BY o.id");
 if(result.rows.length!==2){console.log('STRIPE_TEST_UI awaiting_two_browser_orders=true');return;}
 const evidence=[];let savedMethod;
 for(const order of result.rows){
  const pi=await stripe.paymentIntents.retrieve(order.stripe_payment_intent_id,{},opts);
  if(pi.status!=='succeeded'||pi.amount!==7500||pi.application_fee_amount!==1500)throw Error('UI payment amount/status/fee mismatch');
  if(savedMethod&&savedMethod!==pi.payment_method)throw Error('UI did not reuse the same payment method');savedMethod=pi.payment_method;
  const event=await pool.query('SELECT payment_id FROM checkout_payment_events WHERE order_id=$1 AND payment_id=$2 AND state=$3',[order.id,pi.id,'succeeded']);
  if(event.rows.length!==1)throw Error('UI payment reconciliation missing');
  const refund=await stripe.refunds.create({payment_intent:pi.id,refund_application_fee:true},{...opts,idempotencyKey:'qa-browser-refund-'+pi.id});
  if(refund.status!=='succeeded')throw Error('UI TEST refund incomplete');
  let reconciled=false;
  for(let i=0;i<45;i++){if((await pool.query('SELECT dc_payment_state FROM orders WHERE id=$1',[order.id])).rows[0].dc_payment_state==='refunded'){reconciled=true;break;}await new Promise(r=>setTimeout(r,1000));}
  if(!reconciled)throw Error('UI TEST refund webhook not reconciled');
  evidence.push({order:order.id,paymentIntent:pi.id,refund:refund.id});
 }
 await pool.query('INSERT INTO stripe_qa_runs(name,result,completed_at) VALUES($1,$2,now()) ON CONFLICT(name) DO UPDATE SET result=EXCLUDED.result,completed_at=now()',['browser-checkout-v1',JSON.stringify(evidence)]);
 console.log('STRIPE_TEST_UI checkout_and_reuse_refunded='+JSON.stringify(evidence));
};
