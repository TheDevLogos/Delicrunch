const test=require('node:test'),assert=require('node:assert/strict'),express=require('express'),crypto=require('crypto');
let query,remoteCalls=0,remote=async()=>({});const db=require.resolve('../db');const client={query:(...a)=>query(...a),release(){}};require.cache[db]={id:db,filename:db,loaded:true,exports:{query:(...a)=>query(...a),connect:async()=>client}};
const auth=require.resolve('../middleware/authMiddleware');require.cache[auth]={id:auth,filename:auth,loaded:true,exports:(req,res,next)=>{if(!req.headers['x-test-user'])return res.sendStatus(401);req.user={id:req.headers['x-test-user']};next();}};
const provider=require.resolve('../domain/mercadoPago');require.cache[provider]={id:provider,filename:provider,loaded:true,exports:{mp:async(...args)=>{remoteCalls++;return remote(...args)},validSignature:()=>false,matchingPayment:()=>true}};
const app=express();app.use(express.json());app.use('/api/checkout',require('../routes/checkoutRoutes'));app.use((e,req,res,next)=>res.status(500).json({msg:e.message}));let server,base;
test.before(async()=>{Object.assign(process.env,{MP_ENABLED:'true',MP_CARD_VAULT_ENABLED:'true',MP_ACCESS_TOKEN:'test',MP_COLLECTOR_ID:'99',MP_WEBHOOK_SECRET:'test',PUBLIC_API_ORIGIN:'https://example.test',MP_PUBLIC_KEY:'test'});server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));base=`http://127.0.0.1:${server.address().port}/api/checkout`;});test.after(()=>server.close());
test.beforeEach(()=>{remoteCalls=0;remote=async()=>({});query=async()=>({rows:[]});});
const post=(url,body={})=>fetch(base+url,{method:'POST',headers:{'x-test-user':'42','content-type':'application/json'},body:JSON.stringify(body)});
test('cards and preferences require authenticated account',async()=>{assert.equal((await fetch(base+'/cards')).status,401);assert.equal((await fetch(base+'/orders/1/preference',{method:'POST'})).status,401);});
test('another account cannot pay a reservation',async()=>{query=async(sql,args)=>{if(sql.includes('SELECT o.*'))assert.deepEqual(args,['7','42']);return {rows:[]};};assert.equal((await post('/orders/7/preference')).status,409);assert.equal(remoteCalls,0);});
test('retry returns existing checkout URL without creating a second preference',async()=>{query=async sql=>({rows:sql.includes('SELECT o.*')?[{id:'7',metodo_pago:'mercadopago',dc_payment_state:'pending',estado:'pendiente'}]:sql.includes('SELECT * FROM checkout_sessions')?[{expires_at:new Date(Date.now()+60000),payment_channel:'pro',checkout_url:'https://www.mercadopago.com.mx/checkout/test'}]:[]});const r=await post('/orders/7/preference');assert.equal(r.status,200);assert.match((await r.json()).url,/mercadopago/);assert.equal(remoteCalls,0);});
test('card and Pro channels cannot charge the same reservation',async()=>{query=async sql=>({rows:sql.includes('SELECT o.*')?[{id:7,metodo_pago:'mercadopago',dc_payment_state:'pending',estado:'pendiente'}]:sql.includes('SELECT * FROM checkout_sessions')?[{expires_at:new Date(Date.now()+60000),payment_channel:'card',payment_id:'already-started'}]:[]});assert.equal((await post('/orders/7/preference')).status,409);assert.equal(remoteCalls,0);});
test('expired card session cannot access a customer or tokenize a payment',async()=>{assert.equal((await fetch(base+'/vault',{headers:{'x-card-session':'a'.repeat(64)}})).status,401);assert.equal(remoteCalls,0);});
test('unsigned webhook is rejected before any provider request',async()=>{assert.equal((await post('/webhook')).status,401);assert.equal(remoteCalls,0);});

test('unsubmitted card form can switch to Pro and old card sessions are revoked',async()=>{
 let revoked=false;query=async sql=>{if(sql.includes('UPDATE card_form_sessions'))revoked=true;return {rows:sql.includes('SELECT o.*')?[{id:7,user_id:42,email:'buyer@example.test',total:50,metodo_pago:'mercadopago',dc_payment_state:'pending',estado:'pendiente'}]:sql.includes('SELECT * FROM checkout_sessions')?[{external_reference:'order7',expires_at:new Date(Date.now()+60000),payment_channel:'card',payment_id:null}]:[]}};
 remote=async()=>({id:'pref7',init_point:'https://www.mercadopago.com.mx/checkout/test'});const r=await post('/orders/7/preference');assert.equal(r.status,200);assert.equal(revoked,true);assert.equal(remoteCalls,1);
});
test('account check reports recipient mismatch without disclosing credentials',async()=>{remote=async()=>({id:88});const r=await fetch(base+'/account',{headers:{'x-test-user':'42'}});assert.equal(r.status,200);const data=await r.json();assert.equal(data.verified,false);assert.equal(data.access_token,undefined);});
const vaultRequest=(method='GET',body)=>fetch(base+'/vault',{method,headers:{'x-card-session':'a'.repeat(64),'content-type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
test('customer permission rejection does not block the one-time payment form',async()=>{
 query=async sql=>({rows:sql.includes('FROM card_form_sessions')?[{user_id:42,order_id:7}]:sql.includes('SELECT p.')?[{customer_id:null,email:'buyer@example.test'}]:sql.includes('SELECT total')?[{total:50}]:sql.includes('SELECT email')?[{email:'buyer@example.test'}]:[]});
 remote=async path=>{if(path.includes('/search'))return {results:[]};throw Object.assign(Error('Forbidden'),{providerStatus:403});};
 const r=await vaultRequest();assert.equal(r.status,200);const d=await r.json();assert.equal(d.pay,true);assert.equal(d.saveAvailable,false);assert.deepEqual(d.cards,[]);assert.equal(d.amount,50);
});
test('new-card payment does not create customer and uses server reservation total and owner',async()=>{
 const order={id:7,user_id:42,email:'buyer@example.test',total:50,external_reference:'order7',payment_channel:'card',estado:'pendiente',dc_payment_state:'pending',expires_at:new Date(Date.now()+60000)};
 query=async(sql,args)=>{if(sql.includes('FROM card_form_sessions'))return {rows:[{user_id:42,order_id:7}]};if(sql.includes('FOR UPDATE OF o')&&!sql.includes('cs.')){assert.deepEqual(args,[7,42]);return {rows:[order]};}return {rows:sql.includes('cs.external_reference')?[order]:[]};};
 remote=async(path,opts)=>{assert.equal(path,'/v1/payments');assert.equal(opts.body.transaction_amount,50);assert.equal(opts.body.payer.email,'buyer@example.test');assert.equal(opts.body.payer.type,undefined);assert.equal(opts.body.installments,1);return {id:'123',status:'approved',external_reference:'order7',transaction_amount:50};};
 const r=await vaultRequest('POST',{action:'pay-new',token:'valid-token',paymentMethodId:'visa',issuerId:'123',amount:1});assert.equal(r.status,200);assert.equal(remoteCalls,1);
});
test('invalid new-card method is rejected before charging or creating customer',async()=>{
 query=async sql=>({rows:sql.includes('FROM card_form_sessions')?[{user_id:42,order_id:7}]:[]});
 assert.equal((await vaultRequest('POST',{action:'pay-new',token:'valid-token',paymentMethodId:'invalid/method'})).status,400);assert.equal(remoteCalls,0);
});
