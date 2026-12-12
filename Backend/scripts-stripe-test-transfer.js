'use strict';
// Isolated capability check. Never runs outside the synthetic Stripe environment.
module.exports = async function testTransfer(accountId) {
 const pool = require('./db');
 const db = new URL(process.env.DATABASE_URL || '');
 if (process.env.NODE_ENV !== 'test' || !db.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a') || db.pathname !== '/delicrunch_stripe_test_db' || !String(process.env.STRIPE_SECRET_KEY || '').startsWith('sk_test_')) throw Error('TEST isolation required');
 if ((await pool.query('SELECT name FROM stripe_qa_runs WHERE name=$1 AND completed_at IS NOT NULL', ['transfer-capability-v1'])).rows.length) return;
 const stripe = require('./services/stripeConnect').stripe();
 if(accountId!=='acct_1Ul0Dv7BLFPNcp8b') throw Error('Refusing capability update for an unrecognized QA account');
 try {
  const options={apiVersion:'2026-11-18.endive'};
  const params={include:['configuration.recipient','requirements']};
  let account=await stripe.v2.core.accounts.retrieve(accountId,params,options);
  if(account.livemode!==false)throw Error('Refusing LIVE account capability request');
  let capability=account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers;
  if(capability?.requested!==true){
   account=await stripe.v2.core.accounts.update(accountId,{configuration:{recipient:{capabilities:{stripe_balance:{stripe_transfers:{requested:true}}}}},include:['configuration.recipient','requirements']},options);
   capability=account.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers;
  }
  console.log('STRIPE_TEST_TRANSFER capability='+JSON.stringify({requested:capability?.requested??null,status:capability?.status??null,requirements_count:account.requirements?.entries?.length??null}));
 } catch(error) {
  console.error('STRIPE_TEST_TRANSFER capability_request_failed',{code:error.code||null,type:error.type||null,message:error.message});
  return;
 }
 let balance = await stripe.balance.retrieve();
 let available = (balance.available || []).find(x => x.currency === 'mxn')?.amount || 0;
 if (available < 100) {
  try {
   const name='transfer-test-funding-v1';
   const existing=await pool.query('SELECT name FROM stripe_qa_runs WHERE name=$1 AND completed_at IS NOT NULL',[name]);
   if(!existing.rows.length){
    const pi=await stripe.paymentIntents.create({amount:10000,currency:'mxn',payment_method:'pm_card_bypassPendingInternational',confirm:true,payment_method_types:['card'],metadata:{purpose:'isolated_qa_platform_balance'}},{idempotencyKey:'delicrunch-qa-platform-balance-v1'});
    if(pi.livemode!==false||pi.status!=='succeeded'||pi.currency!=='mxn')throw Error('TEST funding was not confirmed');
    await pool.query('INSERT INTO stripe_qa_runs(name,result,completed_at) VALUES($1,$2,now()) ON CONFLICT(name) DO NOTHING',[name,JSON.stringify({paymentIntent:pi.id,amount:pi.amount,currency:pi.currency})]);
    console.log('STRIPE_TEST_TRANSFER synthetic_platform_funding_created=true');
   }
   balance=await stripe.balance.retrieve();
   available=(balance.available||[]).find(x=>x.currency==='mxn')?.amount||0;
  } catch(error) {
   console.error('STRIPE_TEST_TRANSFER synthetic_funding_failed',{code:error.code||null,type:error.type||null,message:error.message});
   return;
  }
 }
 if (available < 100) { console.log('STRIPE_TEST_TRANSFER insufficient_platform_test_balance'); return; }
 try {
  const pending=await pool.query('SELECT result FROM stripe_qa_runs WHERE name=$1',['transfer-capability-v1']);
  let transferId=pending.rows[0]?.result?.transfer;
  if(!transferId){
   const transfer=await stripe.transfers.create({amount:100,currency:'mxn',destination:accountId,metadata:{purpose:'isolated_transfer_capability_test'}},{idempotencyKey:'delicrunch-qa-transfer-capability-v2'});
   transferId=transfer.id;
   await pool.query('INSERT INTO stripe_qa_runs(name,result) VALUES($1,$2) ON CONFLICT(name) DO UPDATE SET result=EXCLUDED.result',['transfer-capability-v1',JSON.stringify({transfer:transferId,reversalPending:true})]);
   console.log('STRIPE_TEST_TRANSFER transfer_created_reversal_pending=true');
  }
  let merchantBalance=await stripe.balance.retrieve({},{stripeAccount:accountId});
  let merchantAvailable=(merchantBalance.available||[]).find(x=>x.currency==='mxn')?.amount||0;
  if(merchantAvailable<100){
   const name='transfer-merchant-funding-v1';
   const funding=await pool.query('SELECT name FROM stripe_qa_runs WHERE name=$1 AND completed_at IS NOT NULL',[name]);
   if(!funding.rows.length){
    const pi=await stripe.paymentIntents.create({amount:10000,currency:'mxn',payment_method:'pm_card_bypassPendingInternational',confirm:true,payment_method_types:['card'],metadata:{purpose:'isolated_qa_merchant_balance'}},{stripeAccount:accountId,idempotencyKey:'delicrunch-qa-merchant-balance-v1'});
    if(pi.livemode!==false||pi.status!=='succeeded'||pi.currency!=='mxn')throw Error('TEST merchant funding was not confirmed');
    await pool.query('INSERT INTO stripe_qa_runs(name,result,completed_at) VALUES($1,$2,now()) ON CONFLICT(name) DO NOTHING',[name,JSON.stringify({paymentIntent:pi.id})]);
    console.log('STRIPE_TEST_TRANSFER synthetic_merchant_funding_created=true');
   }
   merchantBalance=await stripe.balance.retrieve({},{stripeAccount:accountId});
   merchantAvailable=(merchantBalance.available||[]).find(x=>x.currency==='mxn')?.amount||0;
  }
  if(merchantAvailable<100){console.log('STRIPE_TEST_TRANSFER merchant_balance_pending=true');return;}
  const reversed = await stripe.transfers.createReversal(transferId,{amount:100},{idempotencyKey:'delicrunch-qa-transfer-reversal-v2'});
  if (reversed.amount !== 100) throw Error('TEST reversal amount mismatch');
  await pool.query('INSERT INTO stripe_qa_runs(name,result,completed_at) VALUES($1,$2,now()) ON CONFLICT(name) DO UPDATE SET result=EXCLUDED.result,completed_at=now()', ['transfer-capability-v1',JSON.stringify({transfer:transferId,reversal:reversed.id})]);
  console.log('STRIPE_TEST_TRANSFER created_and_reversed=true');
 } catch (error) { console.error('STRIPE_TEST_TRANSFER failed', {code:error.code||null,type:error.type||null,message:error.message}); }
};
