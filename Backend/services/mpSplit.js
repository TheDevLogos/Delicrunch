const crypto=require('crypto'),pool=require('../db');
const {mp}=require('../domain/mercadoPago');const {splitMoney}=require('../domain/splitMoney');
const enabled=()=>process.env.MP_SPLIT_ENABLED==='true';
const sandbox=()=>process.env.MP_SANDBOX==='true';
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function secret(){const key=Buffer.from(process.env.MP_TOKEN_ENCRYPTION_KEY||'','base64');if(key.length!==32)throw Error('Falta la clave privada de cifrado del servidor.');return key;}
function seal(value){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',secret(),iv);const bytes=Buffer.concat([c.update(value,'utf8'),c.final()]);return [iv,c.getAuthTag(),bytes].map(b=>b.toString('base64url')).join('.');}
function open(value){const [iv,tag,data]=value.split('.').map(x=>Buffer.from(x,'base64url'));const d=crypto.createDecipheriv('aes-256-gcm',secret(),iv);d.setAuthTag(tag);return Buffer.concat([d.update(data),d.final()]).toString('utf8');}
const redirect=()=>`${process.env.PUBLIC_API_ORIGIN?.replace(/\/$/,'')}/api/seller-payments/callback`;
function oauthReady(){try{return Boolean(process.env.MP_CLIENT_ID&&process.env.MP_CLIENT_SECRET&&process.env.MP_MARKETPLACE_USER_ID&&secret()&&/^https:\/\//.test(redirect()));}catch{return false;}}
async function exchange(body){const r=await fetch('https://api.mercadopago.com/oauth/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({client_id:process.env.MP_CLIENT_ID,client_secret:process.env.MP_CLIENT_SECRET,...body}),signal:AbortSignal.timeout(15000)});const d=await r.json();if(!r.ok)throw Object.assign(Error('Mercado Pago no autorizó la vinculación. Vuelve a iniciarla.'),{statusCode:502});if(!d.access_token||!d.refresh_token||!d.user_id||!Number.isFinite(Number(d.expires_in))||Number(d.expires_in)<=0||typeof d.live_mode!=='boolean')throw Error('Respuesta OAuth incompleta.');return d;}
async function forStore(storeId,db=pool){const r=await db.query('SELECT * FROM mp_seller_connections WHERE store_id=$1 AND sandbox=$2 AND active=true',[storeId,sandbox()]);if(!r.rows.length)throw Object.assign(Error('El comercio debe vincular Mercado Pago antes de cobrar en línea.'),{statusCode:409});return r.rows[0];}
async function credentials(id){const c=await pool.connect();try{await c.query('BEGIN');const r=await c.query('SELECT * FROM mp_seller_connections WHERE id=$1 FOR UPDATE',[id]);let row=r.rows[0];if(!row)throw Error('Vinculación de cobro no encontrada.');
 if(new Date(row.expires_at).getTime()<Date.now()+60000){const d=await exchange({grant_type:'refresh_token',refresh_token:open(row.refresh_cipher)});if(String(d.user_id)!==row.collector_id||Boolean(d.live_mode)===row.sandbox)throw Error('La renovación no coincide con el vendedor.');await c.query('UPDATE mp_seller_connections SET access_cipher=$2,refresh_cipher=$3,expires_at=$4,updated_at=NOW() WHERE id=$1',[id,seal(d.access_token),seal(d.refresh_token),new Date(Date.now()+Number(d.expires_in)*1000)]);row={...row,access_cipher:seal(d.access_token)};}
 await c.query('COMMIT');return {...row,accessToken:open(row.access_cipher)};
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
async function clientFor(connectionId){if(!connectionId)return mp;const row=await credentials(connectionId);return (path,options={})=>mp(path,{...options,accessToken:row.accessToken});}
function quote(total,collectorId){let rules;try{rules=JSON.parse(process.env.MP_PROCESSING_FEE_RULE||'null');}catch{}return splitMoney(total,rules?.[String(collectorId)]);}
function promotionQuote(gross,discount,collectorId){let rules;try{rules=JSON.parse(process.env.MP_PROCESSING_FEE_RULE||'null');}catch{}return require('../domain/promotionFunding').recoveryQuote(gross,discount,rules?.[String(collectorId)]);}
module.exports={promotionQuote,enabled,sandbox,hash,seal,open,redirect,oauthReady,exchange,forStore,credentials,clientFor,quote};
