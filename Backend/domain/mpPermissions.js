// A public key alone does not prove that Customers/Card Vault is authorized.
// Probe read permission only: never create customers as a capability check.
const cache=new Map();
async function cardPermission(provider,key='platform'){
 if(process.env.MP_CARD_VAULT_ENABLED!=='true')return {available:false,reason:'Guardar tarjetas está pendiente de autorización y validación con Mercado Pago. Puedes pagar sin guardarlas cuando el cobro esté habilitado.'};
 const hit=cache.get(key);if(hit&&hit.until>Date.now())return hit.value;
 let value;
 try{await provider('/v1/customers/search?limit=1');value={available:true};}
 catch(e){value={available:false,reason:e.providerStatus===403?'Mercado Pago aún no autoriza guardar tarjetas para esta cuenta. Puedes pagar sin guardarlas.':'No pudimos verificar el permiso de tarjetas. Reintenta más tarde.'};}
 if(cache.size>500)cache.clear();
 cache.set(key,{until:Date.now()+60000,value});return value;
}
module.exports={cardPermission};
