'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { makePickupQr, parsePickupQr } = require('../../Frontend/services/pickupQr');

test('pickup QR is bound to the selected order and contains a valid ticket', () => {
  const qr = makePickupQr(24, 'ab-12345');
  assert.equal(qr, 'DELICRUNCH:1:24:AB-12345');
  assert.equal(parsePickupQr(qr, 24), 'AB-12345');
  assert.equal(parsePickupQr(qr, 25), null);
});
test('rejects arbitrary URLs, malformed payloads and invalid order or code', () => {
  for (const value of ['https://example.com', 'DELICRUNCH:1:24:AB-12345:more', 'DELICRUNCH:1:024:AB-12345', 'DELICRUNCH:1:24:X-12345']) {
    assert.equal(parsePickupQr(value, 24), null);
  }
  assert.equal(makePickupQr(0, 'AB-12345'), null);
  assert.equal(makePickupQr(24, 'invalid'), null);
});
