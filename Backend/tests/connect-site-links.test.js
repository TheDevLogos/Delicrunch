'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const router = require('../routes/connectSiteRoutes');

test('Stripe Connect site links are public HTTPS landing pages that reopen the native app', async () => {
  const app = express();
  app.use('/connect', router);
  app.use((req, res) => res.sendStatus(404));
  const server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const section of ['notification-banner', 'account-management', 'payouts', 'payments', 'balances', 'balance']) {
      const response = await fetch(`${base}/connect/${section}`);
      assert.equal(response.status, 200);
      assert.match(response.headers.get('content-type'), /^text\/html/);
      assert.equal(response.headers.get('cache-control'), 'no-store');
      const html = await response.text();
      assert.match(html, new RegExp(`delicrunch://stripe-onboarding\\?section=${section}`));
      assert.match(html, /Abrir en DeliCrunch/);
      assert.doesNotMatch(html, /secret|sk_live|rk_live|whsec_/i);
    }
    assert.equal((await fetch(`${base}/connect/desconocido`)).status, 404);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
});
