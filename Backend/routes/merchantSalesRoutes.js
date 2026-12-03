const router=require('express').Router(),pool=require('../db'),protect=require('../middleware/authMiddleware'),store=require('../middleware/getStoreId'),handle=require('../middleware/asyncHandler');
router.get('/',protect,store,handle(async(req,res)=>{
 const {period='day',method='all'}=req.query;if(!['day','week','month'].includes(period)||!['all','efectivo','mercadopago'].includes(method))return res.status(400).json({msg:'Filtro de ventas inválido.'});
 const interval={day:'1 day',week:'1 week',month:'1 month'}[period];
 const result=await pool.query(`WITH bounds AS(SELECT date_trunc($2,NOW() AT TIME ZONE 'America/Chihuahua') AS start),selected AS(
 SELECT o.*,cs.processing_fee_quote,cs.settlement_difference FROM orders o LEFT JOIN checkout_sessions cs ON cs.order_id=o.id CROSS JOIN bounds b
 WHERE o.store_id=$1 AND ($3='all' OR o.metodo_pago=$3) AND COALESCE(o.fecha_recogida_real,o.created_at)>=(b.start AT TIME ZONE 'America/Chihuahua') AND COALESCE(o.fecha_recogida_real,o.created_at)<((b.start+$4::interval) AT TIME ZONE 'America/Chihuahua'))
 SELECT COUNT(*)::int AS orders,COUNT(*) FILTER(WHERE estado='recogido')::int AS completed,COUNT(*) FILTER(WHERE estado='cancelado')::int AS cancelled,
 COUNT(*) FILTER(WHERE estado IN('pendiente','confirmado','en_preparacion','listo'))::int AS pending,
 COALESCE(SUM(total) FILTER(WHERE estado='recogido' AND (metodo_pago='efectivo' OR dc_payment_state='paid')),0) AS collected,
 COALESCE(SUM(comision_plataforma) FILTER(WHERE estado='recogido' AND (metodo_pago='efectivo' OR dc_payment_state='paid')),0) AS retention,
 COALESCE(SUM(total-comision_plataforma) FILTER(WHERE estado='recogido' AND (metodo_pago='efectivo' OR dc_payment_state='paid')),0) AS merchantNet,
 COALESCE(SUM(total) FILTER(WHERE estado IN('confirmado','en_preparacion','listo') AND dc_payment_state='paid'),0) AS paidAwaitingPickup,
 COUNT(*) FILTER(WHERE ABS(settlement_difference)>0.01)::int AS discrepancies,
 COALESCE(jsonb_agg(jsonb_build_object('at',COALESCE(fecha_recogida_real,created_at),'total',total,'retention',comision_plataforma,'state',estado,'paid',metodo_pago='efectivo' OR dc_payment_state='paid')),'[]'::jsonb) AS series
 FROM selected`,[req.storeId,period,method,interval]);
 const data=result.rows[0];const series=new Map();for(const order of data.series||[]){if(order.state!=='recogido'||!order.paid)continue;const key=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chihuahua',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(order.at));const row=series.get(key)||{date:key,collected:0,net:0,orders:0};row.collected+=Number(order.total);row.net+=Number(order.total)-Number(order.retention);row.orders++;series.set(key,row);}delete data.series;
 res.json({...data,period,method,timeZone:'America/Chihuahua',currency:'MXN',series:[...series.values()].sort((a,b)=>a.date.localeCompare(b.date))});
}));module.exports=router;
