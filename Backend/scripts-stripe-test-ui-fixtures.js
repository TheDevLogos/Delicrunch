'use strict';
// Synthetic fixtures only. Passwords come from private TEST environment variables.
module.exports=async function seed(pool){
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_'))throw Error('Refusing non-isolated UI fixtures');
 await pool.query(`
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS avatar_icon_id text;
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS location_latitude double precision;
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS location_longitude double precision;
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS coverage_code text;
 ALTER TABLE profiles ADD COLUMN IF NOT EXISTS coverage_confirmed_at timestamptz;
 ALTER TABLE stores ADD COLUMN IF NOT EXISTS etiquetas text[] DEFAULT '{}';
 `);
 await pool.query(`
 ALTER TABLE checkout_sessions ADD COLUMN IF NOT EXISTS platform_fee numeric;
 ALTER TABLE checkout_sessions ADD COLUMN IF NOT EXISTS processing_fee_quote numeric;
 ALTER TABLE checkout_sessions ADD COLUMN IF NOT EXISTS settlement_difference numeric;
 ALTER TABLE products ADD COLUMN IF NOT EXISTS published_at timestamptz DEFAULT now();
 ALTER TABLE reviews ADD COLUMN IF NOT EXISTS product_id bigint REFERENCES products(id);
 ALTER TABLE reviews ADD COLUMN IF NOT EXISTS visible boolean DEFAULT true;
 ALTER TABLE reviews ADD COLUMN IF NOT EXISTS respuesta_admin text;
 ALTER TABLE reviews ADD COLUMN IF NOT EXISTS respuesta_comercio text;
 ALTER TABLE reviews ADD COLUMN IF NOT EXISTS fecha_respuesta_admin timestamptz;
 ALTER TABLE reviews ADD COLUMN IF NOT EXISTS fecha_respuesta_comercio timestamptz;
 ALTER TABLE reviews ADD COLUMN IF NOT EXISTS moderada boolean DEFAULT false;
 ALTER TABLE coupon_subsidies ADD COLUMN IF NOT EXISTS store_id bigint REFERENCES stores(id);
 ALTER TABLE coupon_subsidies ADD COLUMN IF NOT EXISTS coupon_id bigint;
 ALTER TABLE coupon_subsidies ADD COLUMN IF NOT EXISTS amount numeric DEFAULT 0;
 ALTER TABLE coupon_subsidies ADD COLUMN IF NOT EXISTS merchant_due numeric DEFAULT 0;
 ALTER TABLE coupon_subsidies ADD COLUMN IF NOT EXISTS paid_amount numeric DEFAULT 0;
 ALTER TABLE coupon_subsidies ADD COLUMN IF NOT EXISTS state text DEFAULT 'reserved';
 ALTER TABLE coupon_subsidies ADD COLUMN IF NOT EXISTS created_at timestamptz DEFAULT now();
 ALTER TABLE coupon_subsidies ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
 CREATE TABLE IF NOT EXISTS stripe_qa_schema_migrations(name text PRIMARY KEY,applied_at timestamptz DEFAULT now());
 `);
 const fs=require('fs'),path=require('path');
 const migrations=[
  'Backend/db/migrations/gamification_migration.sql',
  'Backend/db/migrations/order_request_idempotency.sql',
  'Backend/db/migrations/add_images_to_reviews.sql',
  'Backend/db/migrations/20261203_admin_promotions.sql',
  'Backend/db/migrations/push_notifications_20261030.sql',
  'Backend/db/migrations/20261123_business_visits.sql',
  'Backend/db/migrations/operational_notifications.sql',
  'Backend/db/migrations/20261202_profiles_checkout.sql',
  'Backend/db/migrations/closed_testing_pickup_rewards.sql',
  ...fs.readdirSync(path.join(__dirname,'../supabase/migrations')).filter(n=>n.endsWith('.sql')&&!/marketing_durable_dispatch|marketing_location_retention/.test(n)).sort().map(n=>'supabase/migrations/'+n),
 ];
 for(const name of migrations){
  if((await pool.query('SELECT name FROM stripe_qa_schema_migrations WHERE name=$1',[name])).rows.length)continue;
  const sql=fs.readFileSync(path.join(__dirname,'..',name),'utf8').replace(/^(REVOKE|GRANT) .*;$/gm,'').replace(/CREATE OR REPLACE FUNCTION public\.dc_dispatch_due_marketing\(\)[\s\S]*?END \$\$;/g,'');
  try{await pool.query(sql);}catch(error){throw new Error(name+': '+error.message);}
  await pool.query('INSERT INTO stripe_qa_schema_migrations(name) VALUES($1)',[name]);
 }
 const bcrypt=require('bcryptjs');
 for(const [id,role,email,key] of [[900001,'comercio','delicrunch-qa@example.com','STRIPE_QA_MERCHANT_PASSWORD'],[900002,'comprador','qa-900002@example.com','STRIPE_QA_BUYER_PASSWORD']]){
  const password=process.env[key];
  if(!password||password.length<24)continue;
  const hash=await bcrypt.hash(password,12);
  await pool.query("INSERT INTO users(id,nombre,email,password_hash,rol,role_selected_at) VALUES($1,'DeliCrunch QA TEST',$2,$3,$4,now()) ON CONFLICT(id) DO UPDATE SET password_hash=$3,role_selected_at=now() WHERE users.email=$2",[id,email,hash,role]);
  await pool.query("INSERT INTO profiles(user_id,ciudad,avatar_icon_id,onboarding_completed_at,location_latitude,location_longitude,coverage_code,coverage_confirmed_at) VALUES($1,'Delicias','deli_chef',now(),28.191,-105.47,'08021',now()) ON CONFLICT(user_id) DO UPDATE SET onboarding_completed_at=now(),location_latitude=28.191,location_longitude=-105.47,coverage_code='08021',coverage_confirmed_at=now()",[id]);
 }
 await pool.query("INSERT INTO stores(id,user_id,nombre_comercio,activo,latitud,longitud,direccion) VALUES(900001,900001,'DeliCrunch Comercio QA TEST',true,28.191,-105.47,'Ubicación sintética de prueba') ON CONFLICT(id) DO UPDATE SET latitud=28.191,longitud=-105.47 WHERE stores.user_id=900001");
 await pool.query("INSERT INTO products(id,store_id,nombre,descripcion,precio_original,precio_descuento,cantidad_disponible,activo,categoria,producto_listo,hora_recogida_inicio,hora_recogida_fin,published_at) VALUES(900001,900001,'DeliPack QA TEST','Producto ficticio para validar pagos. No disponible para venta real.',150,75,20,true,'Panaderia',true,'00:00','23:59',now()) ON CONFLICT(id) DO NOTHING");
 await pool.query("INSERT INTO user_coupons(user_id,code,name,type,value,category,min_purchase,max_discount,expires_at,funded_by) SELECT 900002,'QA-TEST-ADMIN-50','Cupón QA TEST $50','fixed',50,'ALL',0,50,now()+interval '30 days','admin' WHERE EXISTS(SELECT 1 FROM users WHERE id=900002 AND email='qa-900002@example.com') AND NOT EXISTS(SELECT 1 FROM user_coupons WHERE user_id=900002 AND code='QA-TEST-ADMIN-50')");
 // Repair only the known synthetic, fully reversed record; preserve the reason in its snapshot.
 const legacy=await pool.query(`UPDATE coupon_subsidies x SET reconciliation_state='review',pricing_snapshot=COALESCE(x.pricing_snapshot,'{}'::jsonb)||jsonb_build_object('qa_reconciliation_correction','legacy_verified_without_balance_evidence'),updated_at=now() FROM orders o WHERE x.order_id=o.id AND o.id=10 AND o.user_id=900002 AND o.store_id=900001 AND o.dc_payment_state='refunded' AND x.state='reversed' AND x.paid_amount=0 AND x.reconciliation_state='verified' RETURNING x.order_id`);
 if(legacy.rows.length) console.log('STRIPE_TEST_LEGACY_LABEL corrected_to_review=true');
 const verification=await pool.query(`SELECT p.cantidad_disponible AS stock,o.dc_payment_state,s.state AS subsidy_state,s.merchant_due,s.paid_amount,s.reconciliation_state FROM orders o JOIN products p ON p.id=900001 LEFT JOIN coupon_subsidies s ON s.order_id=o.id WHERE o.id=10 AND o.user_id=900002 AND o.store_id=900001`);
 if(verification.rows.length) {
  console.log('STRIPE_TEST_ORDER10_AUDIT '+JSON.stringify(verification.rows[0]));
  const historical=await pool.query("SELECT x.state,x.reconciliation_state,o.dc_payment_state,count(*)::int AS orders,COALESCE(sum(x.paid_amount),0) AS paid FROM coupon_subsidies x JOIN orders o ON o.id=x.order_id WHERE o.metodo_pago='stripe' GROUP BY x.state,x.reconciliation_state,o.dc_payment_state ORDER BY x.state,x.reconciliation_state,o.dc_payment_state");
  console.log('STRIPE_TEST_HISTORY_AUDIT '+JSON.stringify(historical.rows));
  // Read-only evidence for the designated synthetic order, within the isolated TEST process.
  try {
   const ref=(await pool.query("SELECT cs.stripe_account_id,cs.stripe_payment_intent_id FROM checkout_sessions cs JOIN orders o ON o.id=cs.order_id WHERE o.id=10 AND o.user_id=900002 AND o.store_id=900001")).rows[0];
   if(ref?.stripe_account_id && ref?.stripe_payment_intent_id){
    const stripe=new (require('stripe'))(process.env.STRIPE_SECRET_KEY,{apiVersion:process.env.STRIPE_API_VERSION||'2026-09-30.endive'});
    const pi=await stripe.paymentIntents.retrieve(ref.stripe_payment_intent_id,{expand:['latest_charge.balance_transaction']},{stripeAccount:ref.stripe_account_id});
    const ch=pi.latest_charge,bt=ch?.balance_transaction;
    const feeId=typeof ch?.application_fee==='string'?ch.application_fee:ch?.application_fee?.id;
    const applicationFee=feeId?await stripe.applicationFees.retrieve(feeId,{expand:['balance_transaction']}):null;
    console.log('STRIPE_TEST_PLATFORM_FEE_AUDIT '+JSON.stringify({fee_present:!!applicationFee,fee_amount:applicationFee?.amount,fee_refunded:applicationFee?.amount_refunded,currency:applicationFee?.currency,balance_object:applicationFee?.balance_transaction?.object,balance_amount:applicationFee?.balance_transaction?.amount,balance_fee:applicationFee?.balance_transaction?.fee,balance_net:applicationFee?.balance_transaction?.net,balance_status:applicationFee?.balance_transaction?.status}));
    console.log('STRIPE_TEST_BALANCE_AUDIT '+JSON.stringify({payment_status:pi.status,currency:pi.currency,amount:pi.amount,fee_expected:pi.application_fee_amount,charge_status:ch?.status,charge_refunded:ch?.refunded,amount_refunded:ch?.amount_refunded,balance_object:typeof bt==='object'?bt.object:null,balance_amount:bt?.amount,balance_fee:bt?.fee,balance_net:bt?.net,balance_status:bt?.status,fee_details:bt?.fee_details?.map(x=>({type:x.type,amount:x.amount,currency:x.currency})),application_fee_present:!!ch?.application_fee}));
   }
  } catch(e) { console.log('STRIPE_TEST_BALANCE_AUDIT_UNAVAILABLE '+JSON.stringify({type:e.type||'unknown',code:e.code||null})); }
 }
 const uiAudit=await pool.query(`SELECT o.estado,o.dc_payment_state,x.state AS subsidy_state,x.merchant_due,x.paid_amount,x.reconciliation_state,(SELECT count(*)::int FROM stripe_external_transfer_reports r WHERE r.order_id=o.id AND r.reference='QA-UI-SIMULADO-DC11' AND r.amount=1) AS simulated_reports FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id WHERE o.id=11 AND o.user_id=900002 AND o.store_id=900001`);
 if(uiAudit.rows.length)console.log('STRIPE_TEST_ORDER11_UI_AUDIT '+JSON.stringify(uiAudit.rows[0]));
 const evidence=await pool.query(`SELECT count(*)::int AS total,count(*) FILTER (WHERE invalidated_at IS NOT NULL AND invalidation_reason='refund')::int AS invalidated_by_refund FROM stripe_reconciliation_evidence e JOIN orders o ON o.id=e.order_id WHERE o.id=11 AND o.user_id=900002 AND o.store_id=900001`);
 console.log('STRIPE_TEST_ORDER11_EVIDENCE_AUDIT '+JSON.stringify(evidence.rows[0]));
 console.log('STRIPE_TEST_UI synthetic_fixtures_ready=true');
};
