'use strict';
// Browser challenge for one synthetic order. Guarded independently of the caller.
module.exports=async function challenge(accountId){
 const pool=require('./db'),url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated TEST challenge');
 const connect=require('./services/stripeConnect'),stripe=connect.stripe(),opts={stripeAccount:accountId};
 const name='browser-3ds-v1';
 if((await pool.query('SELECT name FROM stripe_qa_runs WHERE name=$1 AND completed_at IS NOT NULL',[name])).rows.length){console.log('STRIPE_TEST_3DS already_completed=true');return;}
 const ref='qa-browser-3ds-v1';
 let session=(await pool.query('SELECT * FROM checkout_sessions WHERE external_reference=$1',[ref])).rows[0];
 if(!session){
  const id=(await pool.query("INSERT INTO orders(user_id,store_id,codigo_recogida,subtotal,comision_plataforma,total,metodo_pago) VALUES(900002,900001,'QA-3DS',75,15,75,'stripe') RETURNING id")).rows[0].id;
  session=(await pool.query("INSERT INTO checkout_sessions(order_id,user_id,external_reference,expires_at,state,stripe_account_id,platform_fee_cents) VALUES($1,900002,$2,now()+interval '20 minutes','pending',$3,1500) RETURNING *",[id,ref,accountId])).rows[0];
 }
 const customer=await connect.ensureCustomer(900002,accountId,'qa-900002@example.com');
 let pi=session.stripe_payment_intent_id?await stripe.paymentIntents.retrieve(session.stripe_payment_intent_id,{},opts):await stripe.paymentIntents.create({amount:7500,currency:'mxn',customer,payment_method_types:['card'],application_fee_amount:1500,metadata:{order_id:String(session.order_id),user_id:'900002',store_id:'900001',external_reference:ref}},{...opts,idempotencyKey:name});
 await pool.query('UPDATE checkout_sessions SET stripe_payment_intent_id=$2,stripe_customer_id=$3 WHERE order_id=$1',[session.order_id,pi.id,customer]);
 if(pi.status==='requires_payment_method'||pi.status==='requires_confirmation')pi=await stripe.paymentIntents.confirm(pi.id,{payment_method:'pm_card_threeDSecure2Required',return_url:process.env.BACKEND_URL+'/api/health'},opts);
 if(pi.status==='requires_action'&&pi.next_action?.redirect_to_url?.url)console.log('STRIPE_TEST_3DS challenge_url='+pi.next_action.redirect_to_url.url);
 for(let i=0;i<600;i++){
  const state=(await pool.query('SELECT dc_payment_state FROM orders WHERE id=$1',[session.order_id])).rows[0].dc_payment_state;
  if(state==='paid'||state==='refunded'){
   const refund=await stripe.refunds.create({payment_intent:pi.id,refund_application_fee:true},{...opts,idempotencyKey:name+'-refund'});
   for(let n=0;n<30;n++){
    const final=(await pool.query('SELECT dc_payment_state FROM orders WHERE id=$1',[session.order_id])).rows[0].dc_payment_state;
    if(final==='refunded'){
     const evidence={order:session.order_id,paymentIntent:pi.id,refund:refund.id,challengeCompleted:true,signedReconciliation:true};
     await pool.query('INSERT INTO stripe_qa_runs(name,result,completed_at) VALUES($1,$2,now()) ON CONFLICT(name) DO UPDATE SET result=EXCLUDED.result,completed_at=now()',[name,JSON.stringify(evidence)]);
     console.log('STRIPE_TEST_3DS passed='+JSON.stringify(evidence));return;
    }
    await new Promise(r=>setTimeout(r,1000));
   }
   throw Error('3DS refund webhook missing');
  }
  await new Promise(r=>setTimeout(r,1000));
 }
 console.log('STRIPE_TEST_3DS awaiting_browser=true');
};
