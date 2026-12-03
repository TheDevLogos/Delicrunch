function splitMoney(total,rule){
 const cents=Math.round(Number(total)*100);
 if(!Number.isSafeInteger(cents)||cents<=0)throw Error('Importe inválido para Split.');
 if(!rule||rule.verified!==true||!Number.isInteger(rule.rateBps)||!Number.isInteger(rule.fixedCents)||!Number.isInteger(rule.taxBps)||rule.rateBps<0||rule.fixedCents<0||rule.taxBps<0)throw Object.assign(Error('Falta verificar la tarifa de Mercado Pago para absorberla en el 18%.'),{statusCode:503});
 const gross=Math.round(cents*1800/10000),base=Math.round(cents*rule.rateBps/10000)+rule.fixedCents;
 const processing=base+Math.round(base*rule.taxBps/10000);
 if(processing>gross)throw Object.assign(Error('La tarifa de Mercado Pago supera el 18% para este importe.'),{statusCode:422});
 return {grossFee:gross/100,processingFee:processing/100,applicationFee:(gross-processing)/100,sellerNet:(cents-gross)/100};
}
module.exports={splitMoney};
