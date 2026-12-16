'use strict';
// Verify the real disputed synthetic order without changing its financial state.
module.exports=async function verifyDisputeGuard(){
 const assert=require('node:assert/strict'),crypto=require('node:crypto'),pool=require('./db');
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated TEST dispute guard');
 const sql="SELECT o.estado,o.codigo_recogida,o.dc_payment_state,x.state,x.merchant_due,x.reconciliation_state,x.paid_amount FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id JOIN stripe_dispute_guard d ON d.order_id=o.id WHERE o.id=12 AND o.user_id=900002 AND o.store_id=900001 AND o.metodo_pago='stripe'";
 const before=(await pool.query(sql)).rows[0];
 if(!before){console.log('STRIPE_TEST_DISPUTE_GUARD fixture_unavailable=true');return;}
 process.env.JWT_SECRET=crypto.randomBytes(48).toString('hex');
 const express=require('express'),jwt=require('jsonwebtoken'),app=express();app.use(express.json());app.use('/api/orders',require('./routes/orderRoutes'));app.use((e,q,r,n)=>r.status(e.statusCode||500).json({msg:e.message}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 try{
  const token=jwt.sign({user:{id:900001,rol:'comercio'}},process.env.JWT_SECRET,{expiresIn:'5m'});
  const response=await fetch('http://127.0.0.1:'+server.address().port+'/api/orders/12',{method:'PATCH',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({estado:'recogido',codigo_recogida:before.codigo_recogida})});
  assert.equal(response.status,409,'Disputed order pickup must be rejected');
  const after=(await pool.query(sql)).rows[0];assert.deepEqual(after,before,'Disputed order or subsidy changed');
  console.log('STRIPE_TEST_DISPUTE_GUARD pickup_blocked=409 order_and_subsidy_unchanged=true');
 }finally{await new Promise(resolve=>server.close(resolve));}
};
