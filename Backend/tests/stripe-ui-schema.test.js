const test=require('node:test');
test('isolated UI schema supports merchant routes and idempotent Stripe reservations',async()=>{
const {PGlite}=require('@electric-sql/pglite');const db=new PGlite();
Object.assign(process.env,{NODE_ENV:'test',DATABASE_URL:'postgres://qa:qa@dpg-dcd3a6p42hec738vbl3g-a/delicrunch_stripe_test_db',STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_QA_MERCHANT_PASSWORD:'qa-merchant-very-long-test-only-password',STRIPE_QA_BUYER_PASSWORD:'qa-buyer-very-long-test-only-password'});
const pgPath=require.resolve('pg');require.cache[pgPath]={id:pgPath,filename:pgPath,loaded:true,exports:{Pool:class{query(sql,args){return args?db.query(sql,args):db.exec(sql).then(r=>r.at(-1)||{rows:[]});}end(){}}}};
const bootstrap=require('../scripts-stripe-test-bootstrap');return bootstrap().then(bootstrap).then(async()=>{
console.log('QA schema parity and repeat execution passed');
const pool={query:(sql,args)=>db.query(sql,args),connect:async()=>({query:(sql,args)=>db.query(sql,args),release(){}})};
const dbPath=require.resolve('../db');require.cache[dbPath]={id:dbPath,filename:dbPath,loaded:true,exports:pool};
process.env.JWT_SECRET='test-only-jwt-fixture';process.env.STRIPE_PUBLISHABLE_KEY='pk_test_fixture';process.env.STRIPE_WEBHOOK_SECRET='whsec_fixture';process.env.STRIPE_ENABLED='true';
const express=require('express'),jwt=require('jsonwebtoken'),app=express();app.use(express.json());
for(const [prefix,file] of [['profiles','profileRoutes'],['account-setup','accountSetupRoutes'],['notifications','notificationRoutes'],['marketing','marketingRoutes'],['merchant-sales','merchantSalesRoutes'],['seller-payments','sellerPaymentRoutes'],['orders','orderRoutes']])app.use('/api/'+prefix,require('../routes/'+file));
app.use((e,q,r,n)=>r.status(e.statusCode||500).json({error:e.message}));
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const token=jwt.sign({user:{id:900001,rol:'comercio'}},process.env.JWT_SECRET);
try{for(const path of ['/profiles/me','/account-setup','/notifications/preferences','/marketing/store-location','/merchant-sales','/seller-payments/status']){const r=await fetch('http://127.0.0.1:'+server.address().port+'/api'+path,{headers:{Authorization:'Bearer '+token}});const body=await r.text();if(r.status!==200)throw Error(path+' '+r.status+' '+body);console.log('UI route passed '+path);}
await db.query("INSERT INTO stripe_connected_accounts(store_id,stripe_account_id,livemode,active,charges_enabled,payouts_enabled,details_submitted) VALUES(900001,'acct_fixture',false,true,true,true,true)");
const pickup=(await db.query(require('../utils/pickupSlots').slotsSql,[900001])).rows[1].pickup_at;
const buyer=jwt.sign({user:{id:900002,rol:'comprador'}},process.env.JWT_SECRET);let previous;
for(let i=0;i<2;i++){const r=await fetch('http://127.0.0.1:'+server.address().port+'/api/orders',{method:'POST',headers:{Authorization:'Bearer '+buyer,'Content-Type':'application/json'},body:JSON.stringify({productId:900001,cantidad:1,paymentMethod:'stripe',savePaymentMethod:true,requestId:'qa_local_reservation',pickupAt:pickup})});const body=await r.json();if(![200,201].includes(r.status))throw Error('reserve '+r.status+' '+JSON.stringify(body));if(previous&&previous!==body.id)throw Error('Duplicate reservation');previous=body.id;}
await db.query("UPDATE orders SET estado='confirmado', dc_payment_state='refunded' WHERE id=$1",[previous]);
const listed=await fetch('http://127.0.0.1:'+server.address().port+'/api/orders/myorders',{headers:{Authorization:'Bearer '+buyer}});require('node:assert/strict').equal(listed.status,200);const items=await listed.json();require('node:assert/strict').equal(items.find(o=>o.id===previous).dc_payment_state,'refunded');
console.log('UI reservation, idempotency and refunded history passed');
}finally{await new Promise(r=>server.close(r));}
}).finally(()=>db.close());

});
