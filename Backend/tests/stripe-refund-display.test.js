const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
test('refunded Stripe orders hide collection codes while paid and cash orders keep them',async()=>{
 const src=fs.readFileSync(path.join(__dirname,'../../Frontend/services/stripeOrderState.js'),'utf8');
 const m=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
 const order={codigo_recogida:'QA',estado:'confirmado',metodo_pago:'stripe',dc_payment_state:'paid'};
 assert.equal(m.canShowPickupCode(order),true);
 assert.equal(m.canShowPickupCode({...order,dispute_review_required:true}),false);
 assert.equal(m.stripeRefundMessage({...order,dispute_review_required:true}).title,'Pago en disputa');
 for(const state of ['refunded','partially_refunded','refund_pending','refund_required']){assert.equal(m.canShowPickupCode({...order,dc_payment_state:state}),false);assert(m.stripeRefundMessage({dc_payment_state:state}));}
 assert.equal(m.canShowPickupCode({...order,metodo_pago:'efectivo',dc_payment_state:'cash_due'}),true);
 assert.equal(m.canShowPickupCode({...order,estado:'cancelado'}),false);
 assert.equal(m.canShowPickupCode({...order,estado:'recogido'}),false);
});
