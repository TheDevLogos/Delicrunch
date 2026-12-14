'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
const Stripe = require('stripe');
process.env.STRIPE_SECRET_KEY = 'sk_test_fixture';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_fixture';
process.env.STRIPE_PLATFORM_WEBHOOK_SECRET = 'whsec_platform_fixture';
const db = new PGlite();
const pool = { query: (sql,args)=>db.query(sql,args), connect:async()=>({query:(sql,args)=>db.query(sql,args),release(){}}) };
const dbPath = require.resolve('../db');
require.cache[dbPath] = {id:dbPath,filename:dbPath,loaded:true,exports:pool};
const router = require('../routes/checkoutRoutes');
const handler = router.stack.find(layer=>layer.route?.path==='/webhook').route.stack[0].handle;
const sdk = new Stripe('sk_test_fixture');
let n=0;
const intent = (extra={})=>({id:'pi_fixture',amount:7500,currency:'mxn',application_fee_amount:1500,status:'succeeded',metadata:{order_id:'1',user_id:'2',store_id:'3'},...extra});
const event = (object=intent(),extra={})=>({id:'evt_'+(++n),type:'payment_intent.succeeded',livemode:false,account:'acct_fixture',data:{object},...extra});
async function deliver(e,{signature=true,alter=false}={}){
 const payload=JSON.stringify(e);
 const header=signature?sdk.webhooks.generateTestHeaderString({payload,secret:e.account ? process.env.STRIPE_WEBHOOK_SECRET : process.env.STRIPE_PLATFORM_WEBHOOK_SECRET}):undefined;
 let code=200;
 const res={status(c){code=c;return this;},send(){return this;},sendStatus(c){code=c;return this;}};
 await handler({rawBody:Buffer.from(payload+(alter?' ':'')),headers:{'stripe-signature':header}},res);
 return code;
}
async function state(){return (await db.query('SELECT dc_payment_state FROM orders WHERE id=1')).rows[0].dc_payment_state;}
test.before(async()=>{await db.exec(`
 CREATE TABLE stripe_connected_accounts(stripe_account_id text PRIMARY KEY,livemode boolean,active boolean,charges_enabled boolean,payouts_enabled boolean,details_submitted boolean,updated_at timestamptz);
 CREATE TABLE orders(id bigint PRIMARY KEY,user_id bigint,store_id bigint,total numeric,estado text,dc_payment_state text,updated_at timestamptz,coupon_id bigint,admin_coupon_funding numeric DEFAULT 0);
 CREATE TABLE coupon_subsidies(order_id bigint PRIMARY KEY,reconciliation_state text,merchant_net_received numeric,updated_at timestamptz);
 CREATE TABLE stripe_reconciliation_evidence(order_id bigint,invalidated_at timestamptz,invalidation_reason text);
 CREATE TABLE products(id bigint PRIMARY KEY,cantidad_disponible integer);
 CREATE TABLE order_items(order_id bigint,product_id bigint,cantidad integer);
 CREATE TABLE user_coupons(id bigint PRIMARY KEY,status text,expires_at timestamptz,used_at timestamptz,used_in_order_id bigint);
 CREATE TABLE checkout_sessions(order_id bigint PRIMARY KEY,expires_at timestamptz,stripe_account_id text,stripe_customer_id text,stripe_payment_intent_id text,platform_fee_cents int,state text,payment_id text,updated_at timestamptz,settlement_difference numeric);
 CREATE TABLE checkout_payment_events(payment_id text PRIMARY KEY,order_id bigint,amount numeric,state text);
 CREATE TABLE stripe_webhook_events(event_id text PRIMARY KEY,event_type text);
 CREATE TABLE stripe_dispute_guard(order_id bigint PRIMARY KEY,first_event_id text);
 CREATE TABLE stripe_dispute_audit(event_id text PRIMARY KEY,order_id bigint,stripe_account_id text,dispute_id text,event_type text,dispute_status text,stripe_created_at bigint);
 CREATE TABLE stripe_refund_fee_review(order_id bigint PRIMARY KEY,stripe_account_id text,charge_id text,fee_id text,status text,reason text,charge_refunded_cents bigint,fee_refunded_cents bigint,checked_at timestamptz);
 CREATE TABLE users(id bigint PRIMARY KEY,rol text);
 CREATE TABLE notifications(user_id bigint,tipo text,titulo text,mensaje text,data jsonb,event_key text,UNIQUE(user_id,event_key));
 `);});
test.beforeEach(async()=>{await db.exec(`TRUNCATE orders,checkout_sessions,checkout_payment_events,stripe_webhook_events,notifications,products,order_items,user_coupons,coupon_subsidies,stripe_reconciliation_evidence,stripe_dispute_guard,stripe_dispute_audit,stripe_refund_fee_review;
 INSERT INTO orders VALUES(1,2,3,75,'pendiente','pending',now(),9,0);
 INSERT INTO products VALUES(4,8); INSERT INTO order_items VALUES(1,4,2); INSERT INTO user_coupons VALUES(9,'used',now()+interval '1 day',now(),1);
 INSERT INTO checkout_sessions VALUES(1,now()+interval '10 minutes','acct_fixture','cus_fixture','pi_fixture',1500,'pending',NULL,now(),NULL);`);});
test.after(()=>db.close());
test('valid signed delivery confirms an unpaid reservation without JWT',async()=>{assert.equal(await deliver(event()),200);assert.equal(await state(),'paid');assert.equal((await db.query('SELECT * FROM stripe_webhook_events')).rows.length,1);});
test('missing signature cannot mutate a reservation',async()=>{assert.equal(await deliver(event(),{signature:false}),400);assert.equal(await state(),'pending');});
test('tampered original payload fails cryptographic verification',async()=>{assert.equal(await deliver(event(),{alter:true}),400);assert.equal(await state(),'pending');});
test('a live event signed with the test receiver secret is rejected',async()=>{assert.equal(await deliver(event(intent(),{livemode:true})),400);assert.equal(await state(),'pending');});
test('replaying the same signed event has one persisted payment',async()=>{const e=event();assert.equal(await deliver(e),200);assert.equal(await deliver(e),200);assert.equal((await db.query('SELECT * FROM checkout_payment_events')).rows.length,1);});
for(const [label,object,extra] of [['amount',intent({amount:7400}),{}],['currency',intent({currency:'usd'}),{}],['fee',intent({application_fee_amount:1400}),{}],['merchant',intent(),{account:'acct_other'}]]){
 test('mismatched '+label+' cannot confirm payment',async()=>{assert.equal(await deliver(event(object,extra)),500);assert.equal(await state(),'pending');assert.equal((await db.query('SELECT * FROM stripe_webhook_events')).rows.length,0);});
}
test('refund event records partial and complete refunds for the matching merchant',async()=>{await deliver(event());const charge={payment_intent:'pi_fixture',refunded:false};assert.equal(await deliver(event(charge,{type:'charge.refunded'})),200);assert.equal(await state(),'partially_refunded');assert.equal(await deliver(event({...charge,refunded:true},{type:'charge.refunded'})),200);assert.equal(await state(),'refunded');});
test('refund from another merchant cannot mutate the reservation',async()=>{await deliver(event());await deliver(event({payment_intent:'pi_fixture',refunded:true},{type:'charge.refunded',account:'acct_other'}));assert.equal(await state(),'paid');});
test('signed refund invalidates only matching evidence',async()=>{
 await deliver(event());await db.exec('INSERT INTO stripe_reconciliation_evidence(order_id) VALUES(1)');
 await deliver(event({payment_intent:'pi_fixture',refunded:false},{type:'charge.refunded',account:'acct_other'}));
 assert.equal((await db.query('SELECT invalidated_at FROM stripe_reconciliation_evidence')).rows[0].invalidated_at,null);
 assert.equal(await deliver(event({payment_intent:'pi_fixture',refunded:false},{type:'charge.refunded'})),200);
 assert.equal((await db.query('SELECT invalidation_reason FROM stripe_reconciliation_evidence')).rows[0].invalidation_reason,'refund');
});
test('signed dispute invalidates matched merchant evidence and provider failures retry',async()=>{
 await deliver(event());await db.exec('INSERT INTO stripe_reconciliation_evidence(order_id) VALUES(1)');
 const stripe=require('../services/stripeConnect').stripe(),original=stripe.charges.retrieve;let observed;
 stripe.charges.retrieve=async(id,params,options)=>{observed=options.stripeAccount;return {payment_intent:'pi_fixture'};};
 try{
  await deliver(event({charge:'ch_fixture'},{type:'charge.dispute.created',account:'acct_other'}));
  assert.equal((await db.query('SELECT invalidated_at FROM stripe_reconciliation_evidence')).rows[0].invalidated_at,null);
  stripe.charges.retrieve=async()=>{throw Error('unavailable');};const e=event({charge:'ch_fixture'},{type:'charge.dispute.created'});
  assert.equal(await deliver(e),500);stripe.charges.retrieve=async(id,params,options)=>{observed=options.stripeAccount;return {payment_intent:'pi_fixture'};};
  assert.equal(await deliver(e),200);assert.equal(observed,'acct_fixture');
  assert.equal((await db.query('SELECT invalidation_reason FROM stripe_reconciliation_evidence')).rows[0].invalidation_reason,'dispute');
 }finally{stripe.charges.retrieve=original;}
});
test('an old success event cannot turn a refunded order back into paid',async()=>{await deliver(event());await deliver(event({payment_intent:'pi_fixture',refunded:true},{type:'charge.refunded'}));assert.equal(await deliver(event()),200);assert.equal(await state(),'refunded');});
test('another PaymentIntent with copied metadata cannot pay the reservation',async()=>{assert.equal(await deliver(event(intent({id:'pi_other'}))),500);assert.equal(await state(),'pending');});
test('a stale partial refund cannot downgrade a complete refund',async()=>{await deliver(event());await deliver(event({payment_intent:'pi_fixture',refunded:true},{type:'charge.refunded'}));await deliver(event({payment_intent:'pi_fixture',refunded:false},{type:'charge.refunded'}));assert.equal(await state(),'refunded');});

test('late payment refunds the application fee on the connected account once',async()=>{
 await db.exec("UPDATE checkout_sessions SET expires_at=now()-interval '1 minute'");
 const client=require('../services/stripeConnect').stripe(), original=client.refunds.create;let calls=[];
 client.refunds.create=async(...args)=>{calls.push(args);return {id:'re_fixture',status:'succeeded'};};
 try {const e=event();assert.equal(await deliver(e),200);assert.equal(await state(),'refunded');assert.equal(await deliver(e),200);assert.equal(calls.length,1);assert.equal(calls[0][0].refund_application_fee,true);assert.equal(calls[0][1].stripeAccount,'acct_fixture');assert.equal(calls[0][1].idempotencyKey,'delicrunch-late-refund-pi_fixture');}finally{client.refunds.create=original;}
});
test('failed automatic refund stays retryable until provider recovery',async()=>{
 await db.exec("UPDATE checkout_sessions SET expires_at=now()-interval '1 minute'");
 const client=require('../services/stripeConnect').stripe(), original=client.refunds.create;
 client.refunds.create=async()=>{throw new Error('fixture provider unavailable');};const e=event();
 try {assert.equal(await deliver(e),500);assert.equal(await state(),'refund_required');assert.equal((await db.query('SELECT * FROM stripe_webhook_events')).rows.length,0);client.refunds.create=async()=>({status:'succeeded'});assert.equal(await deliver(e),200);assert.equal(await state(),'refunded');}finally{client.refunds.create=original;}
});

test('full refund releases uncollected inventory and coupon exactly once',async()=>{await deliver(event());const e=event({payment_intent:'pi_fixture',refunded:true},{type:'charge.refunded'});assert.equal(await deliver(e),200);assert.equal(await deliver(e),200);assert.equal(await deliver(event({payment_intent:'pi_fixture',refunded:true},{type:'charge.refunded'})),200);const o=(await db.query('SELECT estado,dc_payment_state FROM orders')).rows[0];assert.equal(o.estado,'cancelado');assert.equal(o.dc_payment_state,'refunded');assert.equal((await db.query('SELECT cantidad_disponible FROM products')).rows[0].cantidad_disponible,10);assert.equal((await db.query('SELECT status FROM user_coupons')).rows[0].status,'active');});
test('partial refunds and refunds after pickup do not release inventory',async()=>{await deliver(event());await deliver(event({payment_intent:'pi_fixture',refunded:false},{type:'charge.refunded'}));assert.equal((await db.query('SELECT cantidad_disponible FROM products')).rows[0].cantidad_disponible,8);await db.query("UPDATE orders SET estado='recogido'");await deliver(event({payment_intent:'pi_fixture',refunded:true},{type:'charge.refunded'}));assert.equal((await db.query('SELECT cantidad_disponible FROM products')).rows[0].cantidad_disponible,8);assert.equal((await db.query('SELECT estado FROM orders')).rows[0].estado,'recogido');});

test('signed funded payment does not claim unverified reconciliation',async()=>{
 await db.exec("UPDATE orders SET total=50,admin_coupon_funding=50 WHERE id=1; UPDATE checkout_sessions SET platform_fee_cents=1000 WHERE order_id=1; INSERT INTO coupon_subsidies(order_id,reconciliation_state) VALUES(1,'pending')");
 assert.equal(await deliver(event(intent({amount:5000,application_fee_amount:1000}))),200);
 const s=(await db.query('SELECT reconciliation_state,merchant_net_received FROM coupon_subsidies WHERE order_id=1')).rows[0];
 assert.equal(s.reconciliation_state,'pending');assert.equal(s.merchant_net_received,null);
 assert.equal((await db.query('SELECT settlement_difference FROM checkout_sessions WHERE order_id=1')).rows[0].settlement_difference,null);
});

test('refund evidence distinguishes fee pending, fee returned and partial refund',async()=>{
 await deliver(event());
 const stripe=require('../services/stripeConnect').stripe(), oldCharge=stripe.charges.retrieve, oldFee=stripe.applicationFees.retrieve;
 const oldRefunds=stripe.refunds.list; stripe.refunds.list=async()=>charge.refunds;
 let charge={id:'ch_fixture',payment_intent:'pi_fixture',application_fee:'fee_fixture',amount:7500,amount_refunded:7500,refunded:true,currency:'mxn',livemode:false,refunds:{has_more:false,data:[{status:'succeeded',amount:7500,currency:'mxn',charge:'ch_fixture'}]}};
 let fee={id:'fee_fixture',charge:'ch_fixture',account:'acct_fixture',amount:1500,amount_refunded:0,refunded:false,currency:'mxn',livemode:false};
 stripe.charges.retrieve=async()=>charge;stripe.applicationFees.retrieve=async()=>fee;
 try{
  assert.equal(await deliver(event(charge,{type:'charge.refunded'})),200);
  let r=(await db.query('SELECT * FROM stripe_refund_fee_review')).rows[0];assert.equal(r.status,'review');assert.equal(r.reason,'platform_fee_not_refunded');
  fee={...fee,amount_refunded:1500,refunded:true};
  assert.equal(await deliver(event(fee,{type:'application_fee.refunded',account:undefined})),200);
  r=(await db.query('SELECT * FROM stripe_refund_fee_review')).rows[0];assert.equal(r.status,'matched');
  charge={...charge,refunds:{has_more:false,data:[{status:'pending',amount:7500,currency:'mxn',charge:'ch_fixture'}]}};
  assert.equal(await deliver(event(fee,{type:'application_fee.refunded',account:undefined})),200);
  r=(await db.query('SELECT * FROM stripe_refund_fee_review')).rows[0];assert.equal(r.reason,'customer_refund_not_final');
  charge={...charge,amount_refunded:3000,refunded:false};
  assert.equal(await deliver(event(charge,{type:'charge.refunded'})),200);
  r=(await db.query('SELECT * FROM stripe_refund_fee_review')).rows[0];assert.equal(r.status,'review');assert.equal(r.reason,'partial_refund');
 }finally{stripe.charges.retrieve=oldCharge;stripe.applicationFees.retrieve=oldFee;stripe.refunds.list=oldRefunds;}
});

test('provider failure while checking refunded fee returns retryable error',async()=>{
 const stripe=require('../services/stripeConnect').stripe(), previous=stripe.charges.retrieve;
 stripe.charges.retrieve=async()=>{throw new Error('provider unavailable')};
 try { const fee={id:'fee_fixture',charge:'ch_fixture',account:'acct_fixture'};
   assert.equal(await deliver(event(fee,{type:'application_fee.refunded',account:undefined})),500);
 } finally {stripe.charges.retrieve=previous;}
});

test('platform webhook accepts only its own signature and platform scope',async()=>{
 process.env.STRIPE_PLATFORM_WEBHOOK_SECRET='whsec_platform_fixture';
 const send=async(e,secret)=>{const payload=JSON.stringify(e),signature=sdk.webhooks.generateTestHeaderString({payload,secret});let status=200;const res={status(c){status=c;return this},send(){return this},sendStatus(c){status=c;return this}};await handler({rawBody:Buffer.from(payload),headers:{'stripe-signature':signature}},res);return status};
 try {assert.equal(await send(event({}, {type:'unknown.event',account:undefined}),process.env.STRIPE_PLATFORM_WEBHOOK_SECRET),200);assert.equal(await send(event({}, {type:'unknown.event'}),process.env.STRIPE_PLATFORM_WEBHOOK_SECRET),400);assert.equal(await send(event({}, {type:'unknown.event',account:undefined}),process.env.STRIPE_WEBHOOK_SECRET),400);}finally{delete process.env.STRIPE_PLATFORM_WEBHOOK_SECRET;}
});


test('signed Accounts v2 notification refreshes only a linked account and retries provider failure',async()=>{
 process.env.STRIPE_PLATFORM_WEBHOOK_SECRET='whsec_platform_fixture';
 await db.query("INSERT INTO stripe_connected_accounts VALUES('acct_v2fixture',false,true,false,false,false,now())");
 const client=require('../services/stripeConnect').stripe(),old=client.accounts.retrieve;
 const e={id:'evt_v2refresh',object:'v2.core.event',type:'v2.core.account[configuration.merchant].capability_status_updated',livemode:false,related_object:{id:'acct_v2fixture',type:'v2.core.account',url:'https://invalid.example'}};
 try {
  client.accounts.retrieve=async()=>{throw Error('temporary provider failure')};
  assert.equal(await deliver(e),500);
  assert.equal((await db.query("SELECT * FROM stripe_webhook_events WHERE event_id=$1",[e.id])).rows.length,0);
  client.accounts.retrieve=async id=>({id,charges_enabled:true,payouts_enabled:true,details_submitted:true});
  assert.equal(await deliver(e),200);
  assert.equal((await db.query("SELECT charges_enabled FROM stripe_connected_accounts WHERE stripe_account_id='acct_v2fixture'")).rows[0].charges_enabled,true);
  client.accounts.retrieve=async()=>{throw Error('duplicate must not retrieve')};
  assert.equal(await deliver(e),200);
  assert.equal(await deliver({...e,id:'evt_v2closed',type:'v2.core.account.closed'}),200);
  assert.equal((await db.query("SELECT active FROM stripe_connected_accounts WHERE stripe_account_id='acct_v2fixture'")).rows[0].active,false);
 } finally {client.accounts.retrieve=old;}
});


test('dedicated v2 secret verifies thin notifications and rejects snapshot events',async()=>{
 const old=process.env.STRIPE_PLATFORM_V2_WEBHOOK_SECRET; process.env.STRIPE_PLATFORM_V2_WEBHOOK_SECRET='whsec_v2_fixture';
 const send=async(e,secret)=>{const payload=JSON.stringify(e),signature=sdk.webhooks.generateTestHeaderString({payload,secret});let code=200;const res={status(c){code=c;return this},send(){return this},sendStatus(c){code=c;return this}};await handler({rawBody:Buffer.from(payload),headers:{'stripe-signature':signature}},res);return code;};
 const thin={id:'evt_v2_separate',object:'v2.core.event',type:'v2.core.account.updated',livemode:false,related_object:{id:'acct_unknown',type:'v2.core.account'}};
 try {assert.equal(await send(thin,'whsec_v2_fixture'),200);assert.equal(await send({...thin,id:'evt_v2_bad'},'whsec_wrong'),400);assert.equal(await send(event({}, {type:'unknown.event',account:undefined}),'whsec_v2_fixture'),400);} finally {if(old===undefined)delete process.env.STRIPE_PLATFORM_V2_WEBHOOK_SECRET;else process.env.STRIPE_PLATFORM_V2_WEBHOOK_SECRET=old;}
});
