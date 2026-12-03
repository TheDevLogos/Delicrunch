const pool=require('../db');
async function syncArrivalNotices(){
 await pool.query(`DELETE FROM notifications n WHERE n.data->>'arrivalReminder'='true' AND (n.visible_at>NOW() OR n.push_status IN('pending','sending')) AND NOT EXISTS(SELECT 1 FROM orders o WHERE o.id=(n.data->>'orderId')::bigint AND o.estado IN('confirmado','en_preparacion','listo') AND o.fecha_recogida_programada=(n.data->>'pickupAt')::timestamptz AND COALESCE(o.dc_payment_state,'') NOT IN('refunded','charged_back'))`);
 await pool.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,visible_at)
 SELECT recipient.id,'pedido',CASE WHEN recipient.id=o.user_id THEN 'Tu recogida se acerca' ELSE 'Llegada estimada de cliente' END,
 'Pedido DC-'||o.id||': aviso de '||mins.value||' min antes de la recogida programada. Confirma la hora estimada en el pedido.',
 jsonb_build_object('type',CASE WHEN recipient.id=o.user_id THEN 'buyer_order' ELSE 'merchant_order' END,'orderId',o.id,'arrivalReminder',true,'pickupAt',o.fecha_recogida_programada),
 'arrival:'||o.id||':'||extract(epoch FROM o.fecha_recogida_programada)::text||':'||mins.value,
 o.fecha_recogida_programada-make_interval(mins=>mins.value)
 FROM orders o JOIN stores s ON s.id=o.store_id CROSS JOIN (VALUES(20),(10),(5)) AS mins(value)
 CROSS JOIN LATERAL(SELECT o.user_id AS id UNION SELECT s.user_id) recipient
 WHERE o.estado IN('confirmado','en_preparacion','listo') AND COALESCE(o.dc_payment_state,'') NOT IN('refunded','charged_back') AND o.fecha_recogida_programada>NOW() AND o.fecha_recogida_programada<NOW()+INTERVAL '30 days'
 AND o.fecha_recogida_programada-make_interval(mins=>mins.value)>NOW()
 ON CONFLICT(user_id,event_key) DO NOTHING`);
}
module.exports={syncArrivalNotices};
