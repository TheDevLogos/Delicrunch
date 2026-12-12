const router=require('express').Router(),pool=require('../db'),auth=require('../middleware/authMiddleware'),handle=require('../middleware/asyncHandler');router.use(auth,auth.restrictTo('admin'));
const {filters,cte,params,ZONE}=require('../domain/subsidyReport');
router.get('/',handle(async(req,res)=>{
 const f=filters(req.query),v=params(f),c=await pool.connect();
 try{
  await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const summary=await c.query(cte+` SELECT count(*)::int AS transactions,COALESCE(sum(amount) FILTER(WHERE state='earned'),0) promotion_cost,COALESCE(sum(merchant_due) FILTER(WHERE state='earned'),0) merchant_due,COALESCE(sum(paid_amount) FILTER(WHERE state='earned'),0) paid,COALESCE(sum(balance) FILTER(WHERE state='earned'),0) outstanding,COALESCE(sum(balance) FILTER(WHERE payable),0) payable_now,COALESCE(sum(paid_amount) FILTER(WHERE state='reversed'),0) recovery_review,COALESCE(sum(cash_commission_paid) FILTER(WHERE state='reversed'),0) cash_refund_review,COALESCE(sum(comision_plataforma) FILTER(WHERE state='earned'),0) gross_commission,COALESCE(sum(processor_fee_actual) FILTER(WHERE state='earned'),0) processor_fees,COALESCE(sum(cash_receivable) FILTER(WHERE state='earned'),0) cash_commission_receivable,COALESCE(sum((pricing_snapshot->>'netRecovery')::numeric) FILTER(WHERE state='earned'),0) net_recovery,COUNT(*) FILTER(WHERE state='earned' AND NOT payable)::int reconciliation_pending FROM selected`,v);
  const byStore=await c.query(cte+` SELECT store_id,nombre_comercio,count(*)::int transactions,COALESCE(sum(amount) FILTER(WHERE state='earned'),0) discounts,COALESCE(sum(balance) FILTER(WHERE state='earned'),0) outstanding,COALESCE(sum(balance) FILTER(WHERE payable),0) payable_now FROM selected GROUP BY store_id,nombre_comercio ORDER BY outstanding DESC,nombre_comercio`,v);
  const series=await c.query(cte+` SELECT to_char(report_at AT TIME ZONE '${ZONE}',CASE WHEN $1='day' THEN 'HH24:00' ELSE 'YYYY-MM-DD' END) label,COALESCE(sum(amount) FILTER(WHERE state='earned'),0) discounts,COALESCE(sum(balance) FILTER(WHERE state='earned'),0) outstanding,COALESCE(sum(paid_amount) FILTER(WHERE state='earned'),0) settled FROM selected GROUP BY 1 ORDER BY 1`,v);
  const orderBy={recent:'report_at DESC,order_id DESC',oldest:'report_at ASC,order_id ASC',balance:'balance DESC,order_id DESC'}[f.sort];
  const orders=await c.query(cte+` SELECT * FROM selected ORDER BY ${orderBy} LIMIT 30 OFFSET $8`,[...v,(f.page-1)*30]);
  const stores=await c.query('SELECT DISTINCT s.id,s.nombre_comercio FROM stores s JOIN coupon_subsidies x ON x.store_id=s.id ORDER BY s.nombre_comercio');
  await c.query('COMMIT');res.json({summary:summary.rows[0],orders:orders.rows,byStore:byStore.rows,series:series.rows,stores:stores.rows,filters:f,page:f.page,hasMore:f.page*30<summary.rows[0].transactions,timeZone:ZONE,currency:'MXN'});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}));
// Read-only comparison. A match is advisory and never changes payable state.
router.get('/:id/stripe-reconciliation',handle(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.sendStatus(400);
 const result=await pool.query(`SELECT o.metodo_pago,o.dc_payment_state,o.total,x.state AS subsidy_state,cs.stripe_account_id,cs.stripe_payment_intent_id,cs.platform_fee_cents FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id JOIN checkout_sessions cs ON cs.order_id=o.id WHERE o.id=$1`,[req.params.id]);
 if(!result.rows.length)return res.sendStatus(404);
 if((await pool.query('SELECT 1 FROM stripe_dispute_guard WHERE order_id=$1',[req.params.id])).rows.length)return res.json({status:'pending',reason:'dispute_review_required',advisory:true,payableChanged:false});
 const connect=require('../services/stripeConnect');
 try { const comparison=await require('../services/stripeReconciliationReview').review(connect.stripe(),result.rows[0],connect.modeFromSecret());res.json({...comparison,advisory:true,payableChanged:false}); }
 catch(error){console.error('Stripe reconciliation review unavailable',{code:error.code||null,type:error.type||null});res.status(503).json({msg:'No se pudo consultar la evidencia de Stripe. La conciliación permanece pendiente.'});}
}));
// Evidence is an observation, not proof of payout or authority to settle.
router.post('/:id/stripe-reconciliation-evidence',handle(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.sendStatus(400);
 const c=await pool.connect();
 try {
  await c.query('BEGIN');
  const result=await c.query(`SELECT o.metodo_pago,o.dc_payment_state,o.total,x.state AS subsidy_state,cs.stripe_account_id,cs.stripe_payment_intent_id,cs.platform_fee_cents FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id JOIN checkout_sessions cs ON cs.order_id=o.id WHERE o.id=$1 FOR UPDATE OF o,cs,x`,[req.params.id]);
  if(!result.rows.length){await c.query('ROLLBACK');return res.sendStatus(404);}
  if((await c.query('SELECT 1 FROM stripe_dispute_guard WHERE order_id=$1',[req.params.id])).rows.length){await c.query('ROLLBACK');return res.status(409).json({status:'pending',reason:'dispute_review_required',advisory:true,payableChanged:false});}
  const row=result.rows[0],connect=require('../services/stripeConnect');
  const comparison=await require('../services/stripeReconciliationReview').review(connect.stripe(),row,connect.modeFromSecret());
  if(comparison.status!=='matched'){await c.query('ROLLBACK');return res.status(409).json({...comparison,advisory:true,payableChanged:false});}
  const saved=await c.query('INSERT INTO stripe_reconciliation_evidence(order_id,recorded_by,stripe_account_id,stripe_payment_intent_id,result) VALUES($1,$2,$3,$4,$5::jsonb) RETURNING id,recorded_at',[req.params.id,req.user.id,row.stripe_account_id,row.stripe_payment_intent_id,JSON.stringify(comparison)]);
  await c.query('COMMIT');return res.status(201).json({...saved.rows[0],...comparison,advisory:true,payableChanged:false});
 }catch(error){await c.query('ROLLBACK');throw error;}finally{c.release();}
}));
router.get('/:id/dispute-events',handle(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.sendStatus(400);
 const r=await pool.query('SELECT event_type,dispute_status,stripe_created_at,received_at FROM stripe_dispute_audit WHERE order_id=$1 ORDER BY stripe_created_at DESC NULLS LAST,received_at DESC,event_id DESC LIMIT 100',[req.params.id]);
 res.json({events:r.rows,reviewRequired:true,automaticSettlement:false});
}));
// A review is an immutable observation, not an instruction to transfer or release funds.
// Compare alternatives using saved values only; no decision or payment is recorded.
router.get('/:id/dispute-scenarios',handle(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.sendStatus(400);
 const r=await pool.query(`SELECT x.merchant_due,x.paid_amount,x.state,o.estado,o.total AS customer_paid,
 (SELECT stripe_snapshot->>'dispute_status' FROM stripe_dispute_reviews WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 1) AS dispute_status,
 (SELECT (stripe_snapshot->>'amount_cents')::bigint FROM stripe_dispute_reviews WHERE order_id=o.id ORDER BY created_at DESC,id DESC LIMIT 1) AS disputed_cents
 FROM orders o JOIN coupon_subsidies x ON x.order_id=o.id JOIN stripe_dispute_guard g ON g.order_id=o.id WHERE o.id=$1 AND o.metodo_pago='stripe'`,[req.params.id]);
 if(!r.rows.length)return res.sendStatus(404);
 res.json(require('../domain/disputeScenarios').scenarios(r.rows[0]));
}));
router.get('/:id/dispute-reviews',handle(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.sendStatus(400);
 const r=await pool.query('SELECT id,note,stripe_snapshot,created_at FROM stripe_dispute_reviews WHERE order_id=$1 ORDER BY created_at DESC,id DESC LIMIT 100',[req.params.id]);res.json({reviews:r.rows});
}));
router.post('/:id/dispute-reviews',handle(async(req,res)=>{
 const note=String(req.body.note||'').trim(),key=String(req.body.reviewKey||'').trim();
 if(!/^\d+$/.test(req.params.id)||note.length<10||note.length>500||!/^[-a-zA-Z0-9_]{16,100}$/.test(key))return res.status(400).json({msg:'Indica una nota de revisión de 10 a 500 caracteres y una referencia válida.'});
 const c=await pool.connect();try{
  await c.query('BEGIN');
  const row=(await c.query(`SELECT o.total,o.metodo_pago,cs.stripe_account_id,cs.stripe_payment_intent_id FROM orders o JOIN checkout_sessions cs ON cs.order_id=o.id JOIN stripe_dispute_guard g ON g.order_id=o.id WHERE o.id=$1 FOR UPDATE OF o,cs`,[req.params.id])).rows[0];
  if(!row||row.metodo_pago!=='stripe'){await c.query('ROLLBACK');return res.status(404).json({msg:'No existe una disputa Stripe asociada al pedido.'});}
  const prior=(await c.query('SELECT id,order_id,note FROM stripe_dispute_reviews WHERE review_key=$1',[key])).rows[0];
  if(prior){if(String(prior.order_id)!==req.params.id||prior.note!==note){await c.query('ROLLBACK');return res.status(409).json({msg:'La referencia ya corresponde a otra revisión.'});}await c.query('COMMIT');return res.json({id:prior.id,replayed:true,reviewRequired:true,paymentExecuted:false});}
  const disputes=(await c.query('SELECT DISTINCT dispute_id FROM stripe_dispute_audit WHERE order_id=$1 AND stripe_account_id=$2',[req.params.id,row.stripe_account_id])).rows;
  if(disputes.length!==1){await c.query('ROLLBACK');return res.status(409).json({msg:'Se requiere revisar las disputas directamente en Stripe.'});}
  const connect=require('../services/stripeConnect');const observation=await require('../services/stripeDisputeReview').inspect(connect.stripe(),row,disputes[0].dispute_id,connect.modeFromSecret());
  if(observation.status!=='observed'){await c.query('ROLLBACK');return res.status(409).json({msg:'Stripe no confirma un cierre coincidente; la revisión permanece pendiente.'});}
  const saved=(await c.query('INSERT INTO stripe_dispute_reviews(order_id,recorded_by,review_key,note,stripe_snapshot) VALUES($1,$2,$3,$4,$5::jsonb) RETURNING id,created_at',[req.params.id,req.user.id,key,note,JSON.stringify(observation)])).rows[0];
  await c.query('COMMIT');res.status(201).json({...saved,observation,reviewRequired:true,paymentExecuted:false});
 }catch(e){await c.query('ROLLBACK');if(e.code==='23505')return res.status(409).json({msg:'La referencia de revisión ya está registrada.'});throw e;}finally{c.release();}
}));
router.get('/:id/history',handle(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.sendStatus(400);
 const r=await pool.query(`SELECT amount,reference,batch_id,created_at,'outgoing' AS direction FROM coupon_subsidy_settlements WHERE order_id=$1 UNION ALL SELECT amount,reference,NULL AS batch_id,created_at,'incoming' AS direction FROM coupon_commission_receipts WHERE order_id=$1 UNION ALL SELECT amount,reference,NULL AS batch_id,created_at,'reported_review' AS direction FROM stripe_external_transfer_reports WHERE order_id=$1 ORDER BY created_at`,[req.params.id]);res.json(r.rows);
}));
// Records an administrator's report of money already sent outside the app.
// This is not proof of transfer, a reconciliation, or a change to paid_amount.
router.post('/:id/external-payment-reports',handle(async(req,res)=>{
 const cents=Math.round(Number(req.body.amount)*100),reference=String(req.body.reference||'').trim();
 if(!/^\d+$/.test(req.params.id)||!Number.isSafeInteger(cents)||cents<=0||cents>100000000||reference.length<6||reference.length>200||req.body.confirmedExternal!==true)return res.status(400).json({msg:'Confirma que el pago externo ya se realizó e indica importe y referencia.'});
 const c=await pool.connect();try{
  await c.query('BEGIN');
  await c.query('SELECT id FROM orders WHERE id=$1 FOR UPDATE',[req.params.id]);
  const result=await c.query('SELECT x.state,o.metodo_pago,o.dc_payment_state FROM coupon_subsidies x JOIN orders o ON o.id=x.order_id WHERE x.order_id=$1 FOR UPDATE OF x',[req.params.id]);
  const row=result.rows[0];if(!row||row.metodo_pago!=='stripe')throw Object.assign(Error('El pedido no corresponde a un subsidio Stripe.'),{statusCode:404});
  const prior=await c.query('SELECT id,order_id,amount FROM stripe_external_transfer_reports WHERE reference=$1',[reference]);
  if(prior.rows.length){if(String(prior.rows[0].order_id)!==req.params.id||Math.round(Number(prior.rows[0].amount)*100)!==cents)throw Object.assign(Error('La referencia corresponde a otro reporte.'),{statusCode:409});await c.query('COMMIT');return res.json({ok:true,replayed:true,reportId:prior.rows[0].id,reviewRequired:true,paymentExecuted:false});}
  const saved=await c.query('INSERT INTO stripe_external_transfer_reports(order_id,amount,reference,recorded_by,payment_state_snapshot,subsidy_state_snapshot) VALUES($1,$2,$3,$4,$5,$6) RETURNING id',[req.params.id,cents/100,reference,req.user.id,row.dc_payment_state,row.state]);
  await c.query('COMMIT');return res.status(201).json({ok:true,reportId:saved.rows[0].id,reviewRequired:true,paymentExecuted:false});
 }catch(e){await c.query('ROLLBACK');if(e.code==='23505')throw Object.assign(Error('La referencia ya está registrada.'),{statusCode:409});throw e;}finally{c.release();}
}));
router.post('/:id/commission-receipts',handle(async(req,res)=>{
 const amount=Math.round(Number(req.body.amount)*100)/100,reference=String(req.body.reference||'').trim();
 if(!/^\d+$/.test(req.params.id)||!Number.isFinite(amount)||amount<=0||reference.length<6||reference.length>200)return res.status(400).json({msg:'Indica el importe recibido y su referencia.'});
 const c=await pool.connect();try{await c.query('BEGIN');
 const locked=await c.query('SELECT x.*,o.metodo_pago FROM coupon_subsidies x JOIN orders o ON o.id=x.order_id WHERE x.order_id=$1 FOR UPDATE OF x',[req.params.id]);
 const prior=await c.query('SELECT order_id,amount FROM coupon_commission_receipts WHERE reference=$1',[reference]);
 if(prior.rows.length){if(String(prior.rows[0].order_id)!==req.params.id||Number(prior.rows[0].amount)!==amount)throw Object.assign(Error('Referencia de cobro ya registrada.'),{statusCode:409});await c.query('COMMIT');return res.json({ok:true,replayed:true});}
 const x=locked.rows[0],due=Number(x?.pricing_snapshot?.adminReceivable||0)-Number(x?.cash_commission_paid||0);
 if(!x||x.state!=='earned'||x.metodo_pago!=='efectivo'||Math.round(amount*100)>Math.round(due*100))throw Object.assign(Error('El cobro supera la comisión pendiente o el pedido fue revertido.'),{statusCode:409});
 await c.query('INSERT INTO coupon_commission_receipts(order_id,amount,reference,recorded_by) VALUES($1,$2,$3,$4)',[req.params.id,amount,reference,req.user.id]);await c.query('UPDATE coupon_subsidies SET cash_commission_paid=cash_commission_paid+$2,updated_at=now() WHERE order_id=$1',[req.params.id,amount]);await c.query('COMMIT');res.status(201).json({ok:true,externalTransfer:false});
 }catch(e){await c.query('ROLLBACK');if(e.code==='23505')throw Object.assign(Error('La referencia ya está registrada.'),{statusCode:409});throw e;}finally{c.release();}
}));
router.post('/settlements/batch',handle(async(req,res)=>{
 const {storeId,reference,entries}=req.body;const ref=String(reference||'').trim();
 if(!/^\d+$/.test(String(storeId))||ref.length<6||ref.length>160||!Array.isArray(entries)||!entries.length||entries.length>100)return res.status(400).json({msg:'Selecciona un comercio, hasta 100 pedidos y la referencia del pago realizado.'});
 const sorted=entries.map(e=>({id:String(e.orderId),cents:Math.round(Number(e.amount)*100)})).sort((a,b)=>Number(a.id)-Number(b.id));
 if(sorted.some(e=>!/^\d+$/.test(e.id)||!Number.isSafeInteger(e.cents)||e.cents<=0)||new Set(sorted.map(e=>e.id)).size!==sorted.length)return res.status(400).json({msg:'Importes o pedidos inválidos.'});
 const total=sorted.reduce((n,e)=>n+e.cents,0),c=await pool.connect();
 try{
 await c.query('BEGIN');
 // Serialize one merchant and reference globally, then recheck under the lock.
 await c.query('SELECT id FROM stores WHERE id=$1 FOR UPDATE',[storeId]);
 const prior=await c.query('SELECT id,store_id,amount FROM coupon_settlement_batches WHERE reference=$1',[ref]);
 if(prior.rows.length){const p=prior.rows[0],old=await c.query('SELECT order_id,amount FROM coupon_subsidy_settlements WHERE batch_id=$1 ORDER BY order_id',[p.id]);if(String(p.store_id)!==String(storeId)||Math.round(Number(p.amount)*100)!==total||JSON.stringify(old.rows.map(e=>({id:String(e.order_id),cents:Math.round(Number(e.amount)*100)})))!==JSON.stringify(sorted))throw Object.assign(Error('La referencia ya corresponde a otra liquidación.'),{statusCode:409});await c.query('COMMIT');return res.json({ok:true,replayed:true,batchId:p.id});}
 // Match refund webhook lock order: orders first, then subsidies, in ascending ID order.
 await c.query('SELECT id FROM orders WHERE id=ANY($1::bigint[]) ORDER BY id FOR UPDATE',[sorted.map(e=>e.id)]);
 const locked=await c.query(`SELECT x.*,o.metodo_pago,o.dc_payment_state,cs.settlement_difference FROM coupon_subsidies x JOIN orders o ON o.id=x.order_id LEFT JOIN checkout_sessions cs ON cs.order_id=x.order_id WHERE x.order_id=ANY($1::bigint[]) ORDER BY x.order_id FOR UPDATE OF x`,[sorted.map(e=>e.id)]);
 if(locked.rows.length!==sorted.length)throw Object.assign(Error('Hay pedidos que ya no están disponibles.'),{statusCode:409});
 for(let i=0;i<sorted.length;i++){const x=locked.rows[i],e=sorted[i];if(String(x.store_id)!==String(storeId)||x.state!=='earned'||x.metodo_pago==='stripe'||(x.metodo_pago!=='efectivo'&&(x.dc_payment_state!=='paid'||x.reconciliation_state!=='verified'||x.settlement_difference==null||Math.abs(Number(x.settlement_difference))>0.01))||e.cents>Math.round((Number(x.merchant_due)-Number(x.paid_amount))*100))throw Object.assign(Error('Un pedido requiere conciliación o su saldo cambió. Actualiza antes de registrar.'),{statusCode:409});}
 const id=require('crypto').randomUUID();await c.query('INSERT INTO coupon_settlement_batches(id,store_id,reference,amount,recorded_by) VALUES($1,$2,$3,$4,$5)',[id,storeId,ref,total/100,req.user.id]);
 for(const e of sorted){await c.query('INSERT INTO coupon_subsidy_settlements(order_id,amount,reference,recorded_by,batch_id) VALUES($1,$2,$3,$4,$5)',[e.id,e.cents/100,ref+' · DC-'+e.id,req.user.id,id]);await c.query('UPDATE coupon_subsidies SET paid_amount=paid_amount+$2,updated_at=now() WHERE order_id=$1',[e.id,e.cents/100]);}
 await c.query('COMMIT');res.status(201).json({ok:true,batchId:id,amount:total/100,externalTransfer:false});
 }catch(e){await c.query('ROLLBACK');if(e.code==='23505')throw Object.assign(Error('La referencia ya está registrada. Actualiza el gestor.'),{statusCode:409});throw e;}finally{c.release();}
}));
router.post('/:id/settlements',handle(async(req,res)=>{const amount=Math.round(Number(req.body.amount)*100)/100,reference=String(req.body.reference||'').trim();if(!/^\d+$/.test(req.params.id)||!Number.isFinite(amount)||amount<=0||reference.length<6||reference.length>200)return res.status(400).json({msg:'Indica el importe y la referencia de la liquidación externa.'});const c=await pool.connect();try{await c.query('BEGIN');const prior=await c.query('SELECT order_id,amount FROM coupon_subsidy_settlements WHERE reference=$1',[reference]);if(prior.rows.length){if(String(prior.rows[0].order_id)!==req.params.id||Number(prior.rows[0].amount)!==amount)throw Object.assign(Error('La referencia ya corresponde a otro registro.'),{statusCode:409});await c.query('COMMIT');return res.json({ok:true,replayed:true});}await c.query('SELECT id FROM orders WHERE id=$1 FOR UPDATE',[req.params.id]);const r=await c.query('SELECT x.*,o.metodo_pago,o.dc_payment_state,cs.settlement_difference FROM coupon_subsidies x JOIN orders o ON o.id=x.order_id LEFT JOIN checkout_sessions cs ON cs.order_id=x.order_id WHERE x.order_id=$1 FOR UPDATE OF x',[req.params.id]);const s=r.rows[0];if(!s||s.state!=='earned'||s.metodo_pago==='stripe'||(s.metodo_pago!=='efectivo'&&(s.dc_payment_state!=='paid'||s.reconciliation_state!=='verified'||s.settlement_difference==null||Math.abs(Number(s.settlement_difference))>0.01))||Math.round(amount*100)>Math.round((Number(s.merchant_due)-Number(s.paid_amount))*100))throw Object.assign(Error('El importe supera el saldo exigible del comercio.'),{statusCode:409});await c.query('INSERT INTO coupon_subsidy_settlements(order_id,amount,reference,recorded_by) VALUES($1,$2,$3,$4)',[req.params.id,amount,reference,req.user.id]);await c.query('UPDATE coupon_subsidies SET paid_amount=paid_amount+$2,updated_at=now() WHERE order_id=$1',[req.params.id,amount]);await c.query('COMMIT');res.status(201).json({ok:true,externalTransfer:false});}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}));module.exports=router;
