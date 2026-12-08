const crypto=require('crypto');
async function mp(path,{method='GET',body,key,accessToken}={}){
 if(!accessToken&&!process.env.MP_ACCESS_TOKEN)throw Object.assign(Error('Mercado Pago no está configurado.'),{statusCode:503});
 const r=await fetch(`https://api.mercadopago.com${path}`,{method,headers:{Authorization:`Bearer ${accessToken||process.env.MP_ACCESS_TOKEN}`,'Content-Type':'application/json',...(key?{'X-Idempotency-Key':key}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
 const data=r.status===204?{}:await r.json().catch(()=>({}));
 if(!r.ok){const code=String(data.cause?.[0]?.code||data.error||data.status||r.status);console.error('Mercado Pago API rechazó solicitud',{path:path.split('?')[0],status:r.status,code});
 const message=r.status===403&&path.startsWith('/v1/customers')?'La cuenta configurada no tiene permiso para guardar tarjetas. Puedes pagar con tu cuenta de Mercado Pago desde el detalle de la reserva.':[401,403].includes(r.status)?'Mercado Pago rechazó la credencial del servidor. Contacta a soporte.':code==='128'?'Mercado Pago requiere un cliente de prueba válido.':code==='101'?'El cliente de pagos ya existe; vuelve a abrir el formulario.':'Mercado Pago no pudo completar la operación. Intenta nuevamente.';
 throw Object.assign(Error(message),{statusCode:502,providerCode:code,providerStatus:r.status,publicMessage:message});}return data;
}
function validSignature(req,secret){
 if(!secret)return false;
 const values=Object.fromEntries(String(req.headers['x-signature']||'').split(',').map(p=>p.trim().split('=')));
 const request=req.headers['x-request-id'];const id=String(req.query['data.id']||'').toLowerCase();
 if(!id||!request||!/^\d+$/.test(values.ts||'')||! /^[a-f\d]{64}$/i.test(values.v1||''))return false;
 const ts=Number(values.ts);const ms=ts>1e12?ts:ts*1000;if(Math.abs(Date.now()-ms)>10*60*1000)return false;
 const hash=crypto.createHmac('sha256',secret).update(`id:${id};request-id:${request};ts:${values.ts};`).digest('hex');
 return crypto.timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(values.v1,'hex'));
}
function matchingPayment(order,session,payment){if(typeof payment.live_mode==='boolean'&&payment.live_mode===(process.env.MP_SANDBOX==='true'))return false;if(session.seller_connection_id&&payment.status==='approved'){const fee=(payment.fee_details||[]).filter(f=>f.type==='application_fee').reduce((sum,f)=>sum+Number(f.amount),0);if(!Number.isFinite(fee)||Math.round(fee*100)!==Math.round(Number(session.platform_fee)*100))return false;}return String(payment.external_reference)===session.external_reference&&payment.currency_id==='MXN'&&Number.isFinite(Number(payment.transaction_amount))&&Math.round(Number(payment.transaction_amount)*100)===Math.round(Number(order.total)*100)&&String(payment.collector_id)===String(session.collector_id||process.env.MP_COLLECTOR_ID);}
module.exports={mp,validSignature,matchingPayment};
