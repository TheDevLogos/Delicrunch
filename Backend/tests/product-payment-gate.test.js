'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

let accounts = [];
let products = [];
const pool = {
  async query(sql, params = []) {
    if (sql.includes('FROM profiles WHERE user_id')) return { rows: [{}] };
    if (sql.includes('SELECT id FROM stores WHERE user_id')) return { rows: [{ id: 10 }] };
    if (sql.includes('FROM public.stripe_connected_accounts')) return { rows: accounts };
    if (sql.includes('publication_request_key=$2')) return { rows: [] };
    if (sql.includes('SELECT * FROM products WHERE id = $1 AND store_id = $2')) return { rows: products };
    if (sql.includes('INSERT INTO products')) return { rows: [{ id: 501, nombre: params[1], activo: true }] };
    if (sql.includes('UPDATE products SET')) return { rows: [{ id: params[8], nombre: params[0], activo: params[7] }] };
    if (sql.includes('SELECT id,nombre_comercio,activo FROM public.stores')) return { rows: [{ id: 10, nombre_comercio: 'Comercio QA', activo: false }] };
    if (sql.includes('FROM public.stripe_connected_accounts WHERE store_id=$1 AND livemode=$2')) return { rows: accounts };
    throw new Error('Unexpected SQL in product payment gate test: ' + sql);
  },
};

const dbPath = require.resolve('../db');
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: pool };
const previous = { ...process.env };
Object.assign(process.env, {
  NODE_ENV: 'test',
  STRIPE_CONNECT_ONBOARDING_ENABLED: 'true',
  STRIPE_SECRET_KEY: 'sk_test_fixture',
  STRIPE_PUBLISHABLE_KEY: 'pk_test_fixture',
  STRIPE_WEBHOOK_SECRET: 'whsec_fixture',
  STRIPE_MERCHANT_ONBOARDING_REQUIRED: 'true',
});
const controller = require('../controllers/productController');

function response() {
  return {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function createRequest() {
  return {
    user: { id: 2, rol: 'comercio' },
    body: { nombre: 'Pan QA', precio_original: 100, precio_descuento: 60, cantidad_disponible: 3, categoria: 'Panadería' },
    get: () => undefined,
  };
}

test.after(() => { process.env = previous; delete require.cache[require.resolve('../controllers/productController')]; });

test('creating food is blocked until the merchant has a verified Stripe account and then succeeds', async () => {
  accounts = [];
  let failure;
  const rejected = response();
  await controller.createProduct(createRequest(), rejected, error => { failure = error; });
  assert.equal(rejected.statusCode, 200);
  assert.equal(failure.statusCode, 409);
  assert.equal(failure.publicCode, 'STRIPE_ONBOARDING_REQUIRED');
  assert.equal(failure.publicMessage, 'Activa tu cuenta de cobro con Stripe antes de publicar alimentos.');

  accounts = [{ store_id: 10, stripe_account_id: 'acct_verified', livemode: false, active: true, charges_enabled: true, payouts_enabled: true, details_submitted: true }];
  const allowed = response();
  let nextError;
  await controller.createProduct(createRequest(), allowed, error => { nextError = error; });
  assert.equal(nextError, undefined);
  assert.equal(allowed.statusCode, 201);
  assert.equal(allowed.body.id, 501);
});

test('an active pack cannot be edited or reactivated after its merchant account loses verification', async () => {
  products = [{ id: 501, store_id: 10, nombre: 'Pan', descripcion: '', precio_descuento: 60, precio_original: 100, cantidad_disponible: 3, categoria: 'Panadería', imagen_url: null, activo: false, hora_recogida_inicio: '14:00', hora_recogida_fin: '18:00', producto_listo: false, peso_estimado_kg: null }];
  accounts = [];
  let failure;
  const req = createRequest();
  req.params = { id: '501' };
  req.body = { activo: true };
  await controller.updateProduct(req, response(), error => { failure = error; });
  assert.equal(failure.statusCode, 409);
  assert.equal(failure.publicCode, 'STRIPE_ONBOARDING_REQUIRED');

  accounts = [{ store_id: 10, stripe_account_id: 'acct_verified', livemode: false, active: true, charges_enabled: true, payouts_enabled: true, details_submitted: true }];
  const allowed = response();
  let nextError;
  await controller.updateProduct(req, allowed, error => { nextError = error; });
  assert.equal(nextError, undefined);
  assert.equal(allowed.statusCode, 200);
});
