'use strict';
// Synthetic order and private loopback app only; no real bank payment is performed.
module.exports=async function verifyExternalReport(){
 const assert=require('node:assert/strict'),crypto=require('node:crypto'),pool=require('./db');
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated TEST report');
 const adminEmail='qa-external-reports@delicrunch.test';
 let user=(await pool.query("SELECT id FROM users WHERE rol='admin' AND lower(email)=$1",[adminEmail])).rows[0];
 if(!user){
  await pool.query("INSERT INTO users(id,nombre,email,password_hash,rol,role_selected_at) SELECT n,'Admin QA TEST',$1,'disabled','admin',now() FROM generate_series(910000,911000) n WHERE NOT EXISTS(SELECT 1 FROM users WHERE id=n) ORDER BY n LIMIT 1 ON CONFLICT DO NOTHING",[adminEmail]);
  user=(await pool.query("SELECT id FROM users WHERE rol='admin' AND lower(email)=$1",[adminEmail])).rows[0];
 }
 if(!user){console.log('STRIPE_TEST_EXTERNAL_REPORT synthetic_admin_unavailable=true');return;}
 const before=(await pool.query("SELECT x.paid_amount FROM coupon_subsidies x JOIN orders o ON o.id=x.order_id WHERE o.id=10 AND o.user_id=900002 AND o.store_id=900001 AND o.dc_payment_state='refunded' AND x.state='reversed'")).rows[0];if(!before){console.log('STRIPE_TEST_EXTERNAL_REPORT fixture_unavailable=true');return;}
 process.env.JWT_SECRET=crypto.randomBytes(48).toString('hex');process.env.GOOGLE_ADMIN_EMAIL=adminEmail;
 const express=require('express'),jwt=require('jsonwebtoken'),app=express();app.use(express.json({verify:(req,res,buf)=>{req.rawBody=buf;}}));app.use('/api/subsidies',require('./routes/subsidyRoutes'));app.use('/api/checkout',require('./routes/checkoutRoutes'));app.use((e,q,r,n)=>r.status(e.statusCode||500).json({msg:e.message}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const token=jwt.sign({user:{id:Number(user.id),rol:'admin',authProvider:'google'}},process.env.JWT_SECRET,{expiresIn:'5m'}),base='http://127.0.0.1:'+server.address().port;
 try{
  const send=()=>fetch(base+'/api/subsidies/10/external-payment-reports',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({amount:1,reference:'QA-SIMULATED-EXTERNAL-ORDER-10',confirmedExternal:true})});
  let r=await send();assert([200,201].includes(r.status),'synthetic report failed');let result=await r.json();assert.equal(result.reviewRequired,true);assert.equal(result.paymentExecuted,false);
  r=await send();assert.equal(r.status,200);assert.equal((await r.json()).replayed,true);
  const after=(await pool.query('SELECT paid_amount FROM coupon_subsidies WHERE order_id=10')).rows[0];assert.equal(Number(after.paid_amount),Number(before.paid_amount));
  const records=(await pool.query("SELECT count(*)::int n FROM stripe_external_transfer_reports WHERE order_id=10 AND reference='QA-SIMULATED-EXTERNAL-ORDER-10'")).rows[0];assert.equal(records.n,1);
  // Race a signed fixture webhook with a second synthetic report against PostgreSQL.
  const session=(await pool.query('SELECT stripe_account_id,stripe_payment_intent_id FROM checkout_sessions WHERE order_id=10')).rows[0];
  if(session?.stripe_account_id&&session?.stripe_payment_intent_id){
   const stripe=require('./services/stripeConnect').stripe();
   const event={id:'evt_qa_report_refund_race_v1',type:'charge.refunded',livemode:false,account:session.stripe_account_id,data:{object:{payment_intent:session.stripe_payment_intent_id,refunded:true}}};
   const payload=JSON.stringify(event),sig=stripe.webhooks.generateTestHeaderString({payload,secret:process.env.STRIPE_WEBHOOK_SECRET});
   const [report,webhook]=await Promise.all([
    fetch(base+'/api/subsidies/10/external-payment-reports',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({amount:2,reference:'QA-SIMULATED-RACE-ORDER-10',confirmedExternal:true})}),
    fetch(base+'/api/checkout/webhook',{method:'POST',headers:{'Content-Type':'application/json','stripe-signature':sig},body:payload})
   ]);
   assert([200,201].includes(report.status),'race report failed');assert.equal(webhook.status,200,'race webhook failed');
   const end=(await pool.query("SELECT o.dc_payment_state,x.state,x.paid_amount FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id WHERE o.id=10")).rows[0];
   assert.equal(end.dc_payment_state,'refunded');assert.equal(end.state,'reversed');assert.equal(Number(end.paid_amount),Number(before.paid_amount));
   const saved=(await pool.query("SELECT count(*)::int n FROM stripe_external_transfer_reports WHERE order_id=10 AND reference='QA-SIMULATED-RACE-ORDER-10'")).rows[0];assert.equal(saved.n,1);
   console.log('STRIPE_TEST_WEBHOOK_REPORT_RACE passed=true simulated_signed_event=true paid_amount_unchanged=true');
  }
  console.log('STRIPE_TEST_EXTERNAL_REPORT admin_recorded=true replay_safe=true paid_amount_unchanged=true simulated=true');
 }finally{await new Promise(resolve=>server.close(resolve));}
};
