'use strict';

const express = require('express');
const router = express.Router();

const pages = {
  'notification-banner': {
    title: 'Avisos de tu cuenta de cobro',
    description: 'Consulta en DeliCrunch los requisitos pendientes de tu cuenta de Stripe.',
  },
  'account-management': {
    title: 'Datos y verificación de tu comercio',
    description: 'Actualiza la información de tu cuenta de cobro desde la app de DeliCrunch.',
  },
  payouts: {
    title: 'Depósitos de tu comercio',
    description: 'Revisa el calendario y el historial de depósitos de tu cuenta de cobro.',
  },
  payments: {
    title: 'Pagos y cobros de tu comercio',
    description: 'Consulta los pagos, reembolsos y disputas de tu comercio desde DeliCrunch.',
  },
  balances: {
    title: 'Saldo y liquidaciones de tu comercio',
    description: 'Consulta el saldo y los movimientos pendientes de tu cuenta de cobro.',
  },
};
pages.balance = pages.balances;

function pageHtml(section, page) {
  const deepLink = `delicrunch://stripe-onboarding?section=${encodeURIComponent(section)}`;
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${page.title} · DeliCrunch</title>
<style>body{margin:0;background:#fff8f0;color:#30231b;font:16px/1.5 system-ui,-apple-system,sans-serif}.card{max-width:560px;margin:48px auto;padding:28px;background:#fff;border:1px solid #f1dfcf;border-radius:24px;box-shadow:0 10px 35px rgba(76,42,17,.08)}.brand{color:#f46a16;font-weight:900;letter-spacing:.08em;font-size:13px}h1{font-size:28px;line-height:1.15;margin:14px 0}p{color:#705f54}.button{display:block;margin:22px 0 12px;padding:15px 18px;border-radius:14px;background:#f46a16;color:#fff;text-align:center;font-weight:800;text-decoration:none}.note{font-size:14px}</style></head>
<body><main class="card"><div class="brand">DELICRUNCH · COMERCIO</div><h1>${page.title}</h1><p>${page.description}</p><a class="button" href="${deepLink}">Abrir en DeliCrunch</a><p class="note">Si tienes la app instalada, este botón abrirá directamente tu cuenta de cobro. También puedes abrir DeliCrunch desde tu teléfono y entrar a Perfil → Cobros, tarjetas y avisos → Cuenta de cobro.</p></main></body></html>`;
}

router.get('/:section', (req, res, next) => {
  const page = pages[req.params.section];
  if (!page) return next();
  res.set('Cache-Control', 'no-store');
  return res.type('html').send(pageHtml(req.params.section, page));
});

module.exports = router;
module.exports.pages = pages;
