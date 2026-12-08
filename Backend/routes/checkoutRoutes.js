const router=require('express').Router();
const crypto=require('crypto');const pool=require('../db');const protect=require('../middleware/authMiddleware');const handle=require('../middleware/asyncHandler');
const {mp,validSignature,matchingPayment}=require('../domain/mercadoPago');
function configured(){return process.env.MP_ENABLED==='true'&&process.env.MP_ACCESS_TOKEN&&process.env.MP_COLLECTOR_ID&&process.env.MP_WEBHOOK_SECRET&&/^https:\/\//.test(process.env.PUBLIC_API_ORIGIN||'');}
const {ensureCustomer,customerColumn,payerEmail}=require('../domain/mpCustomer');
const split=require('../services/mpSplit');
const {cardPermission}=require('../domain/mpPermissions');
const origin=()=>process.env.PUBLIC_API_ORIGIN.replace(/\/$/,'');
router.get('/capabilities',protect,handle(async(req,res)=>{
 let available=Boolean(configured()),reason,connectionId;
 if(split.enabled()){try{if(!req.query.storeId)throw Error('Selecciona un pack para consultar los pagos del comercio.');const conn=await split.forStore(req.query.storeId);connectionId=conn.id;if(Number(req.query.discount)>0)split.promotionQuote(Number(req.query.gross),Number(req.query.discount),conn.collector_id);else split.quote(Number(req.query.total)||100,conn.collector_id);}catch(e){available=false;reason=e.message;}}
 const cardPayments=Boolean(available&&process.env.MP_PUBLIC_KEY);
 const permission=cardPayments?await cardPermission(await split.clientFor(connectionId),connectionId||'platform'):{available:false};
 res.json({checkoutPro:available,cardPayments,savedCards:permission.available,cardReason:permission.reason,currency:'MXN',sandbox:process.env.MP_SANDBOX==='true',split:split.enabled(),reason});
}));
router.get('/sellers',protect,handle(async(req,res)=>{const r=split.enabled()?await pool.query('SELECT s.id,s.nombre_comercio FROM stores s JOIN mp_seller_connections c ON c.store_id=s.id WHERE c.active=true AND c.sandbox=$1 ORDER BY s.nombre_comercio',[split.sandbox()]):{rows:[]};res.json({split:split.enabled(),stores:r.rows});}));

async function reconcile(payment){
 const c=await pool.connect();try{await c.query('BEGIN');
 const r=await c.query(`SELECT o.*,cs.external_reference,cs.state AS session_state,cs.payment_id AS session_payment_id,cs.seller_connection_id,cs.collector_id,cs.platform_fee,cs.seller_net_target FROM orders o JOIN checkout_sessions cs ON cs.order_id=o.id WHERE cs.external_reference=$1 FOR UPDATE OF o,cs`,[payment.external_reference]);
 const o=r.rows[0];if(!o||!matchingPayment(o,o,payment))throw Error('El pago no coincide con la reserva.');
 await c.query(`INSERT INTO checkout_payment_events(payment_id,order_id,amount,state) VALUES($1,$2,$3,$4) ON CONFLICT(payment_id) DO UPDATE SET state=EXCLUDED.state`,[String(payment.id),o.id,payment.transaction_amount,payment.status]);
 if(payment.status==='approved'&&o.session_payment_id&&o.session_payment_id!==String(payment.id)){
 await c.query("UPDATE checkout_payment_events SET state='duplicate_refund_required' WHERE payment_id=$1",[String(payment.id)]);
 await c.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key) SELECT id,'pago','Revisar pago duplicado','Un pago adicional requiere revisión y reembolso. No vuelvas a cobrar al cliente.',jsonb_build_object('type','admin_order','orderId',$1::bigint),'duplicate-payment:'||$2::text FROM users WHERE rol='admin' ON CONFLICT(user_id,event_key) DO NOTHING`,[o.id,String(payment.id)]);
 await c.query('COMMIT');return o.id;
 }
 if(payment.status==='approved'&&!['refunded','charged_back'].includes(o.dc_payment_state)){
  // Late payments require reconciliation/refund; never recreate stock or a cancelled order.
  const state=o.estado==='cancelado'?'refund_required':'paid';
  if(state==='refund_required')await c.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key) SELECT id,'pago','Pago recibido después del vencimiento','No recojas el pack; el pago requiere revisión y reembolso.',jsonb_build_object('type',CASE WHEN rol='admin' THEN 'admin_order' ELSE 'buyer_order' END,'orderId',$1::bigint),'late-payment:'||$2::text FROM users WHERE rol='admin' OR id=$3 ON CONFLICT(user_id,event_key) DO NOTHING`,[o.id,String(payment.id),o.user_id]);
  await c.query(`UPDATE checkout_sessions SET state=$2,payment_id=$3,paid_at=CASE WHEN $2='paid' THEN COALESCE(paid_at,$4::timestamptz) ELSE paid_at END,updated_at=NOW() WHERE order_id=$1`,[o.id,state,String(payment.id),Number.isFinite(Date.parse(payment.date_approved))?payment.date_approved:new Date().toISOString()]);
  await c.query(`UPDATE orders SET dc_payment_state=$2,estado=CASE WHEN estado='pendiente' THEN 'confirmado' ELSE estado END,updated_at=NOW() WHERE id=$1`,[o.id,state]);
 }else if(['refunded','charged_back'].includes(payment.status)){
  await c.query('UPDATE orders SET dc_payment_state=$2 WHERE id=$1',[o.id,payment.status]);
  await c.query('UPDATE checkout_sessions SET state=$2,updated_at=NOW() WHERE order_id=$1',[o.id,payment.status]);
 }
 if(o.collector_id&&payment.status==='approved'){
 const net=Number(payment.transaction_details?.net_received_amount);
 if(payment.transaction_details?.net_received_amount!=null&&Number.isFinite(net)){
  let difference=Math.round((Number(o.seller_net_target)-net)*100)/100;
  if(Number(o.admin_coupon_funding)>0){
   const sub=await c.query('SELECT merchant_due,pricing_snapshot FROM coupon_subsidies WHERE order_id=$1',[o.id]),row=sub.rows[0];
   if(!row)throw Error('Falta el registro contable de la promoción.');
   const calc=require('../domain/promotionReconciliation').reconcilePromotion(row,Number(o.seller_net_target),net);
   difference=calc.difference;
   await c.query(`UPDATE coupon_subsidies SET merchant_due=$2,pricing_snapshot=$3::jsonb,mp_net_received=$4,mp_fee_actual=$5,reconciliation_state=$6,updated_at=now() WHERE order_id=$1`,[o.id,calc.due,JSON.stringify(calc.snapshot),net,Math.max(0,Math.round((Number(payment.transaction_amount)-Number(o.platform_fee||0)-net)*100)/100),Math.abs(difference)<=0.01?'verified':'review']);
  }
  await c.query('UPDATE checkout_sessions SET settlement_difference=$2 WHERE order_id=$1',[o.id,difference]);
  if(Math.abs(difference)>0.01)await c.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key) SELECT id,'pago','Revisar reparto de Mercado Pago','El neto recibido por el comercio difiere del cálculo del pedido. Revisa la tarifa antes de liquidar su promoción.',jsonb_build_object('type','admin_order','orderId',$1::bigint),'split-review:'||$1::text FROM users WHERE rol='admin' ON CONFLICT(user_id,event_key) DO NOTHING`,[o.id]);
 }

 }
 await c.query('COMMIT');return o.id;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
router.get('/account',protect,handle(async(req,res)=>{
 const sandbox=process.env.MP_SANDBOX==='true';if(!configured())return res.json({enabled:false,sandbox,verified:false});
 const account=await mp('/users/me');const verified=String(account.id)===String(process.env.MP_COLLECTOR_ID);
 res.json({enabled:true,sandbox,verified,accountCheckout:true,message:verified?'Puedes pagar con tu cuenta de Mercado Pago desde el checkout.':'La cuenta receptora no coincide con la configuración.'});
}));
router.post('/webhook',handle(async(req,res)=>{
 if(!validSignature(req,process.env.MP_WEBHOOK_SECRET))return res.status(401).json({msg:'Firma inválida.'});
 if(req.query.type!=='payment'&&req.body?.type!=='payment')return res.sendStatus(200);
 const id=String(req.query['data.id']||'');if(!/^\d+$/.test(id))return res.sendStatus(400);
 const seller=String(req.body?.user_id||req.query.user_id||'');const conn=seller?await pool.query('SELECT id FROM mp_seller_connections WHERE collector_id=$1 ORDER BY created_at DESC LIMIT 1',[seller]):{rows:[]};const provider=await split.clientFor(conn.rows[0]?.id);await reconcile(await provider(`/v1/payments/${id}`));res.sendStatus(200);
}));
router.get('/return',(req,res)=>res.type('html').send('<!doctype html><html lang="es"><meta name="viewport" content="width=device-width"><title>DeliCrunch</title><body><h1>Vuelve a DeliCrunch</h1><p>Estamos verificando el pago. El estado confirmado aparecerá en Mis pedidos.</p><a href="delicrunch://payment-return">Volver a la app</a></body></html>'));
router.post('/orders/:id/sync',protect,handle(async(req,res)=>{
 if(!configured())return res.status(503).json({msg:'Pagos no disponibles.'});
 const r=await pool.query('SELECT * FROM checkout_sessions WHERE order_id=$1 AND user_id=$2',[req.params.id,req.user.id]);const s=r.rows[0];if(!s)return res.sendStatus(404);
 const provider=await split.clientFor(s.seller_connection_id);
 if(s.payment_id)await reconcile(await provider(`/v1/payments/${encodeURIComponent(s.payment_id)}`));
 else{const found=await provider(`/v1/payments/search?external_reference=${encodeURIComponent(s.external_reference)}`);for(const payment of found.results||[])if(payment.status==='approved')await reconcile(payment);}
 res.json({ok:true});
}));
router.post('/orders/:id/preference',protect,handle(async(req,res)=>{
 if(!configured())return res.status(503).json({msg:'Los pagos en línea aún no están habilitados.'});
 const c=await pool.connect();try{await c.query('BEGIN');
 const {rows}=await c.query(`SELECT o.*,u.email FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=$1 AND o.user_id=$2 FOR UPDATE OF o`,[req.params.id,req.user.id]);const o=rows[0];
 if(!o||o.metodo_pago!=='mercadopago'||o.dc_payment_state!=='pending'||o.estado!=='pendiente')return await rollback(409,'Esta reserva no admite un nuevo pago.');
 const sessions=await c.query('SELECT * FROM checkout_sessions WHERE order_id=$1',[o.id]);let s=sessions.rows[0];
 if(!s||new Date(s.expires_at)<=new Date())return await rollback(409,'La reserva de pago expiró.');
 if(s.payment_channel&&s.payment_channel!=='pro'&&s.payment_id)return await rollback(409,'Esta reserva ya inició el pago con tarjeta.');
 if(s.payment_channel==='card'&&!s.payment_id)await c.query('UPDATE card_form_sessions SET used_at=NOW() WHERE order_id=$1 AND used_at IS NULL',[o.id]);
 if(s.checkout_url){await c.query('COMMIT');return res.json({url:s.checkout_url});}
 const provider=await split.clientFor(s.seller_connection_id);
 const p=await provider('/checkout/preferences',{method:'POST',body:{...(s.seller_connection_id?{...(Number(s.platform_fee)>0?{marketplace_fee:Number(s.platform_fee)}:{}),payment_methods:{installments:1,excluded_payment_types:[{id:'ticket'},{id:'atm'},{id:'bank_transfer'}]}}:{}),items:[{id:String(o.id),title:`Reserva DeliCrunch DC-${o.id}`,quantity:1,currency_id:'MXN',unit_price:Number(o.total)}],payer:{email:payerEmail(o.user_id,o.email)},external_reference:s.external_reference,notification_url:`${origin()}/api/checkout/webhook`,back_urls:{success:`${origin()}/api/checkout/return`,failure:`${origin()}/api/checkout/return`,pending:`${origin()}/api/checkout/return`},auto_return:'approved',expires:true,expiration_date_to:new Date(s.expires_at).toISOString()},key:`preference-${o.id}`});
 const url=process.env.MP_SANDBOX==='true'?p.sandbox_init_point:p.init_point;
 if(!/^https:\/\/([a-z0-9-]+\.)?mercadopago\.(com\.mx|com|com\.ar)\//i.test(url||''))throw Error('Respuesta de checkout inválida.');
 await c.query("UPDATE checkout_sessions SET preference_id=$2,checkout_url=$3,payment_channel='pro' WHERE order_id=$1",[o.id,p.id,url]);await c.query('COMMIT');res.json({url});
 async function rollback(code,msg){await c.query('ROLLBACK');return res.status(code).json({msg});}
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}));
router.post('/card-form',protect,handle(async(req,res)=>{
 if(!configured()||!process.env.MP_PUBLIC_KEY)return res.status(503).json({msg:'Las tarjetas aún no están habilitadas.'});
 const orderId=req.body?.orderId||null;let connectionId=null;
 if(orderId){const q=await pool.query('SELECT seller_connection_id FROM checkout_sessions WHERE order_id=$1 AND user_id=$2',[orderId,req.user.id]);connectionId=q.rows[0]?.seller_connection_id;}
 else if(split.enabled()){if(!req.body?.storeId)return res.status(400).json({msg:'Selecciona el comercio para guardar la tarjeta.'});connectionId=(await split.forStore(req.body.storeId)).id;}
 if(orderId){const c=await pool.connect();try{await c.query('BEGIN');const r=await c.query(`SELECT o.id,s.payment_channel,s.seller_connection_id FROM orders o JOIN checkout_sessions s ON s.order_id=o.id WHERE o.id=$1 AND o.user_id=$2 AND o.estado='pendiente' AND o.dc_payment_state='pending' AND s.expires_at>NOW() FOR UPDATE OF o`,[orderId,req.user.id]);if(!r.rows.length||r.rows[0].payment_channel==='pro'){await c.query('ROLLBACK');return res.status(409).json({msg:'Reserva no disponible para pago con tarjeta; retoma el medio de pago elegido.'});}connectionId=r.rows[0].seller_connection_id||null;await c.query("UPDATE checkout_sessions SET payment_channel='card' WHERE order_id=$1",[orderId]);await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
 const token=crypto.randomBytes(32).toString('hex');await pool.query('INSERT INTO card_form_sessions(token_hash,user_id,order_id,seller_connection_id) VALUES($1,$2,$3,$4)',[digest(token),req.user.id,orderId,connectionId]);
 res.json({url:`${origin()}/api/checkout/card-form#${token}`});
}));
function digest(t){return crypto.createHash('sha256').update(t).digest('hex');}
async function vault(req,res,next){try{if(!configured())return res.status(503).json({msg:'Pago no disponible.'});const t=req.headers['x-card-session'];if(!/^[a-f0-9]{64}$/.test(t||''))return res.sendStatus(401);
 const r=await pool.query('SELECT * FROM card_form_sessions WHERE token_hash=$1 AND expires_at>NOW() AND used_at IS NULL',[digest(t)]);if(!r.rows.length)return res.sendStatus(401);req.cardSession=r.rows[0];next();}catch(e){next(e);}}
async function customer(userId,connectionId){if(!connectionId)return ensureCustomer(pool,mp,userId);const provider=await split.clientFor(connectionId),c=await pool.connect();try{await c.query('BEGIN');await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[userId]);const r=await c.query('SELECT customer_id FROM mp_customer_links WHERE user_id=$1 AND connection_id=$2',[userId,connectionId]);let id=r.rows[0]?.customer_id;
 if(!id){const u=await c.query('SELECT email FROM users WHERE id=$1',[userId]);const email=payerEmail(userId,u.rows[0].email);const found=await provider(`/v1/customers/search?email=${encodeURIComponent(email)}`);id=found.results?.find(x=>x.email===email)?.id;
 if(!id)id=(await provider('/v1/customers',{method:'POST',body:{email},key:`seller-customer-${connectionId}-${userId}`})).id;if(!id)throw Error('No se pudo crear el cliente del comercio.');await c.query('INSERT INTO mp_customer_links(user_id,connection_id,customer_id) VALUES($1,$2,$3)',[userId,connectionId,id]);}await c.query('COMMIT');return id;}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function cardContext(req){if(!split.enabled())return {provider:mp};if(!req.query.storeId)throw Object.assign(Error('Selecciona un comercio.'),{statusCode:400});const conn=await split.forStore(req.query.storeId);return {connectionId:conn.id,provider:await split.clientFor(conn.id)};}

const masked=cards=>cards.map(c=>({id:c.id,last_four_digits:c.last_four_digits,expiration_month:c.expiration_month,expiration_year:c.expiration_year,payment_method:c.payment_method}));
router.get('/cards',protect,handle(async(req,res)=>{if(!configured()||!process.env.MP_PUBLIC_KEY)return res.json({cards:[],enabled:false});
 if(split.enabled()&&!req.query.storeId)return res.json({cards:[],enabled:false,selectStore:true});
 const context=await cardContext(req);const permission=await cardPermission(context.provider,context.connectionId||'platform');
 if(!permission.available)return res.json({cards:[],enabled:false,reason:permission.reason});
 if(context.connectionId){const r=await pool.query('SELECT customer_id FROM mp_customer_links WHERE user_id=$1 AND connection_id=$2',[req.user.id,context.connectionId]);const id=r.rows[0]?.customer_id;return res.json({enabled:true,cards:id?masked(await context.provider(`/v1/customers/${encodeURIComponent(id)}/cards`)):[]});}
 const r=await pool.query(`SELECT ${customerColumn()} AS mercadopago_customer_id FROM profiles WHERE user_id=$1`,[req.user.id]);const id=r.rows[0]?.mercadopago_customer_id;res.json({enabled:true,cards:id?masked(await context.provider(`/v1/customers/${encodeURIComponent(id)}/cards`)):[]});}));
router.delete('/cards/:id',protect,handle(async(req,res)=>{const context=await cardContext(req);let id;if(context.connectionId){const r=await pool.query('SELECT customer_id FROM mp_customer_links WHERE user_id=$1 AND connection_id=$2',[req.user.id,context.connectionId]);id=r.rows[0]?.customer_id;}else{const r=await pool.query(`SELECT ${customerColumn()} AS id FROM profiles WHERE user_id=$1`,[req.user.id]);id=r.rows[0]?.id;}if(!id)return res.sendStatus(404);await context.provider(`/v1/customers/${encodeURIComponent(id)}/cards/${encodeURIComponent(req.params.id)}`,{method:'DELETE'});res.json({ok:true});}));
router.get('/vault',vault,handle(async(req,res)=>{
 const provider=await split.clientFor(req.cardSession.seller_connection_id);let cards=[],saveAvailable=true,saveMessage;
 try{const id=await customer(req.cardSession.user_id,req.cardSession.seller_connection_id);cards=masked(await provider(`/v1/customers/${encodeURIComponent(id)}/cards`));}
 catch(e){if(e.providerStatus!==403)throw e;saveAvailable=false;saveMessage='Mercado Pago no permite guardar tarjetas con la cuenta configurada. Puedes pagar esta reserva sin guardarla.';}
 const o=req.cardSession.order_id?await pool.query('SELECT total FROM orders WHERE id=$1 AND user_id=$2',[req.cardSession.order_id,req.cardSession.user_id]):null;
 const u=await pool.query('SELECT email FROM users WHERE id=$1',[req.cardSession.user_id]);
 res.json({publicKey:process.env.MP_PUBLIC_KEY,cards,saveAvailable,saveMessage,amount:o?.rows[0]?.total||'1.00',pay:Boolean(o?.rows.length),email:payerEmail(req.cardSession.user_id,u.rows[0]?.email||''),sandbox:process.env.MP_SANDBOX==='true'});
}));
router.post('/vault',vault,handle(async(req,res)=>{
 const {token,cardId,consent,action,paymentMethodId,issuerId}=req.body||{};
 if(typeof token!=='string'||! /^[a-zA-Z0-9_-]{8,200}$/.test(token))return res.status(400).json({msg:'Token inválido.'});
 const provider=await split.clientFor(req.cardSession.seller_connection_id);
 if(!req.cardSession.order_id||action==='save'){if(process.env.MP_CARD_VAULT_ENABLED!=='true')return res.status(503).json({msg:'Guardar tarjetas está pendiente de autorización y validación con Mercado Pago.'});if(consent!==true)return res.status(400).json({msg:'Autoriza guardar la tarjeta.'});const id=await customer(req.cardSession.user_id,req.cardSession.seller_connection_id);await provider(`/v1/customers/${encodeURIComponent(id)}/cards`,{method:'POST',body:{token},key:`card-${digest(token)}`});if(req.cardSession.order_id)return res.json({saved:true});}
 else{
 if(action==='pay-new'&&(!/^[a-z0-9_-]{1,40}$/i.test(paymentMethodId||'')||(issuerId!==undefined&&!/^\d{1,20}$/.test(String(issuerId)))))return res.status(400).json({msg:'Revisa el medio de pago y el emisor.'});
 let payment;const c=await pool.connect();try{await c.query('BEGIN');const r=await c.query(`SELECT o.*,u.email,s.external_reference,s.expires_at,s.payment_channel,s.seller_connection_id,s.collector_id,s.platform_fee FROM orders o JOIN users u ON u.id=o.user_id JOIN checkout_sessions s ON s.order_id=o.id WHERE o.id=$1 AND o.user_id=$2 FOR UPDATE OF o`,[req.cardSession.order_id,req.cardSession.user_id]);const o=r.rows[0];
 if(!o||o.payment_channel!=='card'||o.estado!=='pendiente'||o.dc_payment_state!=='pending'||new Date(o.expires_at)<=new Date())throw Error('La reserva no admite pago.');
 let method,issuer,payer;
 if(action==='pay-new'){method=paymentMethodId;issuer=issuerId;payer={email:payerEmail(req.cardSession.user_id,o.email)};}
 else{const id=await customer(req.cardSession.user_id,req.cardSession.seller_connection_id);const cards=await provider(`/v1/customers/${encodeURIComponent(id)}/cards`);const card=cards.find(x=>String(x.id)===String(cardId));if(!card)throw Error('Tarjeta no disponible.');method=card.payment_method.id;issuer=card.issuer?.id;payer={type:'customer',id};}
 payment=await provider('/v1/payments',{method:'POST',key:`order-${o.id}-card`,body:{transaction_amount:Number(o.total),...(o.seller_connection_id&&Number(o.platform_fee)>0?{application_fee:Number(o.platform_fee)}:{}),token,description:`Reserva DeliCrunch DC-${o.id}`,installments:1,three_d_secure_mode:'optional',capture:true,binary_mode:false,payment_method_id:method,issuer_id:issuer,payer,external_reference:o.external_reference,notification_url:`${origin()}/api/checkout/webhook`}});
 if(!matchingPayment(o,o,payment))throw Error('La respuesta de pago no coincide.');
 await c.query('UPDATE checkout_sessions SET payment_id=$2 WHERE order_id=$1',[o.id,String(payment.id)]);await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 await reconcile(payment);
 if(payment.status==='pending'&&payment.status_detail==='pending_challenge'){
 const info=payment.three_ds_info;let url;try{url=new URL(info.external_resource_url);}catch(e){throw Error('Desafío bancario inválido.');}
 if(url.protocol!=='https:'||url.username||url.password||typeof info.creq!=='string')throw Error('Desafío bancario inválido.');
 await pool.query('UPDATE card_form_sessions SET used_at=NOW() WHERE token_hash=$1',[req.cardSession.token_hash]);
 return res.json({challenge:{url:url.href,creq:info.creq}});
 }
 if(payment.status==='rejected')return res.status(402).json({msg:'Mercado Pago rechazó el pago. No se confirmó la reserva; espera su vencimiento antes de crear otra.'});
 }
 await pool.query('UPDATE card_form_sessions SET used_at=NOW() WHERE token_hash=$1',[req.cardSession.token_hash]);res.json({ok:true});
}));
router.get('/card-form',(req,res)=>{res.set({'Content-Type':'text/html','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self' https://sdk.mercadopago.com; frame-src https:; form-action https:; connect-src 'self' https://*.mercadopago.com https://*.mercadolibre.com; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:"});res.sendFile(require('path').join(__dirname,'../public/card-form.html'));});
router.get('/card-form.js',(req,res)=>res.sendFile(require('path').join(__dirname,'../public/card-form.js')));
module.exports=router;module.exports.reconcile=reconcile;
