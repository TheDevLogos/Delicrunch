'use strict';

const pool = require('../db');
const stripeConnect = require('./stripeConnect');

function required(environment = process.env) {
  return environment.STRIPE_MERCHANT_ONBOARDING_REQUIRED === 'true'
    || (environment.NODE_ENV === 'production' && environment.STRIPE_MERCHANT_ONBOARDING_REQUIRED !== 'false');
}

function setupRequired() {
  return Object.assign(new Error('Activa tu cuenta de cobro con Stripe antes de publicar alimentos.'), {
    statusCode: 409,
    publicMessage: 'Activa tu cuenta de cobro con Stripe antes de publicar alimentos.',
    publicCode: 'STRIPE_ONBOARDING_REQUIRED',
  });
}

async function assertCanPublish(storeId, options = {}) {
  const gateRequired = options.required === undefined ? required(options.environment) : options.required;
  if (!gateRequired) return null;
  const connector = options.connect || stripeConnect;
  const db = options.db || pool;
  if (!connector.onboardingConfigured()) throw setupRequired();
  let account;
  try {
    account = await connector.forStore(storeId, db);
  } catch (error) {
    // 409 significa "cuenta todavía no vinculada". Otros errores (por
    // ejemplo, una falla de Base de Datos) deben conservar su respuesta real.
    if (error && error.statusCode === 409) throw setupRequired();
    throw error;
  }
  if (!connector.accountReady(account)) throw setupRequired();
  return account;
}

module.exports = { assertCanPublish, required, setupRequired };
