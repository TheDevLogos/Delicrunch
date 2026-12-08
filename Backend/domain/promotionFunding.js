function fundedQuote(gross,discount,rule){const g=Math.round(Number(gross)*100),d=Math.round(Number(discount)*100),p=g-d;if(!Number.isSafeInteger(g)||!Number.isSafeInteger(d)||d<0||p<=0)throw Error('Importe de promoción inválido.');if(!rule||rule.verified!==true||!['rateBps','fixedCents','taxBps'].every(k=>Number.isSafeInteger(rule[k])&&rule[k]>=0))throw Object.assign(Error('Falta verificar la tarifa de Mercado Pago.'),{statusCode:503});const commission=Math.round(g*1800/10000),base=Math.round(p*rule.rateBps/10000)+rule.fixedCents,fee=base+Math.round(base*rule.taxBps/10000);if(fee>=p)throw Error('La tarifa supera el pago.');const seller=g-commission,application=Math.max(0,p-fee-seller),due=Math.max(0,seller-(p-fee-application));return {grossFee:commission/100,processingFee:fee/100,applicationFee:application/100,sellerNet:seller/100,adminDue:due/100};}
module.exports={fundedQuote};

// New orders only. Preserve gross 18% on the DeliPack price before the coupon.
// MP processing (including the provider's configured tax) is absorbed in that 18%.
const POLICY='gross18-recovery82-v1';
function recoveryBase(gross,discount){
 const g=Math.round(Number(gross)*100),d=Math.round(Number(discount)*100);
 if(!Number.isSafeInteger(g)||!Number.isSafeInteger(d)||g<=0||d<=0||d>g)throw Error('Cupón con importe inválido.');
 const commission=Math.round(g*1800/10000),deduction=Math.round(d*1800/10000);
 return {g,d,p:g-d,commission,deduction,recovery:d-deduction};
}
function recoveryQuote(gross,discount,rule){
 const b=recoveryBase(gross,discount);
 if(!rule||rule.verified!==true||!['rateBps','fixedCents','taxBps'].every(k=>Number.isSafeInteger(rule[k])&&rule[k]>=0))throw Object.assign(Error('Falta verificar la tarifa de Mercado Pago.'),{statusCode:503});
 const feeBase=Math.round(b.p*rule.rateBps/10000)+rule.fixedCents,tax=Math.round(feeBase*rule.taxBps/10000),fee=feeBase+tax;
 if(b.p<=0||fee>b.commission||b.commission>=b.p)throw Object.assign(Error('Este cupón requiere pago al recoger: el importe electrónico no cubre la comisión y la tarifa verificadas.'),{statusCode:422});
 return {policy:POLICY,grossFee:b.commission/100,processingFee:fee/100,processingTax:tax/100,applicationFee:(b.commission-fee)/100,sellerNet:(b.p-b.commission)/100,adminDue:b.recovery/100,netRecovery:b.recovery/100,recoveryDeduction:b.deduction/100,commissionOffset:0,adminReceivable:0,merchantFinal:(b.p-b.commission+b.recovery)/100};
}
function cashRecoveryQuote(gross,discount){
 const b=recoveryBase(gross,discount),offset=Math.min(b.commission,b.recovery);
 return {policy:POLICY,grossFee:b.commission/100,processingFee:0,processingTax:0,applicationFee:0,sellerNet:b.p/100,adminDue:(b.recovery-offset)/100,netRecovery:b.recovery/100,recoveryDeduction:b.deduction/100,commissionOffset:offset/100,adminReceivable:Math.max(0,b.commission-b.recovery)/100,merchantFinal:(b.p-b.commission+b.recovery)/100};
}
Object.assign(module.exports,{recoveryQuote,cashRecoveryQuote,POLICY});
