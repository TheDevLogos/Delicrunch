'use strict';

function makePickupQr(orderId, code) {
  const id = String(orderId || '');
  const normalized = String(code || '').trim().toUpperCase();
  if (!/^[1-9]\d*$/.test(id) || !/^[A-Z]{2}-\d{5}$/.test(normalized)) return null;
  return `DELICRUNCH:1:${id}:${normalized}`;
}

function parsePickupQr(value, expectedOrderId) {
  const match = /^DELICRUNCH:1:([1-9]\d*):([A-Z]{2}-\d{5})$/.exec(String(value || ''));
  if (!match || match[1] !== String(expectedOrderId)) return null;
  return match[2];
}

module.exports = { makePickupQr, parsePickupQr };
