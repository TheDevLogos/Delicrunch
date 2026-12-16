import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const publicFile = name => readFile(new URL('../public/' + name, import.meta.url), 'utf8');

test('public payment copy uses Stripe and does not advertise the retired processor', async () => {
  const landing = await publicFile('index.html');
  assert.match(landing, /Stripe/);
  assert.match(landing, /Prepara tu cuenta de cobro/);
  assert.doesNotMatch(landing, /Mercado\s*Pago/i);
  for (const page of ['index.html', 'privacy-policy.html', 'terms.html']) {
    assert.doesNotMatch(await publicFile(page), /Mercado\s*Pago/i, page);
  }
});

