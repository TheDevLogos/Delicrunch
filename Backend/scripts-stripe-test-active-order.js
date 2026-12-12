'use strict';
// Creates one synthetic paid order in the isolated environment; never uses LIVE keys.
module.exports=async function createActiveOrder(accountId){
 const assert=require('node:assert/strict'),crypto=require('node:crypto'),pool=require('./db'),connect=require('./services/stripeConnect');
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated TEST order');
 const name='active-funded-order-v1';
 if((await pool.query('SELECT name FROM stripe_qa_runs WHERE name=$1 AND completed_at IS NOT NULL',[name])).rows.length){console.log('STRIPE_TEST_ACTIVE_ORDER already_created=true');return;}
 const coupon=(await pool.query("SELECT id FROM user_coupons WHERE user_id=900002 AND code='QA-TEST-ADMIN-50' AND status='active' AND expires_at>now() ORDER BY id LIMIT 1")).rows[0];if(!coupon){console.log('STRIPE_TEST_ACTIVE_ORDER no_available_coupon=true');return;}
 const slots=await pool.query(require('./utils/pickupSlots').slotsSql,[900001]);if(!slots.rows.length)throw Error('TEST pickup slot unavailable');
 process.env.JWT_SECRET=crypto.randomBytes(48).toString('hex');
 const express=require('express'),jwt=require('jsonwebtoken'),app=express();app.use(express.json());app.use('/api/orders',require('./routes/orderRoutes'));app.use('/api/checkout',require('./routes/checkoutRoutes'));app.use((e,q,r,n)=>r.status(e.statusCode||500).json({msg:e.message}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});const base='http://127.0.0.1:'+server.address().port;const token=jwt.sign({user:{id:900002,rol:'comprador'}},process.env.JWT_SECRET,{expiresIn:'5m'}),headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 try{
  let r=await fetch(base+'/api/orders',{method:'POST',headers,body:JSON.stringify({productId:900001,cantidad:1,couponId:coupon.id,paymentMethod:'stripe',requestId:'qa_active_funded_order_v1',pickupAt:slots.rows[Math.min(8,slots.rows.length-1)].pickup_at})});let order=await r.json();assert([200,201].includes(r.status),'TEST order creation failed '+r.status);const id=order.id;
  r=await fetch(base+'/api/checkout/orders/'+id+'/payment-intent',{method:'POST',headers,body:JSON.stringify({surface:'web'})});assert.equal(r.status,200,'TEST payment intent failed');
  const row=(await pool.query('SELECT stripe_payment_intent_id,stripe_account_id FROM checkout_sessions WHERE order_id=$1',[id])).rows[0];assert.equal(row.stripe_account_id,accountId);
  const stripe=connect.stripe(),opts={stripeAccount:accountId};let pi=await stripe.paymentIntents.retrieve(row.stripe_payment_intent_id,{},opts);if(pi.status!=='succeeded')pi=await stripe.paymentIntents.confirm(pi.id,{payment_method:'pm_card_visa'},opts);assert.equal(pi.status,'succeeded');assert.equal(pi.amount,2500);assert.equal(pi.application_fee_amount,500);
  let result;for(let i=0;i<30;i++){result=(await pool.query('SELECT o.dc_payment_state,x.state,x.merchant_due,x.reconciliation_state FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id WHERE o.id=$1',[id])).rows[0];if(result?.dc_payment_state==='paid')break;await new Promise(resolve=>setTimeout(resolve,1000));}
  assert.equal(result?.dc_payment_state,'paid','Waiting for genuine Stripe webhook');assert.equal(result.state,'reserved');assert.equal(Number(result.merchant_due),30);assert.equal(result.reconciliation_state,'pending');
  await pool.query('INSERT INTO stripe_qa_runs(name,result,completed_at) VALUES($1,$2,now()) ON CONFLICT(name) DO UPDATE SET result=EXCLUDED.result,completed_at=now()',[name,JSON.stringify({orderId:id}),]);
  console.log('STRIPE_TEST_ACTIVE_ORDER '+JSON.stringify({order:id,payment:'paid',amount:25,subsidy:30,state:'reserved',reconciliation:'pending'}));
 }finally{await new Promise(resolve=>server.close(resolve));}
};
