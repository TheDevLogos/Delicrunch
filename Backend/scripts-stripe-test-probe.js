'use strict';
// Run only within the isolated TEST service, after bootstrap. No payment is created.
const pool=require('./db');
async function probe(){
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated TEST probe');
 const base='http://127.0.0.1:'+String(process.env.PORT||5001);
 let ready=false;
 for(let i=0;i<30;i++){try{if((await fetch(base+'/api/health')).ok){ready=true;break;}}catch(_){}await new Promise(r=>setTimeout(r,1000));}
 if(!ready)throw Error('TEST service health unavailable');
 const unsigned=await fetch(base+'/api/checkout/webhook',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
 if(unsigned.status!==400)throw Error('Unsigned webhook must return 400');
 console.log('STRIPE_TEST_PROBE unsigned_webhook=400');
 await require('./scripts-stripe-test-external-report')();
 // Exercise actual PostgreSQL row locking on the designated synthetic order.
 const first=await pool.connect(),second=await pool.connect();
 try{
  await first.query('BEGIN');await second.query('BEGIN');
  const row=await first.query('SELECT id FROM orders WHERE id=10 AND user_id=900002 AND store_id=900001 FOR UPDATE');
  if(row.rows.length){
   await second.query("SET LOCAL lock_timeout='200ms'");let blocked=false;
   try{await second.query('SELECT id FROM orders WHERE id=10 FOR UPDATE');}catch(e){if(e.code==='55P03')blocked=true;else throw e;}
   if(!blocked)throw Error('TEST concurrent order lock was not enforced');
   console.log('STRIPE_TEST_PG_LOCK competing_transaction_blocked=true');
  }
 }finally{await second.query('ROLLBACK').catch(()=>{});await first.query('ROLLBACK').catch(()=>{});second.release();first.release();}

 await pool.query("INSERT INTO users(id,nombre,email,password_hash,rol) VALUES(900001,'Comercio QA Stripe','delicrunch-qa@example.com','disabled-test-login','comercio') ON CONFLICT(id) DO NOTHING");
 await pool.query("INSERT INTO stores(id,user_id,nombre_comercio,activo,latitud,longitud) VALUES(900001,900001,'DeliCrunch Comercio QA',true,28.191,-105.47) ON CONFLICT(id) DO NOTHING");
 // Temporary isolated merchant access; the supplied password never enters source or logs.
 const qaPassword=process.env.STRIPE_QA_ENABLE_MERCHANT_PASSWORD;
 if(qaPassword){
  if(!/^\d{6}$/.test(qaPassword))throw Error('Invalid QA password format');
  const hash=await require('bcryptjs').hash(qaPassword,12);
  const result=await pool.query("UPDATE users SET password_hash=$1,role_selected_at=COALESCE(role_selected_at,NOW()) WHERE id=900001 AND email='delicrunch-qa@example.com' AND rol='comercio' AND password_hash='disabled-test-login' AND EXISTS (SELECT 1 FROM stores WHERE id=900001 AND user_id=900001)",[hash]);
  console.log('STRIPE_TEST_MERCHANT_ACCESS updated='+result.rowCount);
 }
 // Enable API account creation only in this one probe process; the public service stays disabled.
 process.env.STRIPE_ENABLED='true';
 const connect=require('./services/stripeConnect');
 const account=await connect.createConnectedAccount({id:900001,nombre_comercio:'DeliCrunch Comercio QA'},{email:'delicrunch-qa@example.com'});
 await connect.stripe().accounts.update(account.stripe_account_id,{metadata:{qa_probe:'delicrunch-signed-webhook-test-v1'}});
 console.log('STRIPE_TEST_PROBE connected_account='+account.stripe_account_id+' account_update_requested=true');
 await require('./scripts-stripe-test-active-order')(account.stripe_account_id);
 await require('./scripts-stripe-test-active-pickup')();
 await require('./scripts-stripe-test-dispute')(account.stripe_account_id);
 await require('./scripts-stripe-test-dispute-guard')();
 await require('./scripts-stripe-test-dispute-close')(account.stripe_account_id);
 await require('./scripts-stripe-test-payments')(account.stripe_account_id);
 await require('./scripts-stripe-test-3ds')(account.stripe_account_id);
 await require('./scripts-stripe-test-ui-refunds')(account.stripe_account_id);
 await require('./scripts-stripe-test-transfer')(account.stripe_account_id);
 const current=await connect.stripe().accounts.retrieve(account.stripe_account_id);
 if(!current.details_submitted){
 const onboarding=await connect.stripe().accountLinks.create({
  account:account.stripe_account_id,
  type:'account_onboarding',
  refresh_url:process.env.BACKEND_URL+'/api/health',
  return_url:process.env.BACKEND_URL+'/api/health',
 });
 // Short-lived link for the synthetic QA merchant only, kept in private service logs.
 console.log('STRIPE_TEST_PROBE qa_onboarding_url='+onboarding.url);
 }
 for(let i=0;i<30;i++){
  const result=await pool.query("SELECT event_id,event_type FROM stripe_webhook_events WHERE event_type='account.updated' ORDER BY processed_at DESC LIMIT 1");
  if(result.rows[0]){console.log('STRIPE_TEST_PROBE signed_delivery_persisted='+result.rows[0].event_id);return;}
  await new Promise(r=>setTimeout(r,1000));
 }
 console.log('STRIPE_TEST_PROBE awaiting_stripe_delivery=true');
}
probe().catch(error=>{console.error('STRIPE_TEST_PROBE failed',{message:error.message,code:error.code||null,location:String(error.stack||'').split('\n').find(line=>line.includes('scripts-stripe-test-payments'))||null});process.exitCode=1;}).finally(()=>pool.end());
