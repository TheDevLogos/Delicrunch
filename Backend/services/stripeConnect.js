'use strict';

const Stripe = require('stripe');
const pool = require('../db');

const PLATFORM_FEE_BPS = 2000;
const MINIMUM_CHARGE_CENTS = 1000;
const STRIPE_API_VERSION = process.env.STRIPE_API_VERSION || '2026-09-30.endive';
const MOBILE_API_VERSION = process.env.STRIPE_MOBILE_API_VERSION || '2020-08-27';
let stripeClient;

function fee(message, statusCode = 503) {
  return Object.assign(new Error(message), { statusCode });
}

function modeFromSecret() {
  const key = process.env.STRIPE_SECRET_KEY || '';
  if (key.startsWith('sk_live_') || key.startsWith('rk_live_')) return 'live';
  if (key.startsWith('sk_test_') || key.startsWith('rk_test_')) return 'test';
  return null;
}

function credentialsConfigured() {
  const secretMode = modeFromSecret();
  const publicKey = process.env.STRIPE_PUBLISHABLE_KEY || '';
  const publicMode = publicKey.startsWith('pk_live_') ? 'live' : publicKey.startsWith('pk_test_') ? 'test' : null;
  const mobileVersionValid = /^\d{4}-\d{2}-\d{2}$/.test(MOBILE_API_VERSION);
  const optionalSecretsValid = ['STRIPE_PLATFORM_WEBHOOK_SECRET', 'STRIPE_PLATFORM_V2_WEBHOOK_SECRET']
    .every(name => !process.env[name] || /^whsec_/.test(process.env[name]));
  return !!secretMode
    && secretMode === publicMode
    && /^whsec_/.test(process.env.STRIPE_WEBHOOK_SECRET || '')
    && optionalSecretsValid
    && mobileVersionValid;
}

function configured() {
  return process.env.STRIPE_ENABLED === 'true' && credentialsConfigured();
}

function onboardingConfigured() {
  return (process.env.STRIPE_CONNECT_ONBOARDING_ENABLED === 'true' || process.env.STRIPE_ENABLED === 'true') && credentialsConfigured();
}

function assertOnboardingEnabled() {
  if (!onboardingConfigured()) throw fee('La configuración de cuentas de Stripe todavía no está habilitada.');
}

function stripe() {
  if (!modeFromSecret()) throw fee('Stripe todavía no está configurado en el servidor.');
  if (!stripeClient) {
    stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: STRIPE_API_VERSION,
      appInfo: { name: 'DeliCrunch', version: '1.9.0', url: 'https://delicrunch.onrender.com' },
      timeout: 15000,
      maxNetworkRetries: 2,
    });
  }
  return stripeClient;
}

function assertEnabled() {
  if (!configured()) throw fee('Los pagos de Stripe todavía no están habilitados.');
}

function cents(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) throw fee('El importe del pedido no es válido.', 400);
  const result = Math.round(amount * 100);
  if (!Number.isSafeInteger(result) || result <= 0) throw fee('El importe del pedido no es válido.', 400);
  return result;
}

function quote(amount) {
  const amountCents = cents(amount);
  if (amountCents < MINIMUM_CHARGE_CENTS) throw fee('El pago con tarjeta requiere un total mínimo de $10 MXN. Elige efectivo para importes menores.', 422);
  const platformFeeCents = Math.round((amountCents * PLATFORM_FEE_BPS) / 10000);
  return {
    amountCents,
    platformFeeCents,
    platformFee: platformFeeCents / 100,
    sellerGrossCents: amountCents - platformFeeCents,
    sellerGross: (amountCents - platformFeeCents) / 100,
    platformPercent: PLATFORM_FEE_BPS / 100,
  };
}

function safeProviderError(error, message) {
  console.error('Stripe API request failed', {
    type: error && error.type ? error.type : 'unknown',
    code: error && error.code ? error.code : null,
    statusCode: error && error.statusCode ? error.statusCode : null,
    requestId: error && error.requestId ? error.requestId : null,
  });
  return fee(message || 'Stripe no pudo completar la operación. Intenta de nuevo.', 502);
}

async function forStore(storeId, db = pool) {
  if (!/^\d+$/.test(String(storeId || ''))) throw fee('Selecciona un comercio válido.', 400);
  const result = await db.query(
    'SELECT store_id,stripe_account_id,livemode,active,charges_enabled,payouts_enabled,details_submitted FROM public.stripe_connected_accounts WHERE store_id=$1 AND livemode=$2 AND active=true',
    [storeId, modeFromSecret() === 'live']
  );
  const account = result.rows[0];
  if (!account) throw fee('El comercio todavía no ha vinculado su cuenta de Stripe.', 409);
  if (Boolean(account.livemode) !== (modeFromSecret() === 'live')) {
    throw fee('La cuenta de cobro no coincide con el ambiente de Stripe configurado.', 409);
  }
  return account;
}

function accountReady(account) {
  return Boolean(account && account.active && account.charges_enabled && account.payouts_enabled && account.details_submitted);
}

async function createConnectedAccount(store, owner, db = pool) {
  assertOnboardingEnabled();
  const existing = await db.query(
    'SELECT store_id,stripe_account_id,livemode,active,charges_enabled,payouts_enabled,details_submitted FROM public.stripe_connected_accounts WHERE store_id=$1 AND livemode=$2',
    [store.id, modeFromSecret() === 'live']
  );
  if (existing.rows[0]) return existing.rows[0];
  if (!owner || !owner.email) throw fee('Completa el correo del perfil del comercio antes de vincular Stripe.', 422);

  let account;
  try {
    const created = await stripe().v2.core.accounts.create({
      contact_email: owner.email,
      display_name: store.nombre_comercio,
      identity: { country: 'mx' },
      dashboard: 'none',
      defaults: { currency: 'mxn', responsibilities: {
        fees_collector: 'application',
        losses_collector: 'stripe',
      } },
      configuration: { merchant: { capabilities: { card_payments: { requested: true } } } },
      metadata: { platform: 'delicrunch', store_id: String(store.id) },
      include: ['configuration.merchant', 'defaults', 'requirements'],
    }, {
      apiVersion: '2026-11-18.endive',
      idempotencyKey: 'delicrunch-connect-store-' + String(store.id) + '-v2-managed-risk-embedded',
    });
    // Accounts v2 IDs support the v1 compatibility view used by existing payment routes.
    const legacyView = await stripe().accounts.retrieve(created.id);
    account = { ...legacyView, livemode: created.livemode };
  } catch (error) {
    throw safeProviderError(error, 'Stripe no pudo crear la cuenta de cobro del comercio.');
  }

  const saved = await db.query(
    'INSERT INTO public.stripe_connected_accounts(store_id,stripe_account_id,livemode,charges_enabled,payouts_enabled,details_submitted,active) VALUES($1,$2,$3,$4,$5,$6,true) ON CONFLICT(store_id,livemode) DO UPDATE SET stripe_account_id=EXCLUDED.stripe_account_id,charges_enabled=EXCLUDED.charges_enabled,payouts_enabled=EXCLUDED.payouts_enabled,details_submitted=EXCLUDED.details_submitted,active=true,updated_at=NOW() RETURNING store_id,stripe_account_id,livemode,active,charges_enabled,payouts_enabled,details_submitted',
    [store.id, account.id, Boolean(account.livemode), Boolean(account.charges_enabled), Boolean(account.payouts_enabled), Boolean(account.details_submitted)]
  );
  return saved.rows[0];
}

async function createAccountSession(accountId) {
  assertOnboardingEnabled();
  try {
    return await stripe().accountSessions.create({
      account: accountId,
      components: {
        account_onboarding: { enabled: true },
        account_management: { enabled: true },
        notification_banner: { enabled: true },
        payments: { enabled: true },
        payouts: { enabled: true },
      },
    });
  } catch (error) {
    throw safeProviderError(error, 'Stripe no pudo abrir la administración de la cuenta del comercio.');
  }
}

async function ensureCustomer(userId, accountId, email, db = pool) {
  assertEnabled();
  if (!email) throw fee('Agrega un correo a tu perfil para guardar tarjetas.', 422);
  const existing = await db.query(
    'SELECT customer_id FROM public.stripe_customer_links WHERE user_id=$1 AND stripe_account_id=$2',
    [userId, accountId]
  );
  if (existing.rows[0] && existing.rows[0].customer_id) return existing.rows[0].customer_id;

  let customer;
  try {
    customer = await stripe().customers.create({
      email,
      metadata: { delicrunch_user_id: String(userId) },
    }, {
      stripeAccount: accountId,
      idempotencyKey: 'delicrunch-customer-' + String(userId) + '-' + accountId,
    });
  } catch (error) {
    throw safeProviderError(error, 'Stripe no pudo preparar el perfil seguro de pago.');
  }

  const saved = await db.query(
    'INSERT INTO public.stripe_customer_links(user_id,stripe_account_id,customer_id) VALUES($1,$2,$3) ON CONFLICT(user_id,stripe_account_id) DO UPDATE SET customer_id=EXCLUDED.customer_id RETURNING customer_id',
    [userId, accountId, customer.id]
  );
  return saved.rows[0].customer_id;
}

async function createEphemeralKey(customerId, accountId) {
  try {
    return await stripe().ephemeralKeys.create(
      { customer: customerId },
      { stripeAccount: accountId, apiVersion: MOBILE_API_VERSION }
    );
  } catch (error) {
    throw safeProviderError(error, 'Stripe no pudo abrir de forma segura las tarjetas guardadas.');
  }
}

async function createCustomerSession(customerId, accountId, allowSave = false) {
  try {
    return await stripe().customerSessions.create({
      customer: customerId,
      components: {
        payment_element: {
          enabled: true,
          features: {
            payment_method_redisplay: 'enabled',
            payment_method_redisplay_limit: 10,
            payment_method_save: allowSave ? 'enabled' : 'disabled',
            ...(allowSave ? { payment_method_save_usage: 'off_session' } : {}),
            payment_method_remove: 'enabled',
          },
        },
      },
    }, { stripeAccount: accountId });
  } catch (error) {
    throw safeProviderError(error, 'Stripe no pudo preparar el perfil de pago seguro.');
  }
}

async function updateConnectedAccount(account, eventLivemode) {
  const livemode = typeof eventLivemode === 'boolean' ? eventLivemode : account && account.livemode;
  if (!account || !account.id || typeof livemode !== 'boolean') return;
  await pool.query(
    'UPDATE public.stripe_connected_accounts SET livemode=$2,charges_enabled=$3,payouts_enabled=$4,details_submitted=$5,updated_at=NOW() WHERE stripe_account_id=$1',
    [account.id, livemode, Boolean(account.charges_enabled), Boolean(account.payouts_enabled), Boolean(account.details_submitted)]
  );
}

module.exports = {
  PLATFORM_FEE_BPS,
  MINIMUM_CHARGE_CENTS,
  accountReady,
  assertEnabled,
  assertOnboardingEnabled,
  onboardingConfigured,
  cents,
  configured,
  createAccountSession,
  createConnectedAccount,
  createCustomerSession,
  createEphemeralKey,
  ensureCustomer,
  fee,
  forStore,
  modeFromSecret,
  quote,
  safeProviderError,
  stripe,
  updateConnectedAccount,
};
