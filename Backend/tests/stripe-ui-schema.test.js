const test=require('node:test');
test('isolated UI schema supports merchant routes and idempotent Stripe reservations',async()=>{
const {PGlite}=require('@electric-sql/pglite');const db=new PGlite();
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'postgres://qa:qa@dpg-dcd3a6p42hec738vbl3g-a/delicrunch_stripe_test_db',STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_QA_MERCHANT_PASSWORD:'qa-merchant-very-long-test-only-password',STRIPE_QA_BUYER_PASSWORD:'qa-buyer-very-long-test-only-password'});
const pgPath=require.resolve('pg');require.cache[pgPath]={id:pgPath,filename:pgPath,loaded:true,exports:{Pool:class{query(sql,args){return args?db.query(sql,args):db.exec(sql).then(r=>r.at(-1)||{rows:[]});}end(){}}}};
const bootstrap=require('../scripts-stripe-test-bootstrap');return bootstrap().then(bootstrap).then(async()=>{
console.log('QA schema parity and repeat execution passed');
const pool={query:(sql,args)=>db.query(sql,args),connect:async()=>({query:(sql,args)=>db.query(sql,args),release(){}})};
const dbPath=require.resolve('../db');require.cache[dbPath]={id:dbPath,filename:dbPath,loaded:true,exports:pool};
process.env.JWT_SECRET='test-only-jwt-fixture';process.env.STRIPE_PUBLISHABLE_KEY='pk_test_fixture';process.env.STRIPE_WEBHOOK_SECRET='whsec_fixture';process.env.STRIPE_ENABLED='true';process.env.STRIPE_FUNDED_COUPON_TEST='true';
const express=require('express'),jwt=require('jsonwebtoken'),app=express();app.use(express.json());
for(const [prefix,file] of [['profiles','profileRoutes'],['account-setup','accountSetupRoutes'],['notifications','notificationRoutes'],['marketing','marketingRoutes'],['merchant-sales','merchantSalesRoutes'],['seller-payments','sellerPaymentRoutes'],['orders','orderRoutes'],['subsidies','subsidyRoutes']])app.use('/api/'+prefix,require('../routes/'+file));
app.use((e,q,r,n)=>r.status(e.statusCode||500).json({error:e.message}));
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const token=jwt.sign({user:{id:900001,rol:'comercio'}},process.env.JWT_SECRET);
try{for(const path of ['/profiles/me','/account-setup','/notifications/preferences','/marketing/store-location','/merchant-sales','/seller-payments/status']){const r=await fetch('http://127.0.0.1:'+server.address().port+'/api'+path,{headers:{Authorization:'Bearer '+token}});const body=await r.text();if(r.status!==200)throw Error(path+' '+r.status+' '+body);console.log('UI route passed '+path);}
await db.query("INSERT INTO stripe_connected_accounts(store_id,stripe_account_id,livemode,active,charges_enabled,payouts_enabled,details_submitted) VALUES(900001,'acct_fixture',false,true,true,true,true)");
const pickup=(await db.query(require('../utils/pickupSlots').slotsSql,[900001])).rows[1].pickup_at;
const buyer=jwt.sign({user:{id:900002,rol:'comprador'}},process.env.JWT_SECRET);let previous;
for(let i=0;i<2;i++){const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/orders',{method:'POST',headers:{Authorization:'Bearer '+buyer,'Content-Type':'application/json'},body:JSON.stringify({productId:900001,cantidad:1,paymentMethod:'stripe',savePaymentMethod:true,requestId:'qa_local_reservation',pickupAt:pickup})});const body=await r.json();if(![200,201].includes(r.status))throw Error('reserve '+r.status+' '+JSON.stringify(body));if(previous&&previous!==body.id)throw Error('Duplicate reservation');previous=body.id;}
// Exercise the funded reservation and a genuinely signed Stripe webhook against the same database.
const coupon=(await db.query("INSERT INTO user_coupons(user_id,code,name,type,value,category,min_purchase,max_discount,expires_at,funded_by) VALUES(900002,'QA-STRIPE-50','QA Cupón','fixed',50,'ALL',0,50,now()+interval '1 day','admin') RETURNING id")).rows[0].id;
const reserve=await fetch('http://127.0.0.1:'+server.address().port+'/api/orders',{method:'POST',headers:{Authorization:'Bearer '+buyer,'Content-Type':'application/json'},body:JSON.stringify({productId:900001,cantidad:1,couponId:coupon,paymentMethod:'stripe',requestId:'qa_funded_stripe',pickupAt:pickup})});const funded=await reserve.json();require('node:assert/strict').equal(reserve.status,201,JSON.stringify(funded));
const due=(await db.query('SELECT * FROM coupon_subsidies WHERE order_id=$1',[funded.id])).rows[0];require('node:assert/strict').equal(Number(due.merchant_due),30);require('node:assert/strict').equal(due.reconciliation_state,'pending');
await db.query("UPDATE checkout_sessions SET stripe_payment_intent_id='pi_funded_fixture' WHERE order_id=$1",[funded.id]);
const Stripe=require('stripe'),stripe=new Stripe('sk_test_fixture'),router=require('../routes/checkoutRoutes'),handler=router.stack.find(x=>x.route?.path==='/webhook').route.stack[0].handle;
const event={id:'evt_funded_fixture',type:'payment_intent.succeeded',livemode:false,account:'acct_fixture',data:{object:{id:'pi_funded_fixture',amount:2500,currency:'mxn',application_fee_amount:500,status:'succeeded',metadata:{order_id:String(funded.id),user_id:'900002',store_id:'900001'}}}};const payload=JSON.stringify(event);let status=200;await handler({rawBody:Buffer.from(payload),headers:{'stripe-signature':stripe.webhooks.generateTestHeaderString({payload,secret:process.env.STRIPE_WEBHOOK_SECRET})}},{status(n){status=n;return this;},send(){return this;},sendStatus(n){status=n;return this;}});require('node:assert/strict').equal(status,200);
const verified=(await db.query('SELECT * FROM coupon_subsidies WHERE order_id=$1',[funded.id])).rows[0];require('node:assert/strict').equal(verified.reconciliation_state,'pending');require('node:assert/strict').equal(verified.merchant_net_received,null);require('node:assert/strict').equal(verified.state,'reserved');
process.env.GOOGLE_ADMIN_EMAIL='qa-admin@example.com';await db.query("INSERT INTO users(id,nombre,email,password_hash,rol,role_selected_at) VALUES(900004,'QA admin','qa-admin@example.com','disabled','admin',now())");
const admin=jwt.sign({user:{id:900004,rol:'admin',authProvider:'google'}},process.env.JWT_SECRET);
const merchant=jwt.sign({user:{id:900001,rol:'comercio'}},process.env.JWT_SECRET);
const headers=t=>({Authorization:'Bearer '+t,'Content-Type':'application/json'}),origin='http://127.0.0.1:'+server.address().port;
let report=await (await fetch(origin+'/api/subsidies?period=all&search='+funded.id,{headers:headers(admin)})).json();if(!report.summary)throw Error('subsidies report: '+JSON.stringify(report));require('node:assert/strict').equal(Number(report.summary.payable_now),0);
const pickupResult=await fetch(origin+'/api/orders/'+funded.id,{method:'PATCH',headers:headers(merchant),body:JSON.stringify({estado:'recogido',codigo_recogida:funded.codigo_recogida})});require('node:assert/strict').equal(pickupResult.status,200,await pickupResult.text());
for(const period of ['day','week']){report=await (await fetch(origin+'/api/subsidies?period='+period+'&search='+funded.id,{headers:headers(admin)})).json();require('node:assert/strict').equal(Number(report.summary.payable_now),0);}
const blocked=await fetch(origin+'/api/subsidies/settlements/batch',{method:'POST',headers:headers(admin),body:JSON.stringify({storeId:900001,reference:'QA-UNVERIFIED-001',entries:[{orderId:funded.id,amount:30}]})});require('node:assert/strict').equal(blocked.status,409);
// Model a separately verified reconciliation to exercise settlement and recovery.
await db.query("UPDATE coupon_subsidies SET reconciliation_state='verified',merchant_net_received=20 WHERE order_id=$1",[funded.id]);await db.query('UPDATE checkout_sessions SET settlement_difference=0 WHERE order_id=$1',[funded.id]);
for(const period of ['day','week']){report=await (await fetch(origin+'/api/subsidies?period='+period+'&search='+funded.id,{headers:headers(admin)})).json();require('node:assert/strict').equal(Number(report.summary.payable_now),30);}
const settlement={storeId:900001,reference:'QA-BANK-FUNDED-001',entries:[{orderId:funded.id,amount:30}]};let settle=await fetch(origin+'/api/subsidies/settlements/batch',{method:'POST',headers:headers(admin),body:JSON.stringify(settlement)});require('node:assert/strict').equal(settle.status,201,await settle.text());settle=await fetch(origin+'/api/subsidies/settlements/batch',{method:'POST',headers:headers(admin),body:JSON.stringify(settlement)});require('node:assert/strict').equal(settle.status,200);
const refund={id:'evt_funded_refund',type:'charge.refunded',livemode:false,account:'acct_fixture',data:{object:{payment_intent:'pi_funded_fixture',refunded:true}}},refundPayload=JSON.stringify(refund);status=200;await handler({rawBody:Buffer.from(refundPayload),headers:{'stripe-signature':stripe.webhooks.generateTestHeaderString({payload:refundPayload,secret:process.env.STRIPE_WEBHOOK_SECRET})}},{status(n){status=n;return this;},send(){return this;},sendStatus(n){status=n;return this;}});require('node:assert/strict').equal(status,200);
report=await (await fetch(origin+'/api/subsidies?period=all&search='+funded.id,{headers:headers(admin)})).json();require('node:assert/strict').equal(Number(report.summary.recovery_review),30);require('node:assert/strict').equal(Number(report.summary.payable_now),0);

await db.query("UPDATE orders SET estado='confirmado', dc_payment_state='refunded' WHERE id=$1",[previous]);
const listed=await fetch('http://127.0.0.1:'+server.address().port+'/api/orders/myorders',{headers:{Authorization:'Bearer '+buyer}});require('node:assert/strict').equal(listed.status,200);const items=await listed.json();require('node:assert/strict').equal(items.find(o=>o.id===previous).dc_payment_state,'refunded');
console.log('UI reservation, idempotency and refunded history passed');
}finally{await new Promise(r=>server.close(r));}
}).finally(()=>db.close());

});
