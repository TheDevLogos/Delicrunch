const pool = require('../db');
let running = false;
// The durable inbox is committed with the operation. Push is a best-effort,
// leased outbox: provider downtime never rolls back a reservation or delivery.
async function drainNotifications() {
  if (running) return;
  running = true;
  try {
    await pool.query("UPDATE notifications SET push_status='failed',push_error='Intentos agotados tras interrupción',push_updated_at=NOW() WHERE push_status='sending' AND push_attempts>=4 AND push_updated_at<NOW()-INTERVAL '2 minutes'");
    await pool.query("UPDATE notifications SET push_status='skipped',push_updated_at=NOW() WHERE data->>'arrivalReminder'='true' AND push_status='pending' AND visible_at<NOW()-INTERVAL '2 minutes'");
    const batch = await pool.query(`UPDATE notifications SET push_status='sending', push_attempts=push_attempts+1, push_updated_at=NOW()
      WHERE id IN (SELECT id FROM notifications WHERE
        (push_status='pending' OR (push_status='sending' AND push_updated_at<NOW()-INTERVAL '2 minutes'))
        AND COALESCE(data->>'deliveryOwner','legacy')<>'marketing_v2' AND visible_at<=NOW() AND (COALESCE(data->>'arrivalReminder','false')<>'true' OR EXISTS(SELECT 1 FROM orders o WHERE o.id=(notifications.data->>'orderId')::bigint AND o.estado IN('confirmado','en_preparacion','listo') AND o.fecha_recogida_programada>NOW())) AND push_attempts<4 AND (push_updated_at IS NULL OR push_updated_at<NOW()-INTERVAL '30 seconds')
        ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 30)
      RETURNING id,user_id,titulo,mensaje,data,push_attempts`);
    for (const notice of batch.rows) {
      try {
        const preferences=await pool.query('SELECT push_enabled,promotions_enabled FROM profiles WHERE user_id=$1',[notice.user_id]);
        const pref=preferences.rows[0];
        if(!pref?.push_enabled || (notice.data?.type==='campaign'&&!pref.promotions_enabled)){
          await pool.query("UPDATE notifications SET push_status='skipped',push_updated_at=NOW() WHERE id=$1",[notice.id]);continue;
        }
        const devices=await pool.query('SELECT id,expo_push_token,provider FROM push_devices WHERE user_id=$1 AND disabled_at IS NULL',[notice.user_id]);
        if(!devices.rows.length){await pool.query("UPDATE notifications SET push_status='no_device',push_updated_at=NOW() WHERE id=$1",[notice.id]);continue;}
        let accepted=0;for(const device of devices.rows){const result=await require('./deviceDelivery').deliver(device,notice);if(result.disabled)await pool.query('UPDATE push_devices SET disabled_at=NOW() WHERE id=$1',[device.id]);else accepted++;}
        if(!accepted){await pool.query("UPDATE notifications SET push_status='no_device',push_updated_at=NOW() WHERE id=$1",[notice.id]);continue;}
        await pool.query("UPDATE notifications SET push_status='sent',push_error=NULL,push_updated_at=NOW() WHERE id=$1",[notice.id]);
      } catch(error) {
        await pool.query("UPDATE notifications SET push_status=$2,push_error=$3,push_updated_at=NOW() WHERE id=$1",[notice.id,notice.push_attempts>=4?'failed':'pending',String(error.message).slice(0,200)]);
      }
    }
  } finally { running=false; }
}
function startOperationalPush() {
  const drain=async()=>{try{try{await require('./marketingCampaigns').tick();await require('./marketingCampaigns').drain();await require('./unclaimedPromotions').promoteUnclaimed();}catch(e){console.error('Error en promociones de packs:',e.message);}await require('./arrivalNotices').syncArrivalNotices();await drainNotifications();}catch(e){console.error('Error procesando avisos:',e.message);}};
  const timer=setInterval(drain,15000);timer.unref();drain();return timer;
}
module.exports={drainNotifications,startOperationalPush};
