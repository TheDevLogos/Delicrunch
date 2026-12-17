'use strict';

const router = require('express').Router();
const pool = require('../db');
const protect = require('../middleware/authMiddleware');
const handle = require('../middleware/asyncHandler');
const connect = require('../services/stripeConnect');
const { syncPaymentSetupReminder } = require('../services/merchantPaymentReminders');

router.use(protect);

async function ownStore(userId) {
  const result = await pool.query(
    'SELECT id,nombre_comercio,activo FROM public.stores WHERE user_id=$1 ORDER BY id LIMIT 1',
    [userId]
  );
  return result.rows[0] || null;
}

router.get('/status', handle(async (req, res) => {
  const store = await ownStore(req.user.id);
  if (!store) return res.json({ merchant: false, configured: connect.onboardingConfigured() });
  const result = await pool.query(
    'SELECT livemode,active,charges_enabled,payouts_enabled,details_submitted FROM public.stripe_connected_accounts WHERE store_id=$1 AND livemode=$2',
    [store.id, connect.modeFromSecret() === 'live']
  );
  const account = result.rows[0] || null;
  const matchingMode = account && Boolean(account.livemode) === (connect.modeFromSecret() === 'live');
  const onboardingReady = Boolean(connect.onboardingConfigured() && account && matchingMode && connect.accountReady(account));
  const paymentsEnabled = connect.configured();
  const ready = Boolean(onboardingReady && paymentsEnabled);
  try {
    await syncPaymentSetupReminder(req.user.id, onboardingReady);
  } catch (error) {
    // El estado de cobros debe seguir disponible aunque el aviso no pueda
    // escribirse en una interrupción temporal de notificaciones.
    console.error('No se pudo sincronizar el recordatorio de cobros', error.message);
  }
  return res.json({
    merchant: true,
    storeId: store.id,
    storeName: store.nombre_comercio,
    configured: connect.onboardingConfigured(),
    connected: Boolean(account && account.active && matchingMode),
    ready,
    onboardingReady,
    canPublish: onboardingReady,
    paymentsEnabled,
    storeActive: Boolean(store.activo),
    chargesEnabled: Boolean(account && account.charges_enabled),
    payoutsEnabled: Boolean(account && account.payouts_enabled),
    detailsSubmitted: Boolean(account && account.details_submitted),
    platformPercent: 20,
    merchantPercent: 80,
    processingFeesPaidBy: 'platform',
    negativeBalancesPaidBy: 'stripe',
    publishableKey: connect.onboardingConfigured() ? process.env.STRIPE_PUBLISHABLE_KEY : null,
    currency: 'MXN',
    mode: connect.modeFromSecret(),
  });
}));

router.post('/connect', handle(async (req, res) => {
  connect.assertOnboardingEnabled();
  const store = await ownStore(req.user.id);
  if (!store) return res.status(403).json({ msg: 'No encontramos un comercio asociado a tu perfil.' });
  const ownerResult = await pool.query(
    'SELECT email FROM public.users WHERE id=$1',
    [req.user.id]
  );
  const account = await connect.createConnectedAccount(store, ownerResult.rows[0], pool);
  if (Boolean(account.livemode) !== (connect.modeFromSecret() === 'live')) {
    throw Object.assign(new Error('La cuenta de Stripe pertenece a otro ambiente. Solicita ayuda a Administración.'), { statusCode: 409 });
  }
  return res.json({ ok: true, connected: true, ready: connect.accountReady(account), publishableKey: process.env.STRIPE_PUBLISHABLE_KEY });
}));

router.post('/account-session', handle(async (req, res) => {
  connect.assertOnboardingEnabled();
  const store = await ownStore(req.user.id);
  if (!store) return res.status(403).json({ msg: 'No encontramos un comercio asociado a tu perfil.' });
  const account = await connect.forStore(store.id);
  const session = await connect.createAccountSession(account.stripe_account_id);
  return res.json({
    clientSecret: session.client_secret,
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY,
  });
}));

module.exports = router;
