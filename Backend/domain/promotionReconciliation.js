const {POLICY}=require('./promotionFunding');
const round=v=>Math.round(v*100)/100;
function reconcilePromotion(row,target,net){
 const snapshot={...row.pricing_snapshot};
 if(snapshot.policy===POLICY)return {difference:round(target-net),due:Number(row.merchant_due),snapshot};
 // Historical orders keep their original funding contract. Store the original
 // expectation once: a duplicate webhook must never approve a prior discrepancy.
 const expected=Number(snapshot.expectedAdminDue??row.merchant_due);
 snapshot.expectedAdminDue=expected;
 return {difference:round(target-net-expected),due:Math.max(0,round(target-net)),snapshot};
}
module.exports={reconcilePromotion};
