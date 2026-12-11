'use strict';
// Synthetic order and private loopback app only; no real bank payment is performed.
module.exports=async function verifyExternalReport(){
 const assert=require('node:assert/strict'),crypto=require('node:crypto'),pool=require('./db');
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated TEST report');
 await pool.query("INSERT INTO users(id,nombre,email,password_hash,rol,role_selected_at) VALUES(900004,'Admin QA TEST','qa-admin@example.com','disabled','admin',now()) ON CONFLICT(id) DO NOTHING");
 const user=(await pool.query("SELECT id FROM users WHERE id=900004 AND rol='admin' AND lower(email)='qa-admin@example.com'")).rows[0];if(!user)throw Error('Synthetic admin unavailable');
 const before=(await pool.query("SELECT x.paid_amount FROM coupon_subsidies x JOIN orders o ON o.id=x.order_id WHERE o.id=10 AND o.user_id=900002 AND o.store_id=900001 AND o.dc_payment_state='refunded' AND x.state='reversed'")).rows[0];if(!before){console.log('STRIPE_TEST_EXTERNAL_REPORT fixture_unavailable=true');return;}
 process.env.JWT_SECRET=crypto.randomBytes(48).toString('hex');process.env.GOOGLE_ADMIN_EMAIL='qa-admin@example.com';
 const express=require('express'),jwt=require('jsonwebtoken'),app=express();app.use(express.json());app.use('/api/subsidies',require('./routes/subsidyRoutes'));app.use((e,q,r,n)=>r.status(e.statusCode||500).json({msg:e.message}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const token=jwt.sign({user:{id:900004,rol:'admin',authProvider:'google'}},process.env.JWT_SECRET,{expiresIn:'5m'}),base='http://127.0.0.1:'+server.address().port;
 try{
  const send=()=>fetch(base+'/api/subsidies/10/external-payment-reports',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({amount:1,reference:'QA-SIMULATED-EXTERNAL-ORDER-10',confirmedExternal:true})});
  let r=await send();assert([200,201].includes(r.status),'synthetic report failed');let result=await r.json();assert.equal(result.reviewRequired,true);assert.equal(result.paymentExecuted,false);
  r=await send();assert.equal(r.status,200);assert.equal((await r.json()).replayed,true);
  const after=(await pool.query('SELECT paid_amount FROM coupon_subsidies WHERE order_id=10')).rows[0];assert.equal(Number(after.paid_amount),Number(before.paid_amount));
  const records=(await pool.query("SELECT count(*)::int n FROM stripe_external_transfer_reports WHERE order_id=10 AND reference='QA-SIMULATED-EXTERNAL-ORDER-10'")).rows[0];assert.equal(records.n,1);
  console.log('STRIPE_TEST_EXTERNAL_REPORT admin_recorded=true replay_safe=true paid_amount_unchanged=true simulated=true');
 }finally{await new Promise(resolve=>server.close(resolve));}
};
