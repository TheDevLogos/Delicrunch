const router=require('express').Router(),crypto=require('crypto'),pool=require('../db'),protect=require('../middleware/authMiddleware'),handle=require('../middleware/asyncHandler'),split=require('../services/mpSplit');
router.get('/callback',handle(async(req,res)=>{
 res.set({'Cache-Control':'no-store','Referrer-Policy':'no-referrer'});
 if(typeof req.query.state!=='string'||typeof req.query.code!=='string'||req.query.state.length>200||req.query.code.length>2000)return res.status(400).send('La autorización fue cancelada o no es válida. Vuelve a DeliCrunch.');
 const c=await pool.connect();try{await c.query('BEGIN');const r=await c.query('SELECT * FROM mp_oauth_states WHERE state_hash=$1 AND used_at IS NULL AND expires_at>NOW() FOR UPDATE',[split.hash(req.query.state)]);const s=r.rows[0];if(!s){await c.query('ROLLBACK');return res.status(400).send('La autorización venció o ya se utilizó. Vuelve a iniciarla.');}
 const owner=await c.query('SELECT id FROM stores WHERE id=$1 AND user_id=$2 FOR UPDATE',[s.store_id,s.user_id]);if(!owner.rows.length)throw Error('El comercio ya no pertenece al usuario.');
 const d=await split.exchange({grant_type:'authorization_code',code:req.query.code,redirect_uri:split.redirect(),code_verifier:split.open(s.verifier_cipher),test_token:s.sandbox});
 if(Boolean(d.live_mode)===s.sandbox||String(d.user_id)===String(process.env.MP_MARKETPLACE_USER_ID))throw Error('Vincula una cuenta de vendedor distinta al marketplace y del mismo ambiente.');
 await c.query('UPDATE mp_seller_connections SET active=false WHERE store_id=$1 AND sandbox=$2 AND active=true',[s.store_id,s.sandbox]);
 await c.query('INSERT INTO mp_seller_connections(store_id,sandbox,collector_id,access_cipher,refresh_cipher,public_key,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[s.store_id,s.sandbox,String(d.user_id),split.seal(d.access_token),split.seal(d.refresh_token),d.public_key,new Date(Date.now()+Number(d.expires_in)*1000)]);
 await c.query('UPDATE mp_oauth_states SET used_at=NOW() WHERE state_hash=$1',[s.state_hash]);await c.query('COMMIT');
 res.type('html').send('<!doctype html><html lang="es"><meta name="viewport" content="width=device-width"><title>Mercado Pago vinculado</title><h1>Cuenta de cobro vinculada</h1><p>Vuelve a DeliCrunch y actualiza tu perfil de comercio.</p><a href="delicrunch://payment-return">Volver a DeliCrunch</a></html>');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}));
router.use(protect);
async function own(userId){const r=await pool.query('SELECT id,nombre_comercio FROM stores WHERE user_id=$1',[userId]);return r.rows[0];}
router.get('/status',handle(async(req,res)=>{const store=await own(req.user.id);if(!store)return res.json({merchant:false});const r=await pool.query('SELECT collector_id,expires_at FROM mp_seller_connections WHERE store_id=$1 AND sandbox=$2 AND active=true',[store.id,split.sandbox()]);res.json({merchant:true,storeId:store.id,configured:split.oauthReady(),connected:!!r.rows.length,collectorId:r.rows[0]?.collector_id,splitEnabled:split.enabled(),commissionPercent:18,sellerPercent:82,processingPaidBy:'administration'});}));
router.post('/connect',handle(async(req,res)=>{if(!split.oauthReady())return res.status(503).json({msg:'Falta completar OAuth de Mercado Pago en el servidor.'});const store=await own(req.user.id);if(!store)return res.sendStatus(403);
 const state=crypto.randomBytes(32).toString('base64url'),verifier=crypto.randomBytes(48).toString('base64url'),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');
 await pool.query('INSERT INTO mp_oauth_states(state_hash,user_id,store_id,verifier_cipher,sandbox) VALUES($1,$2,$3,$4,$5)',[split.hash(state),req.user.id,store.id,split.seal(verifier),split.sandbox()]);
 const url=new URL('https://auth.mercadopago.com.mx/authorization');for(const [k,v]of Object.entries({client_id:process.env.MP_CLIENT_ID,response_type:'code',platform_id:'mp',redirect_uri:split.redirect(),state,code_challenge:challenge,code_challenge_method:'S256'}))url.searchParams.set(k,v);res.json({url:url.href});
}));
router.post('/disconnect',handle(async(req,res)=>{const store=await own(req.user.id);if(!store)return res.sendStatus(403);await pool.query('UPDATE mp_seller_connections SET active=false WHERE store_id=$1 AND sandbox=$2',[store.id,split.sandbox()]);res.json({ok:true});}));
module.exports=router;
