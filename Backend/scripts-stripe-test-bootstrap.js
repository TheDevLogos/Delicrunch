'use strict';
// Isolated integration fixture. Never run against production or with live Stripe keys.
const fs=require('fs');
const path=require('path');
const {Pool}=require('pg');
async function bootstrap(){
 const url=new URL(process.env.DATABASE_URL||'');
 if(process.env.NODE_ENV!=='test'||!url.hostname.startsWith('dpg-dcd3a6p42hec738vbl3g-a')||url.pathname!=='/delicrunch_stripe_test_db'||!String(process.env.STRIPE_SECRET_KEY||'').startsWith('sk_test_')) throw new Error('Refusing to initialize a non-isolated Stripe TEST database');
 const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:{rejectUnauthorized:false},max:1});
 try{
  await pool.query(fs.readFileSync(path.join(__dirname,'db/schema.sql'),'utf8'));
  await pool.query(`
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS dc_payment_state text NOT NULL DEFAULT 'pending';
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS admin_coupon_funding numeric NOT NULL DEFAULT 0;
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_id bigint;
   ALTER TABLE orders ADD COLUMN IF NOT EXISTS coupon_discount numeric NOT NULL DEFAULT 0;
   ALTER TABLE notifications ADD COLUMN IF NOT EXISTS event_key text;
   CREATE UNIQUE INDEX IF NOT EXISTS stripe_test_notice_event ON notifications(user_id,event_key);
   CREATE TABLE IF NOT EXISTS checkout_sessions(order_id bigint PRIMARY KEY REFERENCES orders(id),user_id bigint NOT NULL REFERENCES users(id),external_reference text NOT NULL UNIQUE,expires_at timestamptz NOT NULL,state text NOT NULL DEFAULT 'pending',payment_id text UNIQUE,payment_channel text,updated_at timestamptz DEFAULT now());
   CREATE TABLE IF NOT EXISTS checkout_payment_events(payment_id text PRIMARY KEY,order_id bigint NOT NULL REFERENCES orders(id),amount numeric NOT NULL,state text NOT NULL,received_at timestamptz DEFAULT now());
   CREATE TABLE IF NOT EXISTS coupon_subsidies(order_id bigint PRIMARY KEY REFERENCES orders(id));
  `);
  const migration=fs.readFileSync(path.join(__dirname,'db/migrations/20261209_stripe_connect_direct.sql'),'utf8');
  // Render uses the database owner; Supabase-specific NOLOGIN roles do not exist here.
  await pool.query(migration.replace(/^(REVOKE|GRANT) .*;$/gm,''));
  const evidenceMigration=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261212193004_stripe_reconciliation_evidence.sql'),'utf8');
  await pool.query(evidenceMigration.replace(/^(REVOKE|GRANT) .*;$/gm,''));
  const disputeMigration=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261212192952_stripe_dispute_guard.sql'),'utf8');
  await pool.query(disputeMigration.replace(/^(REVOKE|GRANT) .*;$/gm,''));
  const auditMigration=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261212192947_stripe_dispute_audit.sql'),'utf8');
  await pool.query(auditMigration.replace(/^(REVOKE|GRANT) .*;$/gm,''));
  const reviewMigration=fs.readFileSync(path.join(__dirname,'../supabase/migrations/20261212192958_stripe_dispute_reviews.sql'),'utf8');
  await pool.query(reviewMigration.replace(/^(REVOKE|GRANT) .*;$/gm,''));
  for (const name of ['20261213_product_request_idempotency.sql','20261213_refund_fee_review.sql']) {
   await pool.query(fs.readFileSync(path.join(__dirname,'db/migrations',name),'utf8'));
  }
  await require('./scripts-stripe-test-ui-fixtures')(pool);
  console.log('Stripe TEST fixture initialized on isolated database; production untouched.');
 }finally{await pool.end();}
}
module.exports=bootstrap;
if(require.main===module)bootstrap().catch(e=>{console.error('TEST bootstrap failed:',e.message);process.exitCode=1;});
