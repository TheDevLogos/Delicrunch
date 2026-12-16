const router=require('express').Router(),pool=require('../db'),protect=require('../middleware/authMiddleware'),store=require('../middleware/getStoreId'),handle=require('../middleware/asyncHandler');
router.get('/',protect,store,handle(async(req,res)=>{
 const {period='day',method='all'}=req.query;if(!['day','week','month','all'].includes(period)||!['all','efectivo','online'].includes(method))return res.status(400).json({msg:'Filtro de ventas inválido.'});
 const interval={day:'1 day',week:'1 week',month:'1 month',all:'1 day'}[period],unit=period==='all'?'day':period;
 const result=await pool.query(`WITH bounds AS(SELECT date_trunc($2,NOW() AT TIME ZONE 'America/Chihuahua') AS start),selected AS(
 SELECT o.*,COALESCE((promo.pricing_snapshot->>'netRecovery')::numeric,o.admin_coupon_funding,0) AS net_promotion_recovery,cs.processing_fee_quote,cs.settlement_difference FROM orders o LEFT JOIN coupon_subsidies promo ON promo.order_id=o.id LEFT JOIN checkout_sessions cs ON cs.order_id=o.id CROSS JOIN bounds b
 WHERE o.store_id=$1 AND ($3='all' OR ($3='online' AND o.metodo_pago<>'efectivo') OR o.metodo_pago=$3) AND ($5='all' OR (COALESCE(o.fecha_recogida_real,o.created_at)>=(b.start AT TIME ZONE 'America/Chihuahua') AND COALESCE(o.fecha_recogida_real,o.created_at)<((b.start+$4::interval) AT TIME ZONE 'America/Chihuahua'))))
 SELECT COUNT(*)::int AS orders,COUNT(*) FILTER(WHERE estado='recogido')::int AS completed,COUNT(*) FILTER(WHERE estado='cancelado')::int AS cancelled,
 COUNT(*) FILTER(WHERE estado IN('pendiente','confirmado','en_preparacion','listo'))::int AS pending,
 COALESCE(SUM(total) FILTER(WHERE estado='recogido' AND (metodo_pago='efectivo' OR dc_payment_state='paid')),0) AS collected,
 COALESCE(SUM(comision_plataforma) FILTER(WHERE estado='recogido' AND (metodo_pago='efectivo' OR dc_payment_state='paid')),0) AS retention,
 COALESCE(SUM(total+net_promotion_recovery-comision_plataforma) FILTER(WHERE estado='recogido' AND (metodo_pago='efectivo' OR dc_payment_state='paid')),0) AS merchantNet,
 COALESCE(SUM(total) FILTER(WHERE estado IN('confirmado','en_preparacion','listo') AND dc_payment_state='paid'),0) AS paidAwaitingPickup,
 COUNT(*) FILTER(WHERE ABS(settlement_difference)>0.01)::int AS discrepancies,
 COALESCE(jsonb_agg(jsonb_build_object('at',COALESCE(fecha_recogida_real,created_at),'total',total,'retention',comision_plataforma,'funding',net_promotion_recovery,'state',estado,'paid',metodo_pago='efectivo' OR dc_payment_state='paid')),'[]'::jsonb) AS series
 FROM selected`,[req.storeId,unit,method,interval,period]);
 const data=result.rows[0];const series=new Map();for(const order of data.series||[]){if(order.state!=='recogido'||!order.paid)continue;const key=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chihuahua',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(order.at));const row=series.get(key)||{date:key,collected:0,net:0,orders:0};row.collected+=Number(order.total);row.net+=Number(order.total)+Number(order.funding||0)-Number(order.retention);row.orders++;series.set(key,row);}delete data.series;
 const subsidies=await pool.query("SELECT COALESCE(sum(merchant_due-paid_amount) FILTER(WHERE state='earned'),0) AS pending FROM coupon_subsidies WHERE store_id=$1",[req.storeId]);
 res.json({...data,adminSubsidyPending:subsidies.rows[0].pending,period,method,timeZone:'America/Chihuahua',currency:'MXN',series:[...series.values()].sort((a,b)=>a.date.localeCompare(b.date))});
}));module.exports=router;
