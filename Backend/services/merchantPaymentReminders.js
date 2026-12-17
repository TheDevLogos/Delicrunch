'use strict';

const pool = require('../db');
const EVENT_KEY = 'stripe:onboarding';

async function syncPaymentSetupReminder(userId, ready, db = pool) {
  if (ready) {
    await db.query('UPDATE public.notifications SET leido=true WHERE user_id=$1 AND event_key=$2', [userId, EVENT_KEY]);
    return false;
  }
  const result = await db.query(
    `INSERT INTO public.notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status)
     VALUES($1,'pago','Configura tu cuenta de cobro','Termina la verificación de Stripe para publicar alimentos y recibir pagos con tarjeta. Toca para continuar.','{"type":"stripe_onboarding"}'::jsonb,$2,'pending')
     ON CONFLICT(user_id,event_key) DO UPDATE SET leido=false
     WHERE public.notifications.leido=true RETURNING id`,
    [userId, EVENT_KEY]
  );
  return Boolean(result.rows && result.rows[0]);
}

module.exports = { EVENT_KEY, syncPaymentSetupReminder };
