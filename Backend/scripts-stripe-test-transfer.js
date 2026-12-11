'use strict';
// Isolated capability check. Never runs outside the synthetic Stripe environment.
module.exports = async function testTransfer(accountId) {
 const pool = require('./db');
 const db = new URL(process.env.DATABASE_URL || '');
 if (process.env.NODE_ENV !== 'test' || !db.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a') || db.pathname !== '/delicrunch_stripe_test_db' || !String(process.env.STRIPE_SECRET_KEY || '').startsWith('sk_test_')) throw Error('TEST isolation required');
 if ((await pool.query('SELECT name FROM stripe_qa_runs WHERE name=$1 AND completed_at IS NOT NULL', ['transfer-capability-v1'])).rows.length) return;
 const stripe = require('./services/stripeConnect').stripe();
 const balance = await stripe.balance.retrieve();
 const available = (balance.available || []).find(x => x.currency === 'mxn')?.amount || 0;
 if (available < 100) { console.log('STRIPE_TEST_TRANSFER insufficient_platform_test_balance'); return; }
 try {
  const transfer = await stripe.transfers.create({amount:100,currency:'mxn',destination:accountId,metadata:{purpose:'isolated_transfer_capability_test'}},{idempotencyKey:'delicrunch-qa-transfer-capability-v1'});
  const reversed = await stripe.transfers.createReversal(transfer.id,{amount:100},{idempotencyKey:'delicrunch-qa-transfer-reversal-v1'});
  if (reversed.amount !== 100) throw Error('TEST reversal amount mismatch');
  await pool.query('INSERT INTO stripe_qa_runs(name,result,completed_at) VALUES($1,$2,now()) ON CONFLICT(name) DO UPDATE SET result=EXCLUDED.result,completed_at=now()', ['transfer-capability-v1',JSON.stringify({transfer:transfer.id,reversal:reversed.id})]);
  console.log('STRIPE_TEST_TRANSFER created_and_reversed=true');
 } catch (error) { console.error('STRIPE_TEST_TRANSFER failed', {code:error.code||null,type:error.type||null,message:error.message}); }
};
