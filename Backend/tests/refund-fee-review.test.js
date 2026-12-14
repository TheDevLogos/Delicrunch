const {test} = require('node:test');
const assert = require('node:assert/strict');
const {assessRefund} = require('../domain/refundFeeReview');
const fixture = () => ({expectedAccount:'acct_test',expectedFeeCents:1500,livemode:false,charge:{id:'ch_test',application_fee:'fee_test',amount:7500,amount_refunded:7500,refunded:true,currency:'mxn',livemode:false,refunds:{has_more:false,data:[{status:'succeeded',currency:'mxn',charge:'ch_test',amount:7500}]}},fee:{id:'fee_test',charge:'ch_test',account:'acct_test',amount:1500,amount_refunded:1500,refunded:true,currency:'mxn',livemode:false}});
test('matches only a fully refunded charge and fee',()=>assert.equal(assessRefund(fixture()).status,'matched'));
test('flags unreversed platform fee',()=>{const x=fixture();x.fee.amount_refunded=0;x.fee.refunded=false;assert.equal(assessRefund(x).reason,'platform_fee_not_refunded')});
test('flags partial customer refunds',()=>{const x=fixture();x.charge.amount_refunded=2500;x.charge.refunded=false;assert.equal(assessRefund(x).reason,'partial_refund')});
test('rejects a different merchant or environment',()=>{const x=fixture();x.fee.account='acct_other';assert.equal(assessRefund(x).reason,'evidence_mismatch');const y=fixture();y.charge.livemode=true;assert.equal(assessRefund(y).reason,'evidence_mismatch')});
test('fails closed for missing and malformed amounts',()=>{assert.equal(assessRefund({}).reason,'missing_evidence');const x=fixture();x.fee.amount_refunded=1501;assert.equal(assessRefund(x).reason,'invalid_amount')});
