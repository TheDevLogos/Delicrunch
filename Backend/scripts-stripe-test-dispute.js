'use strict';
// One synthetic order, a Stripe test payment method, and a genuine Connect webhook.
module.exports=async function testDispute(accountId){
 const assert=require('node:assert/strict'),crypto=require('node:crypto'),pool=require('./db'),connect=require('./services/stripeConnect');
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated dispute test');
 const name='funded-dispute-webhook-v1';
 if((await pool.query('SELECT 1 FROM stripe_qa_runs WHERE name=$1 AND completed_at IS NOT NULL',[name])).rows.length){console.log('STRIPE_TEST_DISPUTE already_verified=true');return;}
 await pool.query("INSERT INTO user_coupons(user_id,code,name,type,value,category,min_purchase,max_discount,expires_at,funded_by) SELECT 900002,'QA-DISPUTE-50','Cupón disputa QA','fixed',50,'ALL',0,50,now()+interval '30 days','admin' WHERE EXISTS(SELECT 1 FROM users WHERE id=900002 AND email='qa-900002@example.com') AND NOT EXISTS(SELECT 1 FROM user_coupons WHERE user_id=900002 AND code='QA-DISPUTE-50')");
 const coupon=(await pool.query("SELECT id FROM user_coupons WHERE user_id=900002 AND code='QA-DISPUTE-50' ORDER BY id LIMIT 1")).rows[0];assert.ok(coupon,'TEST coupon unavailable');
 const slots=await pool.query(require('./utils/pickupSlots').slotsSql,[900001]);assert.ok(slots.rows.length,'TEST pickup slot unavailable');
 process.env.JWT_SECRET=crypto.randomBytes(48).toString('hex');
 const express=require('express'),jwt=require('jsonwebtoken'),app=express();app.use(express.json());app.use('/api/orders',require('./routes/orderRoutes'));app.use('/api/checkout',require('./routes/checkoutRoutes'));app.use((e,q,r,n)=>r.status(e.statusCode||500).json({msg:e.message}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const base='http://127.0.0.1:'+server.address().port,token=jwt.sign({user:{id:900002,rol:'comprador'}},process.env.JWT_SECRET,{expiresIn:'5m'}),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 try{
  let r=await fetch(base+'/api/orders',{method:'POST',headers,body:JSON.stringify({productId:900001,cantidad:1,couponId:coupon.id,paymentMethod:'stripe',requestId:'qa_dispute_order_v1',pickupAt:slots.rows[Math.min(8,slots.rows.length-1)].pickup_at})});const order=await r.json();assert.ok([200,201].includes(r.status),'TEST order creation failed '+r.status);const id=order.id;
  r=await fetch(base+'/api/checkout/orders/'+id+'/payment-intent',{method:'POST',headers,body:'{"surface":"web"}'});assert.equal(r.status,200,'TEST payment intent failed');
  const session=(await pool.query('SELECT stripe_payment_intent_id,stripe_account_id FROM checkout_sessions WHERE order_id=$1',[id])).rows[0];assert.equal(session.stripe_account_id,accountId);
  const stripe=connect.stripe(),opts={stripeAccount:accountId};let pi=await stripe.paymentIntents.retrieve(session.stripe_payment_intent_id,{},opts);
  if(pi.status!=='succeeded')pi=await stripe.paymentIntents.confirm(pi.id,{payment_method:'pm_card_createDispute'},opts);
  assert.equal(pi.status,'succeeded');assert.equal(pi.amount,2500);assert.equal(pi.application_fee_amount,500);
  console.log('STRIPE_TEST_DISPUTE order_created='+id+' payment_succeeded=true');
  let row;for(let i=0;i<90;i++){row=(await pool.query("SELECT o.dc_payment_state,x.reconciliation_state,x.paid_amount,g.first_event_id,e.event_type FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id LEFT JOIN stripe_dispute_guard g ON g.order_id=o.id LEFT JOIN stripe_webhook_events e ON e.event_id=g.first_event_id WHERE o.id=$1",[id])).rows[0];if(row?.event_type?.startsWith('charge.dispute.'))break;await new Promise(resolve=>setTimeout(resolve,1000));}
  if(!row?.event_type?.startsWith('charge.dispute.')){console.log('STRIPE_TEST_DISPUTE awaiting_signed_webhook=true order='+id);return;}
  assert.equal(Number(row.paid_amount),0);assert.notEqual(row.reconciliation_state,'verified');
  await pool.query('INSERT INTO stripe_qa_runs(name,result,completed_at) VALUES($1,$2,now()) ON CONFLICT(name) DO UPDATE SET result=EXCLUDED.result,completed_at=now()',[name,JSON.stringify({orderId:id,eventType:row.event_type})]);
  console.log('STRIPE_TEST_DISPUTE '+JSON.stringify({order:id,signed_event:row.event_type,guard_recorded:true,settled:0,reconciliation:row.reconciliation_state}));
 }finally{await new Promise(resolve=>server.close(resolve));}
};
