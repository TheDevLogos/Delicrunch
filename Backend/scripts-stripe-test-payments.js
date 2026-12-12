'use strict';
// Explicitly isolated QA runner. No public endpoints, LIVE keys, real cards or real money.
module.exports=async function run(accountId){
 const assert=require('node:assert/strict'),crypto=require('node:crypto'),pool=require('./db');
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated TEST payments');
 const connect=require('./services/stripeConnect'),stripe=connect.stripe(),opts={stripeAccount:accountId};
 const account=await stripe.accounts.retrieve(accountId);
 await connect.updateConnectedAccount(account,false);
 if(!account.charges_enabled||!account.payouts_enabled||!account.details_submitted){console.log('STRIPE_TEST_PAYMENTS blocked=account_not_ready');return;}
 await pool.query('CREATE TABLE IF NOT EXISTS stripe_qa_runs(name text PRIMARY KEY,result jsonb,completed_at timestamptz)');
 const runName='signed-payments-cards-refunds-v1';
 if((await pool.query('SELECT name FROM stripe_qa_runs WHERE name=$1 AND completed_at IS NOT NULL',[runName])).rows.length){console.log('STRIPE_TEST_PAYMENTS already_completed=true');return;}
 // Secret exists only inside this child process, never in the public API or logs.
 process.env.JWT_SECRET=crypto.randomBytes(48).toString('hex');
 for(const id of [900002,900003])await pool.query("INSERT INTO users(id,nombre,email,password_hash,rol) VALUES($1,'Comprador QA',$2,'disabled-test-login','comprador') ON CONFLICT(id) DO NOTHING",[id,'qa-'+id+'@example.com']);
 const express=require('express'),jwt=require('jsonwebtoken'),app=express();
 app.use(express.json());app.use('/api/checkout',require('./routes/checkoutRoutes'));
 app.use((e,_req,res,_next)=>res.status(e.statusCode||500).json({error:e.message}));
 const server=await new Promise(resolve=>{const s=app.listen(0,'127.0.0.1',()=>resolve(s));});
 const base='http://127.0.0.1:'+server.address().port;
 const token=id=>jwt.sign({user:{id,rol:'comprador'}},process.env.JWT_SECRET,{expiresIn:'10m'});
 async function request(path,method='GET',body,user=900002){const r=await fetch(base+'/api/checkout'+path,{method,headers:{Authorization:'Bearer '+token(user),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});const t=await r.text();let data;try{data=JSON.parse(t);}catch{data={};}return {status:r.status,data};}
 async function waitState(id,expected){for(let n=0;n<60;n++){const row=(await pool.query('SELECT dc_payment_state FROM orders WHERE id=$1',[id])).rows[0];if(row.dc_payment_state===expected)return;await new Promise(r=>setTimeout(r,1000));}throw Error('Webhook did not reconcile order '+id+' to '+expected);}
 async function order(label,save=false){const ref='qa-'+runName+'-'+label;let row=(await pool.query('SELECT order_id FROM checkout_sessions WHERE external_reference=$1',[ref])).rows[0];if(row)return row.order_id;const id=(await pool.query("INSERT INTO orders(user_id,store_id,codigo_recogida,subtotal,comision_plataforma,total,metodo_pago) VALUES(900002,900001,'QA-TEST',75,15,75,'stripe') RETURNING id")).rows[0].id;await pool.query("INSERT INTO checkout_sessions(order_id,user_id,external_reference,expires_at,state,stripe_account_id,platform_fee_cents,save_payment_method) VALUES($1,900002,$2,now()+interval '20 minutes','pending',$3,1500,$4)",[id,ref,accountId,save]);return id;}
 async function intentFor(id){const existing=(await pool.query('SELECT cs.stripe_payment_intent_id,o.dc_payment_state FROM checkout_sessions cs JOIN orders o ON o.id=cs.order_id WHERE o.id=$1',[id])).rows[0];if(existing.stripe_payment_intent_id&&existing.dc_payment_state!=='pending')return existing.stripe_payment_intent_id;const r=await request('/orders/'+id+'/payment-intent','POST',{surface:'web'});assert.equal(r.status,200,JSON.stringify(r.data));return (await pool.query('SELECT stripe_payment_intent_id FROM checkout_sessions WHERE order_id=$1',[id])).rows[0].stripe_payment_intent_id;}
 const evidence={};
 try{
  const setup=await request('/card-setup','POST',{storeId:900001,surface:'web'});assert.equal(setup.status,200,JSON.stringify(setup.data));
  const si=await stripe.setupIntents.confirm(setup.data.setupIntentClientSecret.split('_secret_')[0],{payment_method:'pm_card_visa'},opts);assert.equal(si.status,'succeeded');
  const pm=si.payment_method;evidence.setupIntent=si.id;
  let cards=await request('/cards?storeId=900001');assert(cards.data.cards.some(c=>c.id===pm));assert(cards.data.cards.every(c=>Object.keys(c).every(k=>['id','brand','last4','exp_month','exp_year'].includes(k))));
  assert.equal((await request('/cards?storeId=900001','GET',null,900003)).data.cards.length,0);
  assert.equal((await request('/cards/'+pm+'?storeId=900001','DELETE',null,900003)).status,404);
  const id=await order('partial-full',true);const [first,second]=await Promise.all([intentFor(id),intentFor(id)]);assert.equal(first,second);
  let pi=await stripe.paymentIntents.retrieve(first,{},opts);if(pi.status!=='succeeded')pi=await stripe.paymentIntents.confirm(first,{payment_method:pm},opts);assert.equal(pi.status,'succeeded');if(!['refunded','partially_refunded'].includes((await pool.query('SELECT dc_payment_state FROM orders WHERE id=$1',[id])).rows[0].dc_payment_state))await waitState(id,'paid');
  let charge;for(let n=0;n<30;n++){charge=await stripe.charges.retrieve(pi.latest_charge,{},opts);if(charge.application_fee)break;await new Promise(r=>setTimeout(r,1000));}assert.equal(charge.amount,7500);assert.equal(charge.application_fee_amount,1500);assert(charge.application_fee);
  const partial=await stripe.refunds.create({payment_intent:pi.id,amount:1000,refund_application_fee:true},{...opts,idempotencyKey:runName+'-partial'});assert.equal(partial.status,'succeeded');if((await pool.query('SELECT dc_payment_state FROM orders WHERE id=$1',[id])).rows[0].dc_payment_state!=='refunded')await waitState(id,'partially_refunded');
  const rest=await stripe.refunds.create({payment_intent:pi.id,refund_application_fee:true},{...opts,idempotencyKey:runName+'-remaining'});assert.equal(rest.status,'succeeded');await waitState(id,'refunded');
  const fee=await stripe.applicationFees.retrieve(charge.application_fee);assert.equal(fee.amount_refunded,1500);
  evidence.main={order:id,paymentIntent:pi.id,partialRefund:partial.id,remainingRefund:rest.id,feeRefunded:fee.amount_refunded};
  const reuseId=await order('reuse-no-save');let reusePi=await stripe.paymentIntents.retrieve(await intentFor(reuseId),{},opts);if(reusePi.status!=='succeeded')reusePi=await stripe.paymentIntents.confirm(reusePi.id,{payment_method:pm},opts);assert.equal(reusePi.status,'succeeded');if((await pool.query('SELECT dc_payment_state FROM orders WHERE id=$1',[reuseId])).rows[0].dc_payment_state!=='refunded')await waitState(reuseId,'paid');
  const rr=await stripe.refunds.create({payment_intent:reusePi.id,refund_application_fee:true},{...opts,idempotencyKey:runName+'-reuse-refund'});assert.equal(rr.status,'succeeded');await waitState(reuseId,'refunded');evidence.reused={order:reuseId,paymentIntent:reusePi.id,refund:rr.id};
  const declinedId=await order('decline');let declined=false;try{await stripe.paymentIntents.confirm(await intentFor(declinedId),{payment_method:'pm_card_chargeDeclined'},opts);}catch(e){declined=e.code==='card_declined';}assert(declined);evidence.declinedOrder=declinedId;
  const authId=await order('3ds');let authSaved=(await pool.query('SELECT stripe_payment_intent_id FROM checkout_sessions WHERE order_id=$1',[authId])).rows[0].stripe_payment_intent_id;let authPi=authSaved?await stripe.paymentIntents.retrieve(authSaved,{},opts):null;if(!authPi||authPi.status!=='canceled'){authPi=await stripe.paymentIntents.confirm(await intentFor(authId),{payment_method:'pm_card_threeDSecure2Required',return_url:process.env.BACKEND_URL+'/api/health'},opts);assert.equal(authPi.status,'requires_action');await stripe.paymentIntents.cancel(authPi.id,{},opts);}evidence.authRequiredCanceled=authPi.id;
  const lateId=await order('late');const latePi=await intentFor(lateId);await pool.query("UPDATE checkout_sessions SET expires_at=now()-interval '1 minute',state='expired' WHERE order_id=$1 AND state<>'refunded'",[lateId]);await pool.query("UPDATE orders SET estado='cancelado',dc_payment_state='expired' WHERE id=$1 AND dc_payment_state<>'refunded'",[lateId]);if((await pool.query('SELECT dc_payment_state FROM orders WHERE id=$1',[lateId])).rows[0].dc_payment_state!=='refunded')await stripe.paymentIntents.confirm(latePi,{payment_method:pm},opts);await waitState(lateId,'refunded');evidence.automaticLateRefund={order:lateId,paymentIntent:latePi};
  const removed=await request('/cards/'+pm+'?storeId=900001','DELETE');assert.equal(removed.status,200,JSON.stringify(removed.data));cards=await request('/cards?storeId=900001');assert(!cards.data.cards.some(c=>c.id===pm));evidence.cardIsolationAndDelete=true;
  await pool.query('INSERT INTO stripe_qa_runs(name,result,completed_at) VALUES($1,$2,now()) ON CONFLICT(name) DO UPDATE SET result=EXCLUDED.result,completed_at=now()',[runName,JSON.stringify(evidence)]);
  console.log('STRIPE_TEST_PAYMENTS passed='+JSON.stringify(evidence));
 }finally{await new Promise(resolve=>server.close(resolve));}
};
