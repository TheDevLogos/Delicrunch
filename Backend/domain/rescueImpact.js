// Indicative food footprint, not a verified net reduction or carbon credit.
// EPA 2021, Figure 4-6 / WARM v15: kg CO2e per kg food.
const MODEL='dc-food-footprint-v1';
const SOURCE='https://www.epa.gov/system/files/documents/2021-11/from-farm-to-kitchen-the-environmental-impacts-of-u.s.-food-waste_508-tagged.pdf';
const FACTORS={beef:33,poultry:2.6,dairy:1.8,vegetables:0.4,grains:0.6};
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[ _]+/g,'-');
// Portions and recipes are DeliCrunch assumptions; merchants may declare the pack weight.
const GROUPS=[
 {keys:['panaderia','pan','pastas','comida-italiana'],weight:0.35,mix:{grains:0.8,dairy:0.2}},
 {keys:['fruteria','ensaladas','elotes','vegetariano'],weight:0.4,mix:{vegetables:0.9,grains:0.1}},
 {keys:['pollo','alitas','alitas-y-boneless'],weight:0.4,mix:{poultry:0.7,grains:0.2,vegetables:0.1}},
 {keys:['carnes','carne-asada','barbacoa'],weight:0.4,mix:{beef:0.6,vegetables:0.2,grains:0.2}},
 {keys:['hamburguesas','burritos','tacos','tortas','hotdogs'],weight:0.35,mix:{beef:0.2,grains:0.5,vegetables:0.2,dairy:0.1}},
 {keys:['pizza','quesadillas','crepas','postres','pasteles','reposteria'],weight:0.35,mix:{grains:0.6,dairy:0.4}},
];
function estimateImpact(product,quantity=1){const key=normalize(product.categoria);const group=GROUPS.find(g=>g.keys.includes(key));const fallback=!group;const recipe=group||{weight:0.4,mix:{grains:0.5,vegetables:0.3,poultry:0.2}};const declared=product.peso_estimado_kg!=null&&Number(product.peso_estimado_kg)>0;const weight=declared?Number(product.peso_estimado_kg):recipe.weight;if(!Number.isFinite(weight)||weight>20||!Number.isSafeInteger(Number(quantity))||quantity<1||quantity>100)throw Error('Peso o cantidad inválidos.');const factor=Object.entries(recipe.mix).reduce((n,[k,v])=>n+FACTORS[k]*v,0);return {model:MODEL,category:product.categoria||'Otros',weightKg:weight,weightSource:declared?'merchant_estimate':'category_default',factorKgCO2ePerKg:Number(factor.toFixed(4)),unitKgCO2e:Number((weight*factor).toFixed(4)),kgCO2e:Number((weight*factor*quantity).toFixed(2)),quantity:Number(quantity),fallback,source:SOURCE,disclaimer:(fallback?'Categoría sin modelo específico: usamos una receta genérica. ':'')+'Huella estimada del alimento rescatado; no es una reducción neta certificada. Recetas y porciones aproximadas; excluye tu traslado.'};}
function rewardPreview(packs,savings,co2,flash=false){const combo=packs>=3?1.3:packs>=2?1.1:1;const base=Math.floor((packs*32+Math.floor(Math.round(savings*100)*65/10000)+Math.floor(Math.round(co2*100)*65/1000))*combo);const bonus=flash?Math.floor(base*0.75):0;return {baseXP:base,flashBonusXP:bonus,totalXP:base+bonus,flashDeal:Boolean(flash),comboMultiplier:combo};}
async function flashEligibility(db,userId,product,campaignId=null){if(!product.published_at)return null;if(campaignId!==null&&(!/^\d+$/.test(String(campaignId))||Number(campaignId)<=0))return null;const r=await db.query(`SELECT g.id FROM pack_geo_campaigns g JOIN notifications n ON n.user_id=$1 AND n.data->>'campaignId'=g.id::text
 WHERE g.product_id=$2 AND ($3::bigint IS NULL OR g.id=$3) AND g.state='active' AND g.expires_at>now() AND g.published_at=$4
 AND n.data->>'automation'='nearby_pack' AND n.data->>'deliveryOwner'='marketing_v2'
 AND (n.data->>'offerExpiresAt')::timestamptz>now()
 AND NOT EXISTS(SELECT 1 FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=g.product_id AND o.created_at>=g.published_at AND o.estado<>'cancelado') ORDER BY g.id DESC LIMIT 1`,[userId,product.id,campaignId,product.published_at]);return r.rows[0]?.id||null;}
module.exports={MODEL,SOURCE,normalize,estimateImpact,rewardPreview,flashEligibility};
function couponDiscount(coupon,product,quantity,subtotal){if(!coupon||coupon.status!=='active'||new Date(coupon.expires_at)<=new Date()||Number(coupon.min_purchase||0)>subtotal||!['ALL',String(product.categoria||'').toUpperCase()].includes(String(coupon.category||'ALL').toUpperCase()))throw Error('Cupón no válido para este producto.');const cap=Number(coupon.max_discount??subtotal),value=Number(coupon.value);if(!Number.isFinite(cap)||!Number.isFinite(value)||cap<0||value<0)throw Error('Cupón inválido.');let discount=0;if(coupon.type==='percentage')discount=subtotal*Math.min(value,100)/100;else if(['fixed','fixed_amount'].includes(coupon.type))discount=value;else if(coupon.type==='2x1'){if(quantity<2)throw Error('El cupón 2x1 requiere al menos dos unidades.');discount=Math.floor(quantity/2)*Number(product.precio_descuento);}else if(coupon.type==='free_item')discount=Number(product.precio_descuento);else throw Error('Tipo de cupón inválido.');const result=Math.round(Math.min(discount,cap,subtotal)*100)/100;if(result<=0)throw Error('Esta recompensa no descuenta el importe de un DeliPack; se conserva disponible.');return result;}
module.exports.couponDiscount=couponDiscount;

module.exports.config={MODEL,SOURCE,FACTORS,GROUPS};
