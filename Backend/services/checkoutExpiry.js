'use strict';

const pool = require('../db');
const connect = require('./stripeConnect');

async function expireCheckouts() {
  const client = await pool.connect();
  const expired = [];
  try {
    await client.query('BEGIN');
    const result = await client.query(
      "SELECT o.id,o.coupon_id,s.stripe_account_id,s.stripe_payment_intent_id FROM public.orders o JOIN public.checkout_sessions s ON s.order_id=o.id WHERE s.expires_at<=NOW() AND o.estado='pendiente' AND o.dc_payment_state='pending' FOR UPDATE OF o,s SKIP LOCKED LIMIT 30"
    );
    for (const order of result.rows) {
      await client.query(
        'UPDATE public.products p SET cantidad_disponible=p.cantidad_disponible+oi.cantidad FROM public.order_items oi WHERE oi.order_id=$1 AND oi.product_id=p.id',
        [order.id]
      );
      await client.query(
        "UPDATE public.orders SET estado='cancelado',dc_payment_state='expired',updated_at=NOW() WHERE id=$1",
        [order.id]
      );
      await client.query(
        "UPDATE public.checkout_sessions SET state='expired',updated_at=NOW() WHERE order_id=$1",
        [order.id]
      );
      if (order.coupon_id) {
        await client.query(
          "UPDATE public.user_coupons SET status=CASE WHEN expires_at>NOW() THEN 'active' ELSE 'expired' END,used_at=NULL,used_in_order_id=NULL WHERE id=$1 AND used_in_order_id=$2",
          [order.coupon_id, order.id]
        );
      }
      if (order.stripe_account_id && order.stripe_payment_intent_id) expired.push(order);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }

  if (process.env.STRIPE_SECRET_KEY) {
    for (const order of expired) {
      try {
        await connect.stripe().paymentIntents.cancel(
          order.stripe_payment_intent_id,
          {},
          { stripeAccount: order.stripe_account_id }
        );
      } catch (error) {
        if (!['payment_intent_unexpected_state', 'resource_missing'].includes(error && error.code)) {
          console.error('Stripe checkout expiry cancel failed', {
            orderId: order.id,
            requestId: error && error.requestId ? error.requestId : null,
            code: error && error.code ? error.code : null,
          });
        }
      }
    }
  }
}

function start() {
  const timer = setInterval(
    () => expireCheckouts().catch(error => console.error('Checkout expiry:', error.message)),
    30000
  );
  timer.unref();
  return timer;
}

module.exports = { expireCheckouts, start };
