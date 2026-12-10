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
 const bcrypt=require('bcryptjs');
 for(const [id,role,email,key] of [[900001,'comercio','delicrunch-qa@example.com','STRIPE_QA_MERCHANT_PASSWORD'],[900002,'comprador','qa-900002@example.com','STRIPE_QA_BUYER_PASSWORD']]){
  const password=process.env[key];
  if(!password||password.length<24)continue;
  const hash=await bcrypt.hash(password,12);
  await pool.query("INSERT INTO users(id,nombre,email,password_hash,rol,role_selected_at) VALUES($1,'DeliCrunch QA TEST',$2,$3,$4,now()) ON CONFLICT(id) DO UPDATE SET password_hash=$3,role_selected_at=now() WHERE users.email=$2",[id,email,hash,role]);
  await pool.query("INSERT INTO profiles(user_id,ciudad,avatar_icon_id,onboarding_completed_at,location_latitude,location_longitude,coverage_code,coverage_confirmed_at) VALUES($1,'Delicias','deli_chef',now(),28.191,-105.47,'08021',now()) ON CONFLICT(user_id) DO UPDATE SET onboarding_completed_at=now(),location_latitude=28.191,location_longitude=-105.47,coverage_code='08021',coverage_confirmed_at=now()",[id]);
 }
 await pool.query("INSERT INTO stores(id,user_id,nombre_comercio,activo,latitud,longitud,direccion) VALUES(900001,900001,'DeliCrunch Comercio QA TEST',true,28.191,-105.47,'Ubicación sintética de prueba') ON CONFLICT(id) DO UPDATE SET latitud=28.191,longitud=-105.47 WHERE stores.user_id=900001");
 console.log('STRIPE_TEST_UI synthetic_fixtures_ready=true');
};
