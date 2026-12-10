const router=require('express').Router(),pool=require('../db'),auth=require('../middleware/authMiddleware'),handle=require('../middleware/asyncHandler'),crypto=require('crypto');
router.use(auth,auth.restrictTo('admin'));
router.get('/flow',handle(async(req,res)=>{
 const {period='day',storeId='',state='all',search=''}=req.query;const page=Number(req.query.page||1),limit=30;
 if(!['day','week','month','all'].includes(period)||!['all','pendiente','confirmado','en_preparacion','listo','recogido','cancelado'].includes(state)||(storeId&&!/^\d+$/.test(storeId))||!Number.isSafeInteger(page)||page<1||page>10000||typeof search!=='string'||search.length>100)return res.status(400).json({msg:'Filtros inválidos.'});
 const interval={day:'1 day',week:'1 week',month:'1 month',all:'1 day'}[period],unit=period==='all'?'day':period;
 const from=`FROM orders o JOIN stores s ON s.id=o.store_id JOIN users u ON u.id=o.user_id LEFT JOIN checkout_sessions cs ON cs.order_id=o.id
 WHERE ($1::bigint IS NULL OR o.store_id=$1) AND ($2='all' OR o.estado=$2) AND ($3='' OR s.nombre_comercio ILIKE '%'||$3||'%' OR u.nombre ILIKE '%'||$3||'%' OR o.id::text=$3)
 AND ($4='all' OR (COALESCE(cs.paid_at,o.fecha_recogida_real,o.created_at)>=(date_trunc($5,NOW() AT TIME ZONE 'America/Chihuahua') AT TIME ZONE 'America/Chihuahua')
 AND COALESCE(cs.paid_at,o.fecha_recogida_real,o.created_at)<((date_trunc($5,NOW() AT TIME ZONE 'America/Chihuahua')+$6::interval) AT TIME ZONE 'America/Chihuahua')))`;
 const params=[storeId||null,state,search,period,unit,interval];
 const amounts=`COUNT(*)::int AS orders,COALESCE(SUM(o.total) FILTER(WHERE o.estado='recogido' AND (o.metodo_pago='efectivo' OR o.dc_payment_state='paid')),0) AS collected,
 COALESCE(SUM(cs.platform_fee_cents/100.0) FILTER(WHERE cs.stripe_payment_intent_id IS NOT NULL AND o.dc_payment_state='paid'),0) AS commission_received,
 COALESCE(SUM(o.comision_plataforma) FILTER(WHERE o.dc_payment_state='paid'),0) AS gross_retention,
 COUNT(*) FILTER(WHERE o.estado IN('pendiente','confirmado','en_preparacion','listo'))::int AS active_orders`;
 const [summary,orders,byStore,stores]=await Promise.all([pool.query(`SELECT ${amounts} ${from}`,params),pool.query(`SELECT o.id,o.store_id,o.estado,o.total,o.metodo_pago,o.dc_payment_state,o.created_at,o.fecha_recogida_programada,o.fecha_recogida_real,s.nombre_comercio,u.nombre AS buyer,cs.platform_fee_cents/100.0 AS commission_received,cs.settlement_difference ${from} ORDER BY o.created_at DESC LIMIT $7 OFFSET $8`,[...params,limit,(page-1)*limit]),pool.query(`SELECT s.id,s.nombre_comercio,${amounts} ${from} GROUP BY s.id,s.nombre_comercio ORDER BY collected DESC`,params),pool.query('SELECT id,nombre_comercio FROM stores ORDER BY nombre_comercio')]);
 res.json({summary:summary.rows[0],orders:orders.rows,byStore:byStore.rows,stores:stores.rows,page,total:summary.rows[0].orders,hasMore:page*limit<summary.rows[0].orders,timeZone:'America/Chihuahua'});
}));
router.get('/automation',handle(async(req,res)=>{const r=await pool.query("SELECT enabled FROM notification_automation_settings WHERE key='unclaimed_products'");res.json({enabled:!!r.rows[0]?.enabled,minutes:20});}));
router.put('/automation',handle(async(req,res)=>{if(typeof req.body?.enabled!=='boolean')return res.sendStatus(400);await pool.query("UPDATE notification_automation_settings SET enabled=$1,updated_at=NOW() WHERE key='unclaimed_products'",[req.body.enabled]);res.json({enabled:req.body.enabled,minutes:20});}));
router.post('/reviews/:id/message',handle(async(req,res)=>{if(!/^\d+$/.test(req.params.id)||typeof req.body?.message!=='string'||!req.body.message.trim()||req.body.message.length>1000)return res.status(400).json({msg:'Escribe un aviso de hasta 1000 caracteres.'});const result=await pool.query('SELECT r.id,r.order_id,s.user_id FROM reviews r JOIN stores s ON s.id=r.store_id WHERE r.id=$1',[req.params.id]);const review=result.rows[0];if(!review)return res.sendStatus(404);await pool.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key) VALUES($1,'administracion','Seguimiento de una reseña',$2,jsonb_build_object('type','merchant_review','reviewId',$3::bigint,'orderId',$4::bigint),$5)`,[review.user_id,req.body.message.trim(),review.id,review.order_id,`review-message:${crypto.randomUUID()}`]);res.status(201).json({queued:true});}));
module.exports=router;
