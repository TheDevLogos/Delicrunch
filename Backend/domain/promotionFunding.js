// Cash-funded promotions are reconciled separately from Stripe Connect charges.
// New records use the current 20/80 platform-to-merchant policy; older snapshots
// remain historical and are handled by promotionReconciliation.
const POLICY='gross20-recovery80-v2';
function cashRecoveryQuote(gross,discount){
 const g=Math.round(Number(gross)*100),d=Math.round(Number(discount)*100);
 if(!Number.isSafeInteger(g)||!Number.isSafeInteger(d)||g<=0||d<0||d>g)throw Error('Cupón con importe inválido.');
 const p=g-d,commission=Math.round(g*2000/10000),deduction=Math.round(d*2000/10000),recovery=d-deduction,offset=Math.min(commission,recovery);
 return {policy:POLICY,grossFee:commission/100,processingFee:0,processingTax:0,applicationFee:0,sellerNet:p/100,adminDue:(recovery-offset)/100,netRecovery:recovery/100,recoveryDeduction:deduction/100,commissionOffset:offset/100,adminReceivable:Math.max(0,commission-recovery)/100,merchantFinal:(p-commission+recovery)/100};
}
// Planning only: this does not authorize or execute a transfer.
// Preserve the existing cash policy as the merchant's final entitlement.
function stripeFundedQuote(gross, discount) {
 const cash = cashRecoveryQuote(gross, discount);
 const grossCents = Math.round(Number(gross)*100), discountCents = Math.round(Number(discount)*100);
 const customerCents = grossCents-discountCents;
 const feeCents = Math.round(customerCents*2000/10000);
 const receivedCents = customerCents-feeCents;
 const targetCents = Math.round(cash.merchantFinal*100);
 const supplementCents = targetCents-receivedCents;
 if (supplementCents < 0) throw Error('La compensación del comercio no puede ser negativa.');
 return {policy:POLICY, grossCents, discountCents, customerCents, feeCents, receivedCents, targetCents, supplementCents};
}
// Frozen server-side snapshot for a future externally settled Stripe subsidy.
function stripeFundedSnapshot(gross, discount) {
 const q = stripeFundedQuote(gross, discount);
 return {policy: POLICY, settlementMethod:'external', grossPrice:q.grossCents/100,
  customerPaid:q.customerCents/100, applicationFee:q.feeCents/100,
  merchantChargedNet:q.receivedCents/100, merchantFinal:q.targetCents/100,
  netRecovery:q.supplementCents/100, adminDue:q.supplementCents/100,
  adminReceivable:0, reconciliationState:'pending'};
}
module.exports={cashRecoveryQuote,stripeFundedQuote,stripeFundedSnapshot,POLICY};
