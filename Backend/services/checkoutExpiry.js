const pool=require('../db');
async function expireCheckouts(){const c=await pool.connect();try{await c.query('BEGIN');
 const r=await c.query(`SELECT o.id,o.coupon_id FROM orders o JOIN checkout_sessions s ON s.order_id=o.id WHERE s.expires_at<=NOW() AND o.estado='pendiente' AND o.dc_payment_state='pending' FOR UPDATE OF o SKIP LOCKED LIMIT 30`);
 for(const o of r.rows){await c.query(`UPDATE products p SET cantidad_disponible=p.cantidad_disponible+oi.cantidad FROM order_items oi WHERE oi.order_id=$1 AND oi.product_id=p.id`,[o.id]);
 await c.query("UPDATE orders SET estado='cancelado',dc_payment_state='expired',updated_at=NOW() WHERE id=$1",[o.id]);
 await c.query("UPDATE checkout_sessions SET state='expired' WHERE order_id=$1",[o.id]);
 if(o.coupon_id)await c.query("UPDATE user_coupons SET status=CASE WHEN expires_at>NOW() THEN 'active' ELSE 'expired' END,used_at=NULL,used_in_order_id=NULL WHERE id=$1 AND used_in_order_id=$2",[o.coupon_id,o.id]);}
 await c.query('DELETE FROM card_form_sessions WHERE expires_at<NOW()');await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}
function start(){const timer=setInterval(()=>expireCheckouts().catch(e=>console.error('Checkout expiry:',e.message)),30000);timer.unref();return timer;}
module.exports={expireCheckouts,start};
