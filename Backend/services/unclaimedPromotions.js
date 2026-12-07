const pool=require('../db');
let running=false;
async function promoteUnclaimed(){if(running)return;running=true;let c;try{c=await pool.connect();await c.query('BEGIN');const modern=await c.query('SELECT nearby_enabled FROM marketing_settings WHERE id=1');if(modern.rows[0]?.nearby_enabled){await c.query('COMMIT');return;}const setting=await c.query("SELECT enabled FROM notification_automation_settings WHERE key='unclaimed_products'");if(!setting.rows[0]?.enabled){await c.query('COMMIT');return;}
 const result=await c.query(`SELECT p.id,p.nombre,p.precio_original,p.precio_descuento,p.published_at,s.nombre_comercio FROM products p JOIN stores s ON s.id=p.store_id
 WHERE p.activo=true AND s.activo=true AND p.cantidad_disponible>0 AND p.promotion_notified_at IS NULL AND p.published_at<=NOW()-interval '20 minutes'
 AND NOT EXISTS(SELECT 1 FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=p.id AND o.created_at>=p.published_at AND o.estado<>'cancelado')
 ORDER BY p.published_at FOR UPDATE OF p SKIP LOCKED LIMIT 10`);
 for(const p of result.rows){const claimed=await c.query("SELECT 1 FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=$1 AND o.created_at>=$2 AND o.estado<>'cancelado' LIMIT 1",[p.id,p.published_at]);if(claimed.rows.length)continue;const discount=Math.max(0,Math.floor((1-Number(p.precio_descuento)/Number(p.precio_original))*100));const title=`Rescata ${p.nombre}`.slice(0,120);const message=`${p.nombre_comercio}: $${Number(p.precio_descuento).toFixed(2)} MXN${discount>0?` · ${discount}% de descuento`:''}. Consulta disponibilidad y horario.`;
 await c.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status)
 SELECT u.id,'promocion',$2,$3,jsonb_build_object('type','campaign','productId',$1::bigint,'automation','unclaimed_products'),'unclaimed:'||$1::text||':'||$4::text,'pending'
 FROM users u JOIN profiles pref ON pref.user_id=u.id WHERE u.rol='comprador' AND pref.promotions_enabled=true
 ON CONFLICT(user_id,event_key) DO NOTHING`,[p.id,title,message,new Date(p.published_at).toISOString()]);
 await c.query('UPDATE products SET promotion_notified_at=NOW() WHERE id=$1',[p.id]);}
 await c.query('COMMIT');}catch(e){if(c)await c.query('ROLLBACK');throw e;}finally{c?.release();running=false;}}
module.exports={promoteUnclaimed};
