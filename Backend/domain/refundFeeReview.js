'use strict';

// This is an assessment only: it never creates a refund or moves money.
function assessRefund({charge, fee, expectedAccount, expectedFeeCents, livemode}) {
  const id = value => typeof value === 'string' ? value : value && value.id;
  const money = value => Number.isSafeInteger(value) && value >= 0;
  if (!charge || !fee || !expectedAccount || !money(expectedFeeCents)) return { status: 'review', reason: 'missing_evidence' };
  if (charge.livemode !== livemode || fee.livemode !== livemode || charge.currency !== 'mxn' || fee.currency !== 'mxn' || id(fee.account) !== expectedAccount || id(fee.charge) !== charge.id || id(charge.application_fee) !== fee.id || fee.amount !== expectedFeeCents) return { status: 'review', reason: 'evidence_mismatch' };
  if (!money(charge.amount) || charge.amount === 0 || !money(charge.amount_refunded) || charge.amount_refunded > charge.amount || !money(fee.amount_refunded) || fee.amount_refunded > fee.amount) return { status: 'review', reason: 'invalid_amount' };
  if (charge.amount_refunded === 0) return { status: 'review', reason: 'no_customer_refund' };
  if (charge.amount_refunded !== charge.amount || !charge.refunded) return { status: 'review', reason: 'partial_refund' };
  if (fee.amount_refunded !== fee.amount || !fee.refunded) return { status: 'review', reason: 'platform_fee_not_refunded' };
  const refunds = charge.refunds;
  if (!refunds || refunds.has_more || !Array.isArray(refunds.data) || refunds.data.length === 0 ||
      refunds.data.some(r => r.status !== 'succeeded' || r.currency !== 'mxn' || id(r.charge) !== charge.id || !money(r.amount)) ||
      refunds.data.reduce((sum, r) => sum + r.amount, 0) !== charge.amount_refunded) return { status: 'review', reason: 'customer_refund_not_final' };
  return { status: 'matched', reason: null };
}

module.exports = { assessRefund };

