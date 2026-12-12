'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
Object.assign(process.env,{STRIPE_ENABLED:'true',STRIPE_SECRET_KEY:'sk_test_fixture',STRIPE_PUBLISHABLE_KEY:'pk_test_fixture',STRIPE_WEBHOOK_SECRET:'whsec_fixture'});
const calls=[];
const path=require.resolve('../db');
require.cache[path]={id:path,filename:path,loaded:true,exports:{query:async(sql,args)=>{if(sql.includes('stripe_connected_accounts'))return {rows:[{stripe_account_id:'acct_'+args[0],active:true,charges_enabled:true,payouts_enabled:true,details_submitted:true,livemode:false}]};if(sql.includes('stripe_customer_links'))return {rows:args[0]===2?[{customer_id:'cus_2'}]:[]};return {rows:[]};}}};
const connect=require('../services/stripeConnect'),sdk=connect.stripe();
sdk.paymentMethods.list=async(p,o)=>{calls.push(['list',p,o]);return {data:[{id:'pm_owned',card:{brand:'visa',last4:'4242',exp_month:12,exp_year:2034},billing_details:{email:'private@example.com'}}]};};
sdk.paymentMethods.retrieve=async(id,p,o)=>{assert.deepEqual(p,{});assert.equal(o.stripeAccount,'acct_3');calls.push(['retrieve',id,p,o]);return {id,customer:id==='pm_owned'?'cus_2':'cus_other'};};
sdk.paymentMethods.detach=async(...args)=>{calls.push(['detach',...args]);return {id:args[0]};};
const router=require('../routes/checkoutRoutes');
async function invoke(path,method,req){let code=200,payload;const res={status(n){code=n;return this;},json(p){payload=p;return this;},sendStatus(n){code=n;return this;}};const route=router.stack.find(l=>l.route?.path===path&&l.route.methods[method]).route;await route.stack.at(-1).handle(req,res,e=>{throw e;});return {code,payload};}
test.beforeEach(()=>{calls.length=0;});
test('saved card listing is scoped to buyer and connected merchant and exposes only display fields',async()=>{const r=await invoke('/cards','get',{query:{storeId:'3'},user:{id:2}});assert.equal(r.payload.cards[0].last4,'4242');assert.equal(r.payload.cards[0].billing_details,undefined);assert.equal(calls[0][1].customer,'cus_2');assert.equal(calls[0][2].stripeAccount,'acct_3');});
test('a buyer without a customer link cannot list another buyers cards',async()=>{const r=await invoke('/cards','get',{query:{storeId:'3'},user:{id:9}});assert.deepEqual(r.payload.cards,[]);assert.equal(calls.length,0);});
test('changing stores changes the Stripe account used for card listing',async()=>{await invoke('/cards','get',{query:{storeId:'8'},user:{id:2}});assert.equal(calls[0][2].stripeAccount,'acct_8');});
test('deleting another buyers card returns 404 without detaching it',async()=>{const r=await invoke('/cards/:id','delete',{query:{storeId:'3'},params:{id:'pm_foreign'},user:{id:2}});assert.equal(r.code,404);assert.equal(calls.filter(c=>c[0]==='detach').length,0);});
test('deleting an owned card detaches it only on the selected connected merchant',async()=>{const r=await invoke('/cards/:id','delete',{query:{storeId:'3'},params:{id:'pm_owned'},user:{id:2}});assert.equal(r.payload.ok,true);const call=calls.find(c=>c[0]==='detach');assert.equal(call[3].stripeAccount,'acct_3');});
