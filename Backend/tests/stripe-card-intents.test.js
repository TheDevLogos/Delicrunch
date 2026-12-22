'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const order = { id: 23, user_id: 46, store_id: 17, email: 'buyer@example.invalid', total: 10, estado: 'pendiente', dc_payment_state: 'pending', session_state: 'pending', expires_at: new Date(Date.now() + 300000), stripe_account_id: 'acct_test', stripe_customer_id: 'cus_test', stripe_payment_intent_id: null, platform_fee_cents: 200, external_reference: 'test-ref', save_payment_method: false };
const pool = { query: async sql => {
  if (sql.includes('JOIN public.checkout_sessions')) return { rows: [order] };
  if (sql.includes('UPDATE public.checkout_sessions')) return { rows: [{ order_id: 23 }] };
  if (sql.includes('SELECT email FROM')) return { rows: [{ email: order.email }] };
  throw new Error('Unexpected query');
}};
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const connect = require('../services/stripeConnect');
const calls = [];
connect.assertEnabled = () => {};
connect.forStore = async () => ({ stripe_account_id: 'acct_test', active: true, charges_enabled: true, payouts_enabled: true, details_submitted: true });
connect.ensureCustomer = async () => 'cus_test';
connect.createCustomerSession = async () => ({ secret: 'test_session' });
connect.stripe = () => ({
  paymentIntents: { create: async (params, options) => { calls.push({ kind: 'payment', params, options }); return { id: 'pi_test', client_secret: 'test_secret', status: 'requires_payment_method' }; } },
  setupIntents: { create: async (params, options) => { calls.push({ kind: 'setup', params, options }); return { client_secret: 'test_setup' }; } },
});
const router = require('../routes/checkoutRoutes');
async function invoke(path, req) {
  const route = router.stack.find(layer => layer.route?.path === path).route;
  const handler = route.stack[route.stack.length - 1].handle;
  let response;
  await handler(req, { json(data) { response = data; return this; } }, error => { throw error; });
  return response;
}
test('payment and saved-card setup use the supported card restriction on the connected account', async () => {
  await invoke('/orders/:id/payment-intent', { params: { id: '23' }, user: { id: 46 }, body: { surface: 'web' } });
  await invoke('/card-setup', { body: { surface: 'web', storeId: 17 }, user: { id: 46 } });
  assert.equal(calls.length, 2);
  for (const call of calls) {
    assert.deepEqual(call.params.allowed_payment_method_types, ['card']);
    assert.equal(call.params.payment_method_types, undefined);
    assert.equal(call.options.stripeAccount, 'acct_test');
  }
  assert.equal(calls[0].params.amount, 1000);
  assert.equal(calls[0].params.application_fee_amount, 200);
  assert.equal(calls[0].options.idempotencyKey, 'delicrunch-order-23-direct-v1');
});
