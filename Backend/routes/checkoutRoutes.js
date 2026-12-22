'use strict';

const router = require('express').Router();
const crypto = require('crypto');
const pool = require('../db');
const protect = require('../middleware/authMiddleware');
const handle = require('../middleware/asyncHandler');
const connect = require('../services/stripeConnect');
const { assessRefund } = require('../domain/refundFeeReview');

function invalid(message, statusCode = 400) {
  return Object.assign(new Error(message), { statusCode });
}

function customerPaymentMethods(list) {
  return (list.data || []).map(method => ({
    id: method.id,
    brand: method.card && method.card.brand ? method.card.brand : '',
    last4: method.card && method.card.last4 ? method.card.last4 : '',
    exp_month: method.card && method.card.exp_month ? method.card.exp_month : null,
    exp_year: method.card && method.card.exp_year ? method.card.exp_year : null,
  }));
}

async function getCustomerLink(userId, accountId) {
  const result = await pool.query(
    'SELECT customer_id FROM public.stripe_customer_links WHERE user_id=$1 AND stripe_account_id=$2',
    [userId, accountId]
  );
  return result.rows[0] && result.rows[0].customer_id ? result.rows[0].customer_id : null;
}

async function refreshRefundFeeReview(accountId, chargeId, livemode) {
  if (!accountId || !chargeId) return;
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [accountId + ':' + chargeId]);
  const stripe = connect.stripe();
  const charge = await stripe.charges.retrieve(chargeId, {}, { stripeAccount: accountId });
  const paymentIntentId = typeof charge.payment_intent === 'string' ? charge.payment_intent : charge.payment_intent?.id;
  if (!paymentIntentId) { await client.query('COMMIT'); return; }
  const result = await client.query('SELECT order_id,platform_fee_cents FROM public.checkout_sessions WHERE stripe_payment_intent_id=$1 AND stripe_account_id=$2', [paymentIntentId, accountId]);
  if (!result.rows[0]) { await client.query('COMMIT'); return; }
  // Retrieve refund evidence explicitly; Charge responses may omit the embedded list.
  charge.refunds = await stripe.refunds.list({ charge: chargeId, limit: 100 }, { stripeAccount: accountId });
  const feeId = typeof charge.application_fee === 'string' ? charge.application_fee : charge.application_fee?.id;
  const fee = feeId ? await stripe.applicationFees.retrieve(feeId) : null;
  const review = assessRefund({charge, fee, expectedAccount: accountId, expectedFeeCents: Number(result.rows[0].platform_fee_cents), livemode});
  await client.query(`INSERT INTO public.stripe_refund_fee_review (order_id,stripe_account_id,charge_id,fee_id,status,reason,charge_refunded_cents,fee_refunded_cents,checked_at)
  VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW()) ON CONFLICT (order_id) DO UPDATE SET
  status=EXCLUDED.status,reason=EXCLUDED.reason,fee_id=EXCLUDED.fee_id,
  charge_refunded_cents=EXCLUDED.charge_refunded_cents,fee_refunded_cents=EXCLUDED.fee_refunded_cents,checked_at=NOW()`,
  [result.rows[0].order_id,accountId,chargeId,feeId||null,review.status,review.reason,charge.amount_refunded,fee?.amount_refunded ?? null]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
async function reconcilePaymentIntent(paymentIntent, accountId, eventId = null) {
  if (!paymentIntent || !paymentIntent.id || !paymentIntent.metadata || !paymentIntent.metadata.order_id || !accountId) return { ignored: true };
  const orderId = Number(paymentIntent.metadata.order_id);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) return { ignored: true };

  const client = await pool.connect();
  let lateRefund = null;
  try {
    await client.query('BEGIN');
    const result = await client.query(
      'SELECT o.*,cs.expires_at,cs.stripe_account_id,cs.stripe_customer_id,cs.stripe_payment_intent_id,cs.platform_fee_cents,cs.state AS session_state FROM public.orders o JOIN public.checkout_sessions cs ON cs.order_id=o.id WHERE o.id=$1 FOR UPDATE OF o,cs',
      [orderId]
    );
    const order = result.rows[0];
    if (!order) {
      await client.query('ROLLBACK');
      return { ignored: true };
    }

    const expectedFee = Number(order.platform_fee_cents || 0);
    const providerFee = Number(paymentIntent.application_fee_amount || 0);
    if (String(order.stripe_account_id) !== String(accountId)
      || String(paymentIntent.metadata.order_id) !== String(order.id)
      || String(paymentIntent.metadata.user_id) !== String(order.user_id)
      || String(paymentIntent.metadata.store_id) !== String(order.store_id)
      || Number(paymentIntent.amount) !== connect.cents(order.total)
      || String(paymentIntent.currency).toLowerCase() !== 'mxn'
      || providerFee !== expectedFee
      || (order.stripe_payment_intent_id && String(order.stripe_payment_intent_id) !== String(paymentIntent.id))) {
      throw invalid('El pago recibido no coincide con el pedido.', 409);
    }

    // Refund progress is monotonic even when Stripe retries older payment events.
    if (['refunded', 'partially_refunded', 'refund_pending'].includes(order.dc_payment_state)) {
      await client.query('COMMIT');
      return { ok: true, ignored: true, reason: 'refund_in_progress_or_complete' };
    }

    await client.query(
      'INSERT INTO public.checkout_payment_events(payment_id,order_id,amount,state) VALUES($1,$2,$3,$4) ON CONFLICT(payment_id) DO UPDATE SET state=EXCLUDED.state',
      [paymentIntent.id, order.id, Number(order.total), paymentIntent.status]
    );

    if (paymentIntent.status === 'succeeded') {
      const expired = order.dc_payment_state !== 'paid' && new Date(order.expires_at).getTime() <= Date.now();
      const alreadyExpired = order.estado === 'cancelado'
        || order.dc_payment_state === 'expired'
        || order.session_state === 'expired'
        || expired;
      if (alreadyExpired) {
        await client.query(
          "UPDATE public.orders SET dc_payment_state='refund_required',updated_at=NOW() WHERE id=$1",
          [order.id]
        );
        await client.query(
          "UPDATE public.checkout_sessions SET state='refund_required',payment_id=$2,updated_at=NOW() WHERE order_id=$1",
          [order.id, paymentIntent.id]
        );
        await client.query(
          "INSERT INTO public.notifications(user_id,tipo,titulo,mensaje,data,event_key) SELECT id,'pago','Pago recibido después del vencimiento','No recojas este pack. Se está procesando la devolución del pago.',jsonb_build_object('type',CASE WHEN rol='admin' THEN 'admin_order' ELSE 'buyer_order' END,'orderId',$1::bigint),'stripe-late-payment:'||$2::text FROM public.users WHERE rol='admin' OR id=$3 ON CONFLICT(user_id,event_key) DO NOTHING",
          [order.id, paymentIntent.id, order.user_id]
        );
        lateRefund = { paymentIntentId: paymentIntent.id, accountId };
      } else if (order.dc_payment_state !== 'paid') {
        await client.query(
          "UPDATE public.orders SET dc_payment_state='paid',estado=CASE WHEN estado='pendiente' THEN 'confirmado' ELSE estado END,updated_at=NOW() WHERE id=$1",
          [order.id]
        );
        await client.query(
          "UPDATE public.checkout_sessions SET state='paid',payment_id=$2,updated_at=NOW() WHERE order_id=$1",
          [order.id, paymentIntent.id]
        );
        // A successful intent confirms the charge, not the actual balance movements,
        // processing fees or payout. Funded subsidies remain pending reconciliation.
      }
    } else if (paymentIntent.status === 'canceled') {
      await client.query(
        "UPDATE public.checkout_sessions SET state='payment_canceled',updated_at=NOW() WHERE order_id=$1 AND state<>'paid'",
        [order.id]
      );
    } else if (paymentIntent.status === 'requires_payment_method'
      || paymentIntent.status === 'requires_action'
      || paymentIntent.status === 'processing') {
      await client.query(
        "UPDATE public.checkout_sessions SET state='payment_pending',payment_id=$2,updated_at=NOW() WHERE order_id=$1 AND state<>'paid'",
        [order.id, paymentIntent.id]
      );
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  if (lateRefund) {
    try {
      const refund = await connect.stripe().refunds.create({
        payment_intent: lateRefund.paymentIntentId,
        refund_application_fee: true,
        reason: 'requested_by_customer',
      }, {
        stripeAccount: lateRefund.accountId,
        idempotencyKey: 'delicrunch-late-refund-' + lateRefund.paymentIntentId,
      });
      const state = refund.status === 'succeeded' ? 'refunded' : 'refund_pending';
      await pool.query('UPDATE public.orders SET dc_payment_state=$2,updated_at=NOW() WHERE id=$1', [orderId, state]);
      await pool.query('UPDATE public.checkout_sessions SET state=$2,updated_at=NOW() WHERE order_id=$1', [orderId, state]);
    } catch (error) {
      console.error('Stripe late refund failed', { paymentIntentId: lateRefund.paymentIntentId, requestId: error && error.requestId ? error.requestId : null });
      throw connect.safeProviderError(error, 'No se pudo confirmar la devolución automática. Administración debe revisar el pago.');
    }
  }

  if (eventId) {
    await pool.query(
      'INSERT INTO public.stripe_webhook_events(event_id,event_type) VALUES($1,$2) ON CONFLICT(event_id) DO NOTHING',
      [eventId, 'payment_intent.' + paymentIntent.status]
    );
  }
  return { ok: true, status: paymentIntent.status };
}

router.get('/capabilities', protect, handle(async (req, res) => {
  const result = {
    stripeEnabled: false,
    cardPayments: false,
    savedCards: false,
    currency: 'MXN',
    reason: 'Los pagos electrónicos se habilitarán al terminar la configuración de Stripe.',
  };
  if (!connect.configured() || !req.query.storeId) return res.json(result);
  if (req.query.total !== undefined && Number.isFinite(Number(req.query.total)) && Math.round(Number(req.query.total) * 100) < connect.MINIMUM_CHARGE_CENTS) {
    return res.json({ ...result, reason: 'El pago con tarjeta requiere un total mínimo de $10 MXN. Elige efectivo para importes menores.', minimumOnlineAmountUnsupported: true });
  }
  if (Number(req.query.adminCouponFunding || 0) > 0 && !(process.env.NODE_ENV === 'test' && process.env.STRIPE_FUNDED_COUPON_TEST === 'true' && connect.modeFromSecret() === 'test')) {
    return res.json({ ...result, reason: 'Los cupones financiados por Administración deben pagarse al recoger por ahora.', adminCouponFundingUnsupported: true });
  }
  try {
    const account = await connect.forStore(req.query.storeId);
    const ready = connect.accountReady(account);
    return res.json({
      stripeEnabled: ready,
      cardPayments: ready,
      savedCards: ready,
      connectedAccountReady: ready,
      platformPercent: 20,
      merchantPercent: 80,
      processingFeesPaidBy: 'platform',
      currency: 'MXN',
      reason: ready ? null : 'El comercio debe terminar la verificación de su cuenta de Stripe.',
    });
  } catch (error) {
    return res.json({
      ...result,
      reason: error.statusCode === 409 ? error.message : 'Este comercio todavía no puede recibir pagos en línea.',
    });
  }
}));

router.get('/sellers', protect, handle(async (_req, res) => {
  if (!connect.configured()) return res.json({ split: false, stores: [] });
  const result = await pool.query(
    'SELECT s.id,s.nombre_comercio FROM public.stores s JOIN public.stripe_connected_accounts c ON c.store_id=s.id WHERE s.activo=true AND c.active=true AND c.livemode=$1 AND c.charges_enabled=true AND c.payouts_enabled=true AND c.details_submitted=true ORDER BY s.nombre_comercio',
    [connect.modeFromSecret() === 'live']
  );
  return res.json({ split: true, stores: result.rows });
}));

router.post('/orders/:id/payment-intent', protect, handle(async (req, res) => {
  connect.assertEnabled();
  if (!/^\d+$/.test(String(req.params.id || ''))) throw invalid('Pedido no válido.');
  const result = await pool.query(
    'SELECT o.*,u.email,cs.external_reference,cs.expires_at,cs.stripe_account_id,cs.stripe_customer_id,cs.stripe_payment_intent_id,cs.platform_fee_cents,cs.save_payment_method,cs.state AS session_state FROM public.orders o JOIN public.users u ON u.id=o.user_id JOIN public.checkout_sessions cs ON cs.order_id=o.id WHERE o.id=$1 AND o.user_id=$2 AND o.metodo_pago=$3',
    [req.params.id, req.user.id, 'stripe']
  );
  const order = result.rows[0];
  if (!order || order.estado !== 'pendiente' || order.dc_payment_state !== 'pending' || order.session_state === 'expired') {
    throw invalid('Esta reserva no admite otro intento de pago.', 409);
  }
  if (new Date(order.expires_at).getTime() <= Date.now()) throw invalid('El tiempo para pagar esta reserva terminó.', 409);
  if (Number(order.admin_coupon_funding || 0) > 0 && !(process.env.NODE_ENV === 'test' && process.env.STRIPE_FUNDED_COUPON_TEST === 'true' && connect.modeFromSecret() === 'test')) throw invalid('Los cupones financiados por Administración no admiten pago en línea por ahora.', 409);
  if (!order.stripe_account_id) throw invalid('El comercio no tiene una cuenta de Stripe vinculada.', 409);

  const connection = await connect.forStore(order.store_id);
  if (String(connection.stripe_account_id) !== String(order.stripe_account_id) || !connect.accountReady(connection)) {
    throw invalid('La cuenta de cobro del comercio necesita una actualización.', 409);
  }

  const quote = connect.quote(order.total);
  if (Number(order.platform_fee_cents) !== quote.platformFeeCents) {
    throw invalid('El importe de la comisión no coincide con la reserva. Crea una nueva reserva.', 409);
  }

  const customerId = order.stripe_customer_id
    || await connect.ensureCustomer(req.user.id, order.stripe_account_id, order.email);
  let intent = null;
  if (order.stripe_payment_intent_id) {
    try {
      intent = await connect.stripe().paymentIntents.retrieve(
        order.stripe_payment_intent_id,
        {},
        { stripeAccount: order.stripe_account_id }
      );
    } catch (error) {
      throw connect.safeProviderError(error, 'No se pudo recuperar el intento de pago. Intenta de nuevo.');
    }
    if (intent.status === 'canceled') throw invalid('El intento de pago anterior se canceló. Vuelve a crear la reserva.', 409);
  } else {
    const params = {
      amount: quote.amountCents,
      currency: 'mxn',
      customer: customerId,
      allowed_payment_method_types: ['card'],
      description: 'Reserva DeliCrunch DC-' + String(order.id),
      receipt_email: order.email || undefined,
      metadata: {
        order_id: String(order.id),
        user_id: String(req.user.id),
        store_id: String(order.store_id),
        external_reference: order.external_reference,
      },
      application_fee_amount: quote.platformFeeCents,
    };
    if (order.save_payment_method === true) params.setup_future_usage = 'off_session';
    try {
      intent = await connect.stripe().paymentIntents.create(params, {
        stripeAccount: order.stripe_account_id,
        idempotencyKey: 'delicrunch-order-' + String(order.id) + '-direct-v1',
      });
    } catch (error) {
      throw connect.safeProviderError(error, 'Stripe no pudo iniciar el pago. Intenta de nuevo.');
    }
  }

  const saved = await pool.query(
    "UPDATE public.checkout_sessions SET stripe_customer_id=$2,stripe_payment_intent_id=$3,payment_id=$3,platform_fee_cents=$4,payment_channel=$5,state=$6,updated_at=NOW() WHERE order_id=$1 AND state<>'expired' AND expires_at>NOW() RETURNING order_id",
    [order.id, customerId, intent.id, quote.platformFeeCents, 'stripe_card', intent.status === 'succeeded' ? 'paid' : intent.status]
  );
  if (!saved.rows.length) {
    if (intent.status !== 'succeeded') {
      await connect.stripe().paymentIntents.cancel(intent.id, {}, { stripeAccount: order.stripe_account_id }).catch(() => {});
    } else {
      await reconcilePaymentIntent(intent, order.stripe_account_id);
    }
    throw invalid('El tiempo para pagar esta reserva terminó.', 409);
  }

  if (intent.status === 'succeeded') await reconcilePaymentIntent(intent, order.stripe_account_id);
  const isWeb = req.body && req.body.surface === 'web';
  const [ephemeralKey, customerSession] = await Promise.all([
    isWeb ? Promise.resolve(null) : connect.createEphemeralKey(customerId, order.stripe_account_id),
    isWeb ? connect.createCustomerSession(customerId, order.stripe_account_id, order.save_payment_method === true) : Promise.resolve(null),
  ]);
  return res.json({
    clientSecret: intent.client_secret,
    customerId,
    customerEphemeralKeySecret: ephemeralKey && ephemeralKey.secret,
    customerSessionClientSecret: customerSession && customerSession.client_secret,
    stripeAccountId: order.stripe_account_id,
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
    alreadyPaid: intent.status === 'succeeded',
    amount: Number(order.total),
    currency: 'MXN',
    savePaymentMethod: order.save_payment_method === true,
  });
}));

router.post('/orders/:id/sync', protect, handle(async (req, res) => {
  connect.assertEnabled();
  const result = await pool.query(
    'SELECT cs.stripe_account_id,cs.stripe_payment_intent_id FROM public.checkout_sessions cs JOIN public.orders o ON o.id=cs.order_id WHERE cs.order_id=$1 AND cs.user_id=$2 AND o.metodo_pago=$3',
    [req.params.id, req.user.id, 'stripe']
  );
  const session = result.rows[0];
  if (!session) return res.sendStatus(404);
  if (session.stripe_payment_intent_id) {
    let intent;
    try {
      intent = await connect.stripe().paymentIntents.retrieve(
        session.stripe_payment_intent_id,
        {},
        { stripeAccount: session.stripe_account_id }
      );
    } catch (error) {
      throw connect.safeProviderError(error, 'No se pudo consultar Stripe. Intenta de nuevo.');
    }
    await reconcilePaymentIntent(intent, session.stripe_account_id);
  }
  const current = await pool.query(
    'SELECT dc_payment_state,estado FROM public.orders WHERE id=$1 AND user_id=$2',
    [req.params.id, req.user.id]
  );
  return res.json({ ok: true, ...(current.rows[0] || {}) });
}));

router.get('/cards', protect, handle(async (req, res) => {
  if (!connect.configured()) return res.json({ cards: [], enabled: false });
  if (!req.query.storeId) return res.json({ cards: [], enabled: false, selectStore: true });
  let account;
  try {
    account = await connect.forStore(req.query.storeId);
  } catch (error) {
    return res.json({ cards: [], enabled: false, reason: error.message });
  }
  if (!connect.accountReady(account)) return res.json({ cards: [], enabled: false, reason: 'El comercio todavía no puede recibir pagos.' });
  const customerId = await getCustomerLink(req.user.id, account.stripe_account_id);
  if (!customerId) return res.json({ cards: [], enabled: true });
  try {
    const list = await connect.stripe().paymentMethods.list(
      { customer: customerId, type: 'card' },
      { stripeAccount: account.stripe_account_id }
    );
    return res.json({ enabled: true, cards: customerPaymentMethods(list) });
  } catch (error) {
    throw connect.safeProviderError(error, 'No se pudieron consultar las tarjetas guardadas.');
  }
}));

router.post('/card-setup', protect, handle(async (req, res) => {
  connect.assertEnabled();
  if (!req.body || !req.body.storeId) throw invalid('Selecciona el comercio para guardar una tarjeta.');
  const account = await connect.forStore(req.body.storeId);
  if (!connect.accountReady(account)) throw invalid('El comercio todavía no puede recibir pagos.', 409);
  const user = await pool.query('SELECT email FROM public.users WHERE id=$1', [req.user.id]);
  const customerId = await connect.ensureCustomer(req.user.id, account.stripe_account_id, user.rows[0] && user.rows[0].email);
  const isWeb = req.body.surface === 'web';
  const [ephemeralKey, customerSession] = await Promise.all([
    isWeb ? Promise.resolve(null) : connect.createEphemeralKey(customerId, account.stripe_account_id),
    isWeb ? connect.createCustomerSession(customerId, account.stripe_account_id, true) : Promise.resolve(null),
  ]);
  let setupIntent;
  try {
    setupIntent = await connect.stripe().setupIntents.create({
      customer: customerId,
      usage: 'off_session',
      allowed_payment_method_types: ['card'],
      metadata: {
        delicrunch_user_id: String(req.user.id),
        store_id: String(req.body.storeId),
      },
    }, {
      stripeAccount: account.stripe_account_id,
      idempotencyKey: 'delicrunch-card-setup-' + crypto.randomUUID(),
    });
  } catch (error) {
    throw connect.safeProviderError(error, 'Stripe no pudo preparar el guardado seguro de la tarjeta.');
  }
  return res.json({
    setupIntentClientSecret: setupIntent.client_secret,
    customerId,
    customerEphemeralKeySecret: ephemeralKey && ephemeralKey.secret,
    customerSessionClientSecret: customerSession && customerSession.client_secret,
    stripeAccountId: account.stripe_account_id,
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
  });
}));

router.delete('/cards/:id', protect, handle(async (req, res) => {
  if (!/^[a-zA-Z0-9_]+$/.test(String(req.params.id || '')) || !req.query.storeId) throw invalid('Tarjeta o comercio no válido.');
  const account = await connect.forStore(req.query.storeId);
  const customerId = await getCustomerLink(req.user.id, account.stripe_account_id);
  if (!customerId) return res.sendStatus(404);
  try {
    const method = await connect.stripe().paymentMethods.retrieve(
      req.params.id,
      {},
      { stripeAccount: account.stripe_account_id }
    );
    if (method.customer !== customerId) return res.sendStatus(404);
    await connect.stripe().paymentMethods.detach(
      req.params.id,
      {},
      { stripeAccount: account.stripe_account_id }
    );
    return res.json({ ok: true });
  } catch (error) {
    if (error && error.statusCode) throw error;
    throw connect.safeProviderError(error, 'No se pudo eliminar la tarjeta guardada.');
  }
}));

router.post('/webhook', async (req, res) => {
  if (!process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET || !req.rawBody) return res.sendStatus(400);
  let event;
  let source;
  const secrets = [
    ['connected', process.env.STRIPE_WEBHOOK_SECRET],
    ['platform', process.env.STRIPE_PLATFORM_WEBHOOK_SECRET],
    ['platform_v2', process.env.STRIPE_PLATFORM_V2_WEBHOOK_SECRET],
  ].filter(([, secret]) => /^whsec_/.test(secret || ''));
  for (const [scope, secret] of secrets) {
    try {
      try {
        event = connect.stripe().webhooks.constructEvent(req.rawBody, req.headers['stripe-signature'], secret);
      } catch (error) {
        if (scope !== 'platform' && scope !== 'platform_v2') throw error;
        event = connect.stripe().parseEventNotification(req.rawBody, req.headers['stripe-signature'], secret);
      }
      source = scope;
      break;
    } catch (_error) { /* Try the other explicitly configured endpoint secret. */ }
  }
  if (!event) return res.status(400).send('Firma de Stripe inválida.');
  if (source === 'platform_v2' && event.object !== 'v2.core.event') return res.sendStatus(400);
  if ((source === 'platform' || source === 'platform_v2') && event.account) return res.status(400).send('Origen de evento incorrecto.');
  if (source === 'connected' && process.env.STRIPE_PLATFORM_WEBHOOK_SECRET && !event.account) return res.status(400).send('Origen de evento incorrecto.');

  if (Boolean(event.livemode) !== (connect.modeFromSecret() === 'live')) return res.status(400).send('Ambiente de Stripe incorrecto.');

  try {
    if (event.id) {
      const existing = await pool.query('SELECT event_id FROM public.stripe_webhook_events WHERE event_id=$1', [event.id]);
      if (existing.rows.length) return res.sendStatus(200);
    }

    const accountV2Events = new Set([
      'v2.core.account.updated',
      'v2.core.account[configuration.merchant].capability_status_updated',
      'v2.core.account[configuration.recipient].capability_status_updated',
      'v2.core.account[requirements].updated',
      'v2.core.account.closed',
    ]);
    if (accountV2Events.has(event.type)) {
      if (!['platform', 'platform_v2'].includes(source) || event.object !== 'v2.core.event'
        || event.related_object?.type !== 'v2.core.account'
        || !/^acct_[a-zA-Z0-9]+$/.test(event.related_object?.id || '')) return res.sendStatus(400);
      const accountId = event.related_object.id;
      const linked = await pool.query(
        'SELECT stripe_account_id FROM public.stripe_connected_accounts WHERE stripe_account_id=$1 AND livemode=$2',
        [accountId, event.livemode]
      );
      if (linked.rows.length) {
        if (event.type === 'v2.core.account.closed') {
          await pool.query('UPDATE public.stripe_connected_accounts SET active=false,charges_enabled=false,payouts_enabled=false,updated_at=NOW() WHERE stripe_account_id=$1 AND livemode=$2', [accountId, event.livemode]);
        } else {
          // Retrieve by validated ID; never follow a URL supplied in a notification.
          // The v1 compatibility view exposes the flags used by checkout.
          const account = await connect.stripe().accounts.retrieve(accountId);
          if (account.id !== accountId || (typeof account.livemode === 'boolean' && account.livemode !== event.livemode)) return res.sendStatus(400);
          await connect.updateConnectedAccount(account, event.livemode);
        }
      }
    } else if (event.type === 'account.updated') {
      await connect.updateConnectedAccount(event.data.object, event.livemode);
    } else if (event.type === 'payment_intent.succeeded'
      || event.type === 'payment_intent.payment_failed'
      || event.type === 'payment_intent.canceled') {
      if (!event.account) return res.sendStatus(400);
      await reconcilePaymentIntent(event.data.object, event.account, event.id);
    } else if (event.type === 'charge.refunded') {
      const charge = event.data.object;
      const paymentIntentId = typeof charge.payment_intent === 'string'
        ? charge.payment_intent
        : charge.payment_intent && charge.payment_intent.id;
      if (event.account && paymentIntentId) {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const session = await client.query(
            'SELECT o.id,o.estado,o.coupon_id FROM public.orders o JOIN public.checkout_sessions cs ON cs.order_id=o.id WHERE cs.stripe_payment_intent_id=$1 AND cs.stripe_account_id=$2 FOR UPDATE OF o,cs',
            [paymentIntentId, event.account]
          );
          if (session.rows[0]) {
            const order = session.rows[0];
            const state = charge.refunded ? 'refunded' : 'partially_refunded';
            await client.query("UPDATE public.stripe_reconciliation_evidence SET invalidated_at=COALESCE(invalidated_at,NOW()),invalidation_reason=COALESCE(invalidation_reason,'refund') WHERE order_id=$1 AND invalidated_at IS NULL",[order.id]);
            // Only an unfulfilled reservation owns stock. Canceled orders may have
            // already released it, and collected orders must never be restocked.
            if (charge.refunded && ['pendiente','confirmado','en_preparacion','preparando','listo'].includes(order.estado)) {
              await client.query('UPDATE public.products p SET cantidad_disponible=p.cantidad_disponible+oi.cantidad FROM public.order_items oi WHERE oi.order_id=$1 AND oi.product_id=p.id', [order.id]);
              if (order.coupon_id) await client.query("UPDATE public.user_coupons SET status=CASE WHEN expires_at>NOW() THEN 'active' ELSE 'expired' END,used_at=NULL,used_in_order_id=NULL WHERE id=$1 AND used_in_order_id=$2", [order.coupon_id, order.id]);
              await client.query("UPDATE public.orders SET estado='cancelado' WHERE id=$1", [order.id]);
            }
            await client.query("UPDATE public.orders SET dc_payment_state=$2,updated_at=NOW() WHERE id=$1 AND (dc_payment_state<>'refunded' OR $2='refunded')", [order.id, state]);
            await client.query("UPDATE public.checkout_sessions SET state=$2,updated_at=NOW() WHERE order_id=$1 AND (state<>'refunded' OR $2='refunded')", [order.id, state]);
          }
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        } finally { client.release(); }
        await refreshRefundFeeReview(event.account, charge.id, event.livemode);
      }
    } else if (event.type === 'application_fee.refunded') {
      const fee=event.data.object;
      const accountId=typeof fee.account==='string'?fee.account:fee.account?.id;
      const chargeId=typeof fee.charge==='string'?fee.charge:fee.charge?.id;
      if (accountId && chargeId) await refreshRefundFeeReview(accountId,chargeId,event.livemode);
    } else if (event.type.startsWith('charge.dispute.')) {
      const dispute=event.data.object;
      const chargeId=typeof dispute.charge==='string'?dispute.charge:dispute.charge?.id;
      if(event.account && chargeId){
        const charge=await connect.stripe().charges.retrieve(chargeId,{}, {stripeAccount:event.account});
        const paymentIntentId=typeof charge.payment_intent==='string'?charge.payment_intent:charge.payment_intent?.id;
        if(paymentIntentId){
          const client=await pool.connect();
          try{
            await client.query('BEGIN');
            const session=await client.query('SELECT o.id FROM public.orders o JOIN public.checkout_sessions cs ON cs.order_id=o.id WHERE cs.stripe_payment_intent_id=$1 AND cs.stripe_account_id=$2 FOR UPDATE OF o,cs',[paymentIntentId,event.account]);
            if(session.rows[0]){
              await client.query('INSERT INTO public.stripe_dispute_guard(order_id,first_event_id) VALUES($1,$2) ON CONFLICT(order_id) DO NOTHING',[session.rows[0].id,event.id]);
              if (event.id && typeof dispute.id==='string' && dispute.id) await client.query('INSERT INTO public.stripe_dispute_audit(event_id,order_id,stripe_account_id,dispute_id,event_type,dispute_status,stripe_created_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(event_id) DO NOTHING',[event.id,session.rows[0].id,event.account,dispute.id,event.type,typeof dispute.status==='string'?dispute.status:null,Number.isSafeInteger(event.created)?event.created:null]);
              await client.query("UPDATE public.stripe_reconciliation_evidence SET invalidated_at=COALESCE(invalidated_at,NOW()),invalidation_reason=COALESCE(invalidation_reason,'dispute') WHERE order_id=$1 AND invalidated_at IS NULL",[session.rows[0].id]);
            }
            await client.query('COMMIT');
          }catch(error){await client.query('ROLLBACK');throw error;}finally{client.release();}
        }
      }
    }

    if (event.id) {
      await pool.query(
        'INSERT INTO public.stripe_webhook_events(event_id,event_type) VALUES($1,$2) ON CONFLICT(event_id) DO NOTHING',
        [event.id, event.type]
      );
    }
    return res.sendStatus(200);
  } catch (error) {
    console.error('Stripe webhook processing failed', {
      eventId: event.id,
      type: event.type,
      message: error && error.message ? error.message : 'unknown',
    });
    return res.sendStatus(500);
  }
});

module.exports = router;
module.exports.reconcilePaymentIntent = reconcilePaymentIntent;

