const ZONE='America/Chihuahua';
function filters(q={}) {
 const period=q.period||'day',status=q.status||'all',method=q.method||'all',sort=q.sort||'recent';
 if(!['day','week','month','all','custom'].includes(period)||!['all','pending','settled','reserved','reversed','review','receivable'].includes(status)||!['all','efectivo','online'].includes(method)||!['recent','oldest','balance'].includes(sort))throw Object.assign(Error('Filtro de promociones inválido.'),{statusCode:400});
 const date=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'')&&Number.isFinite(Date.parse(s+'T12:00:00Z'))&&new Date(s+'T12:00:00Z').toISOString().slice(0,10)===s;
 if(period==='custom'&&(!date(q.from)||!date(q.to)||q.from>q.to||Date.parse(q.to)-Date.parse(q.from)>366*86400000))throw Object.assign(Error('Elige un rango válido de hasta 366 días.'),{statusCode:400});
 if(q.storeId&&!/^\d+$/.test(q.storeId))throw Object.assign(Error('Comercio inválido.'),{statusCode:400});
 const page=Number(q.page||1);if(!Number.isSafeInteger(page)||page<1||page>100000)throw Object.assign(Error('Página inválida.'),{statusCode:400});
 return {period,status,method,sort,from:period==='custom'?q.from:null,to:period==='custom'?q.to:null,storeId:q.storeId||null,search:String(q.search||'').trim().slice(0,100),page};
}
// Parameters are bound by pg; date bounds are calendar periods in Delicias, not device time.
const cte=`WITH bounds AS(SELECT CASE $1 WHEN 'day' THEN date_trunc('day',now() AT TIME ZONE '${ZONE}') WHEN 'week' THEN date_trunc('week',now() AT TIME ZONE '${ZONE}') WHEN 'month' THEN date_trunc('month',now() AT TIME ZONE '${ZONE}') WHEN 'custom' THEN $2::date::timestamp ELSE NULL END AS start_at, CASE $1 WHEN 'day' THEN date_trunc('day',now() AT TIME ZONE '${ZONE}')+interval '1 day' WHEN 'week' THEN date_trunc('week',now() AT TIME ZONE '${ZONE}')+interval '1 week' WHEN 'month' THEN date_trunc('month',now() AT TIME ZONE '${ZONE}')+interval '1 month' WHEN 'custom' THEN $3::date::timestamp+interval '1 day' ELSE NULL END AS end_at), base AS(
 SELECT x.*,s.nombre_comercio,o.estado,o.metodo_pago,o.dc_payment_state,EXISTS(SELECT 1 FROM stripe_dispute_guard dg WHERE dg.order_id=o.id) AS dispute_review_required,o.subtotal AS price_before_discount,o.total AS customer_paid,o.comision_plataforma,
 COALESCE(x.recognized_at,o.fecha_recogida_real,x.created_at) AS report_at,
 COALESCE(x.pricing_snapshot->>'couponName',uc.name,'Promoción') AS coupon_name,
 COALESCE(x.pricing_snapshot->>'couponCode',uc.code,'') AS coupon_code,
 cs.payment_id,cs.platform_fee,cs.processing_fee_quote,cs.settlement_difference,
 GREATEST(x.merchant_due-x.paid_amount,0) AS balance,GREATEST(COALESCE((x.pricing_snapshot->>'adminReceivable')::numeric,0)-x.cash_commission_paid,0) AS cash_receivable,
 (x.state='earned' AND (o.metodo_pago='efectivo' OR (o.metodo_pago<>'stripe' AND o.dc_payment_state='paid' AND x.reconciliation_state='verified' AND cs.settlement_difference IS NOT NULL AND ABS(cs.settlement_difference)<=0.01))) AS payable,
 COALESCE(x.pricing_snapshot->'products',(SELECT jsonb_agg(jsonb_build_object('name',p.nombre,'quantity',oi.cantidad)) FROM order_items oi JOIN products p ON p.id=oi.product_id WHERE oi.order_id=o.id),'[]'::jsonb) AS products
 FROM coupon_subsidies x JOIN orders o ON o.id=x.order_id JOIN stores s ON s.id=x.store_id LEFT JOIN user_coupons uc ON uc.id=x.coupon_id LEFT JOIN checkout_sessions cs ON cs.order_id=x.order_id), selected AS(
 SELECT b.* FROM base b CROSS JOIN bounds d WHERE (d.start_at IS NULL OR (b.report_at>=d.start_at AT TIME ZONE '${ZONE}' AND b.report_at<d.end_at AT TIME ZONE '${ZONE}'))
 AND ($4::bigint IS NULL OR b.store_id=$4) AND ($5='all' OR ($5='online' AND b.metodo_pago<>'efectivo') OR b.metodo_pago=$5)
 AND ($6='' OR b.nombre_comercio ILIKE '%'||$6||'%' OR b.coupon_name ILIKE '%'||$6||'%' OR b.coupon_code ILIKE '%'||$6||'%' OR b.order_id::text=$6)
 AND ($7='all' OR ($7='pending' AND b.state='earned' AND b.balance>0) OR ($7='settled' AND b.state='earned' AND b.balance=0 AND b.cash_receivable=0) OR ($7 IN('reserved','reversed') AND b.state=$7) OR ($7='review' AND b.state='earned' AND NOT b.payable) OR ($7='receivable' AND b.state='earned' AND b.cash_receivable>0)))`;
const params=f=>[f.period,f.from,f.to,f.storeId,f.method,f.search,f.status];
module.exports={filters,cte,params,ZONE};
