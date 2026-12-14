'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),Stripe=require('stripe');
process.env.STRIPE_SECRET_KEY='sk_test_fixture';process.env.STRIPE_WEBHOOK_SECRET='whsec_fixture';
let locked=false,waiters=[],inflight=0,max=0,stored=null;const seen=new Set();
const pool={query:async(sql,args)=>{if(sql.startsWith('SELECT event_id'))return {rows:seen.has(args[0])?[{}]:[]};if(sql.startsWith('INSERT INTO public.stripe_webhook_events'))seen.add(args[0]);return {rows:[]}},connect:async()=>({query:async(sql,args)=>{if(sql.includes('pg_advisory_xact_lock')){if(locked)await new Promise(r=>waiters.push(r));locked=true;}else if(sql==='COMMIT'||sql==='ROLLBACK'){locked=false;waiters.shift()?.();}else if(sql.includes('SELECT order_id,platform_fee_cents'))return {rows:[{order_id:1,platform_fee_cents:1500}]};else if(sql.includes('INSERT INTO public.stripe_refund_fee_review'))stored=args[4];return {rows:[]}},release(){}})};
const path=require.resolve('../db');require.cache[path]={id:path,filename:path,loaded:true,exports:pool};
const router=require('../routes/checkoutRoutes'),handler=router.stack.find(x=>x.route?.path==='/webhook').route.stack[0].handle;
const stripe=require('../services/stripeConnect').stripe(),sdk=new Stripe('sk_test_fixture');
const charge={id:'ch_1',payment_intent:'pi_1',application_fee:'fee_1',amount:7500,amount_refunded:7500,refunded:true,currency:'mxn',livemode:false,refunds:{has_more:false,data:[{status:'succeeded',amount:7500,currency:'mxn',charge:'ch_1'}]}};
const fee={id:'fee_1',charge:'ch_1',account:'acct_1',amount:1500,amount_refunded:1500,refunded:true,currency:'mxn',livemode:false};
stripe.charges.retrieve=async()=>{inflight++;max=Math.max(max,inflight);await new Promise(r=>setTimeout(r,35));inflight--;return charge};stripe.applicationFees.retrieve=async()=>fee;stripe.refunds.list=async()=>charge.refunds;
async function send(id){const payload=JSON.stringify({id,type:'application_fee.refunded',livemode:false,data:{object:fee}});let status;const res={status(c){status=c;return this},send(){return this},sendStatus(c){status=c;return this}};await handler({rawBody:Buffer.from(payload),headers:{'stripe-signature':sdk.webhooks.generateTestHeaderString({payload,secret:process.env.STRIPE_WEBHOOK_SECRET})}},res);return status}
test('simultaneous signed fee webhooks serialize provider access with advisory-lock simulation',async()=>{assert.deepEqual(await Promise.all([send('evt_a'),send('evt_b')]),[200,200]);assert.equal(max,1);assert.equal(stored,'matched');});
