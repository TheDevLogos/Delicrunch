'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { PGlite } = require('@electric-sql/pglite');
let database;
const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { query: (sql, params) => database.query(sql, params) } };
const { assertCanPublish, required } = require('../services/merchantPaymentGate');
const { syncPaymentSetupReminder, EVENT_KEY } = require('../services/merchantPaymentReminders');

test('merchant onboarding gate is explicit in production and never hides database failures', async () => {
  assert.equal(required({ NODE_ENV: 'test' }), false);
  assert.equal(required({ NODE_ENV: 'production' }), true);
  assert.equal(required({ NODE_ENV: 'production', STRIPE_MERCHANT_ONBOARDING_REQUIRED: 'false' }), false);
  assert.equal(required({ NODE_ENV: 'test', STRIPE_MERCHANT_ONBOARDING_REQUIRED: 'true' }), true);

  const base = { required: true, environment: {}, db: {} };
  await assert.rejects(
    () => assertCanPublish(10, { ...base, connect: { onboardingConfigured: () => false } }),
    error => error.statusCode === 409 && error.publicCode === 'STRIPE_ONBOARDING_REQUIRED',
  );

  await assert.rejects(
    () => assertCanPublish(10, { ...base, connect: {
      onboardingConfigured: () => true,
      forStore: async () => { throw Object.assign(new Error('sin cuenta'), { statusCode: 409 }); },
    } }),
    error => error.statusCode === 409 && error.publicCode === 'STRIPE_ONBOARDING_REQUIRED',
  );

  await assert.rejects(
    () => assertCanPublish(10, { ...base, connect: {
      onboardingConfigured: () => true,
      forStore: async () => ({ active: true, charges_enabled: false, payouts_enabled: true, details_submitted: true }),
      accountReady: account => Boolean(account.active && account.charges_enabled && account.payouts_enabled && account.details_submitted),
    } }),
    error => error.statusCode === 409 && error.publicCode === 'STRIPE_ONBOARDING_REQUIRED',
  );

  const outage = Object.assign(new Error('base temporalmente no disponible'), { statusCode: 503 });
  await assert.rejects(
    () => assertCanPublish(10, { ...base, connect: {
      onboardingConfigured: () => true,
      forStore: async () => { throw outage; },
    } }),
    error => error === outage,
  );

  const account = { active: true, charges_enabled: true, payouts_enabled: true, details_submitted: true };
  assert.equal(await assertCanPublish(10, { ...base, connect: {
    onboardingConfigured: () => true,
    forStore: async () => account,
    accountReady: value => Boolean(value.active && value.charges_enabled && value.payouts_enabled && value.details_submitted),
  } }), account);
  assert.equal(await assertCanPublish(10, { ...base, required: false, connect: null }), null);
});

test('payment setup reminder is durable, idempotent, user-scoped and clears when onboarding completes', async () => {
  const db = new PGlite();
  database = db;
  try {
    await db.exec(`CREATE TABLE public.notifications(id bigserial PRIMARY KEY,user_id bigint,tipo text,titulo text,mensaje text,data jsonb,event_key text,push_status text DEFAULT 'pending',leido boolean DEFAULT false,UNIQUE(user_id,event_key));`);
    assert.equal(await syncPaymentSetupReminder(21, false, db), true);
    assert.equal(await syncPaymentSetupReminder(21, false, db), false);
    assert.equal(await syncPaymentSetupReminder(22, false, db), true);
    const rows = (await db.query('SELECT user_id,tipo,titulo,data,push_status,leido FROM public.notifications ORDER BY user_id')).rows;
    assert.equal(rows.length, 2);
    assert.equal(Number(rows[0].user_id), 21);
    assert.equal(rows[0].tipo, 'pago');
    assert.equal(rows[0].data.type, 'stripe_onboarding');
    assert.equal(rows[0].push_status, 'pending');
    assert.equal(rows[0].leido, false);

    await db.query('UPDATE public.notifications SET leido=true WHERE user_id=21 AND event_key=$1', [EVENT_KEY]);
    assert.equal(await syncPaymentSetupReminder(21, false, db), true);
    assert.equal((await db.query('SELECT leido FROM public.notifications WHERE user_id=21 AND event_key=$1', [EVENT_KEY])).rows[0].leido, false);

    assert.equal(await syncPaymentSetupReminder(21, true, db), false);
    assert.equal((await db.query('SELECT leido FROM public.notifications WHERE user_id=21 AND event_key=$1', [EVENT_KEY])).rows[0].leido, true);
    assert.equal((await db.query('SELECT leido FROM public.notifications WHERE user_id=22 AND event_key=$1', [EVENT_KEY])).rows[0].leido, false);
  } finally {
    await db.close();
  }
});
