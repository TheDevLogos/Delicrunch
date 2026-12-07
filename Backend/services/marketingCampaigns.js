const pool=require('../db');const {localParts,nextWave,packMessage}=require('../domain/marketing');
const recent=`j.state IN('pending','sending','sent','uncertain')`;
async function hasCapacity(c,userId,kind,campaignId,now){const local=localParts(now);const r=await c.query(`SELECT
 COUNT(*) FILTER(WHERE kind='nearby' AND (created_at AT TIME ZONE 'America/Chihuahua')::date=$2::date)::int AS geo_count,
 COUNT(*) FILTER(WHERE kind='nearby' AND campaign_id=$3 AND (created_at AT TIME ZONE 'America/Chihuahua')::date=$2::date)::int AS pack_count,
 COUNT(*) FILTER(WHERE kind='nearby' AND created_at>$4::timestamptz-interval '60 minutes')::int AS recent_geo,
 COUNT(*) FILTER(WHERE kind='daily' AND created_at>$4::timestamptz-interval '30 minutes')::int AS recent_daily
 FROM marketing_delivery_jobs j WHERE user_id=$1 AND ${recent}`,[userId,local.date,campaignId,now]);const x=r.rows[0];return kind==='daily'||(x.geo_count<3&&x.pack_count<2&&x.recent_geo===0&&x.recent_daily===0);}
async function pack(c,id){const r=await c.query(`SELECT g.*,p.nombre,p.precio_original,p.precio_descuento,p.cantidad_disponible,p.activo AS product_active,p.published_at AS current_publication,s.activo AS store_active,s.latitud,s.longitud,s.nombre_comercio,s.location_verified_at,
 EXISTS(SELECT 1 FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=p.id AND o.created_at>=g.published_at AND o.estado<>'cancelado') AS claimed
 FROM pack_geo_campaigns g JOIN products p ON p.id=g.product_id JOIN stores s ON s.id=p.store_id WHERE g.id=$1`,[id]);return r.rows[0];}
function available(p,now){return p&&p.product_active&&p.store_active&&Number(p.cantidad_disponible)>0&&new Date(p.current_publication).getTime()===new Date(p.published_at).getTime()&&new Date(p.expires_at)>now;}
async function candidates(c,p,ring,now,userId=null){const r=await c.query(`SELECT u.id,pr.inbox_enabled,pr.push_enabled FROM users u JOIN profiles pr ON pr.user_id=u.id JOIN client_notification_locations l ON l.user_id=u.id
 WHERE u.rol='comprador' AND pr.promotions_enabled AND pr.nearby_packs_enabled AND ($6::bigint IS NULL OR u.id=$6)
 AND (l.source='fixed' OR (l.expires_at>$5 AND l.captured_at>$5::timestamptz-interval '2 hours' AND l.accuracy_m<=200))
 AND dc_geo_distance_m(l.latitude,l.longitude,$1,$2)<=$3*1000
 AND ($3=1 OR dc_geo_distance_m(l.latitude,l.longitude,$1,$2)>$4*1000)
 AND dc_geo_distance_m(l.latitude,l.longitude,$1,$2)<=pr.nearby_radius_km*1000
 AND abs(l.latitude-$1)<=0.06 AND abs(l.longitude-$2)<=0.07 ORDER BY u.id`,[Number(p.latitud),Number(p.longitud),ring,ring-1,now,userId]);return r.rows;}
async function enqueue(c,user,{kind,key,title,body,data,campaignId=null,ring=null,cycle=null,date=null,expiresAt,createdAt=new Date()}){
 const inboxKey=kind==='nearby'?`nearby-inbox:${campaignId}`:key;
 const n=await c.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status) VALUES($1,'promocion',$2,$3,$4,$5,'skipped')
 ON CONFLICT(user_id,event_key) DO UPDATE SET titulo=EXCLUDED.titulo,mensaje=EXCLUDED.mensaje,data=EXCLUDED.data RETURNING id`,[user.id,title,body,{type:'campaign',deliveryOwner:'marketing_v2',...data},inboxKey]);
 if(user.push_enabled)await c.query(`INSERT INTO marketing_delivery_jobs(user_id,notification_id,campaign_id,kind,event_key,ring,cycle,daily_date,expires_at,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT(event_key) DO NOTHING`,[user.id,n.rows[0].id,campaignId,kind,`${key}:${user.id}`,ring,cycle,date,expiresAt,createdAt]);
}
async function tick(now=new Date()){
 const c=await pool.connect();try{await c.query('BEGIN');const setting=await c.query("SELECT *,to_char(daily_start,'YYYY-MM-DD') AS daily_start FROM marketing_settings WHERE id=1 FOR UPDATE SKIP LOCKED");if(!setting.rows.length){await c.query('COMMIT');return;}
 const cfg=setting.rows[0],local=localParts(now),quiet=local.minutes<540||local.minutes>=1260;
 await c.query("DELETE FROM client_notification_locations WHERE source='gps' AND received_at<$1::timestamptz-interval '24 hours'",[now]);
 await c.query("UPDATE marketing_delivery_jobs SET state='expired',updated_at=$1 WHERE state IN('pending','sending') AND expires_at<=$1",[now]);
 const campaigns=cfg.nearby_enabled?await c.query("SELECT id FROM pack_geo_campaigns WHERE state IN('active','location') AND next_run_at<=$1 ORDER BY next_run_at FOR UPDATE SKIP LOCKED LIMIT 50",[now]):{rows:[]};
 for(const row of campaigns.rows){const p=await pack(c,row.id);if(!available(p,now)){await c.query("UPDATE pack_geo_campaigns SET state='closed',updated_at=$2 WHERE id=$1",[row.id,now]);continue;}
 if(p.claimed){await c.query("UPDATE pack_geo_campaigns SET state='reserved',updated_at=$2 WHERE id=$1",[row.id,now]);await c.query("UPDATE marketing_delivery_jobs SET state='cancelled' WHERE campaign_id=$1 AND state='pending'",[row.id]);continue;}
 if(!p.location_verified_at||p.latitud===null||p.longitud===null){await c.query("UPDATE pack_geo_campaigns SET state='location',next_run_at=$2,updated_at=$3 WHERE id=$1",[p.id,new Date(now.getTime()+300000),now]);continue;}
 if(quiet){await c.query("UPDATE pack_geo_campaigns SET next_run_at=$2,updated_at=$3 WHERE id=$1",[p.id,new Date(now.getTime()+300000),now]);continue;}
 const dailyMins=Number(String(cfg.daily_time).slice(0,2))*60+Number(String(cfg.daily_time).slice(3,5));
 const message=packMessage(p);for(const user of await candidates(c,p,p.ring,now)){
 const hasDaily=await c.query('SELECT daily_campaign_enabled FROM profiles WHERE user_id=$1',[user.id]);
 if(cfg.daily_enabled&&hasDaily.rows[0]?.daily_campaign_enabled&&Math.abs(local.minutes-dailyMins)<=30)continue;
 if(!await hasCapacity(c,user.id,'nearby',p.id,now))continue;
 await enqueue(c,user,{kind:'nearby',key:`nearby:${p.id}:${p.cycle}:${p.ring}`,title:message.title,body:message.body,data:{productId:String(p.product_id),campaignId:String(p.id),automation:'nearby_pack',flashDeal:'true',xpBonusPercent:'75',offerExpiresAt:new Date(Math.min(now.getTime()+300000,new Date(p.expires_at).getTime())).toISOString()},campaignId:p.id,ring:p.ring,cycle:p.cycle,createdAt:now,expiresAt:new Date(Math.min(now.getTime()+300000,new Date(p.expires_at).getTime()))});
 }
 const next=nextWave(p.ring,p.cycle);await c.query("UPDATE pack_geo_campaigns SET ring=$2,cycle=$3,state='active',next_run_at=$4,updated_at=$5 WHERE id=$1",[p.id,next.ring,next.cycle,new Date(now.getTime()+300000),now]);
 }
 if(cfg.daily_enabled&&cfg.daily_start){const start=String(cfg.daily_start).slice(0,10);const day=Math.floor((Date.parse(local.date+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000)+1;const time=String(cfg.daily_time),mins=Number(time.slice(0,2))*60+Number(time.slice(3,5));
 if(day>=1&&day<=30&&local.minutes>=mins&&local.minutes<=mins+15){const m=await c.query('SELECT * FROM marketing_daily_messages WHERE day=$1',[day]);if(m.rows.length){const users=await c.query("SELECT u.id,p.push_enabled FROM users u JOIN profiles p ON p.user_id=u.id WHERE u.rol='comprador' AND p.promotions_enabled AND p.daily_campaign_enabled");for(const u of users.rows){await enqueue(c,u,{kind:'daily',key:`daily:${start}:${local.date}`,title:m.rows[0].title,body:m.rows[0].body,data:{automation:'daily_invitation',day:String(day)},date:local.date,createdAt:now,expiresAt:new Date(now.getTime()+10800000)});}}}
 }
 await c.query('COMMIT');}catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
let draining=false;
async function drain(now=new Date()){
 if(draining)return;draining=true;
 try{await pool.query("UPDATE marketing_delivery_jobs SET state='uncertain',error='Envío interrumpido; revisar antes de repetir' WHERE state='sending' AND updated_at<$1::timestamptz-interval '2 minutes'",[now]);
 const jobs=await pool.query(`UPDATE marketing_delivery_jobs SET state='sending',attempts=attempts+1,updated_at=$1 WHERE id IN(SELECT id FROM marketing_delivery_jobs WHERE state='pending' AND expires_at>$1 ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 30) RETURNING *,daily_date::text AS daily_date`,[now]);
 for(const j of jobs.rows){try{const r=await pool.query(`SELECT u.rol,p.*,n.titulo,n.mensaje,n.data FROM users u JOIN profiles p ON p.user_id=u.id JOIN notifications n ON n.id=$2 AND n.user_id=u.id WHERE u.id=$1`,[j.user_id,j.notification_id]);const n=r.rows[0];const cfg=(await pool.query('SELECT * FROM marketing_settings WHERE id=1')).rows[0];let eligible=n?.rol==='comprador'&&n.promotions_enabled&&n.push_enabled&&new Date(j.expires_at)>now;
 if(j.kind==='nearby'){
 const p=await pack(pool,j.campaign_id);eligible=eligible&&cfg?.nearby_enabled&&n.nearby_packs_enabled&&available(p,now)&&!p.claimed&&p.location_verified_at&&localParts(now).minutes>=540&&localParts(now).minutes<1260;
 if(eligible)eligible=(await candidates(pool,p,j.ring,now,j.user_id)).length>0;
 if(eligible){const msg=packMessage(p);n.titulo=msg.title;n.mensaje=msg.body;await pool.query('UPDATE notifications SET titulo=$2,mensaje=$3 WHERE id=$1',[j.notification_id,msg.title,msg.body]);}
 }else eligible=eligible&&cfg?.daily_enabled&&n.daily_campaign_enabled&&j.daily_date===localParts(now).date;
 if(!eligible){await pool.query("UPDATE marketing_delivery_jobs SET state='skipped',updated_at=NOW() WHERE id=$1",[j.id]);continue;}
 const d=await pool.query('SELECT id,expo_push_token,provider FROM push_devices WHERE user_id=$1 AND disabled_at IS NULL ORDER BY created_at DESC,id DESC LIMIT 1',[j.user_id]);
 if(!d.rows.length){await pool.query("UPDATE marketing_delivery_jobs SET state='no_device',updated_at=NOW() WHERE id=$1",[j.id]);continue;}
 const ttl=Math.max(1,Math.min(j.kind==='nearby'?300:10800,Math.floor((new Date(j.expires_at)-now.getTime())/1000)));
 const result=await require('./deviceDelivery').deliver(d.rows[0],{id:j.notification_id,titulo:n.titulo,mensaje:n.mensaje,data:n.data,ttl,tag:j.kind==='nearby'?`pack-${j.campaign_id}`:`daily-${j.daily_date}`});
 if(result.disabled)await pool.query('UPDATE push_devices SET disabled_at=NOW() WHERE id=$1',[d.rows[0].id]);
 await pool.query('UPDATE marketing_delivery_jobs SET state=$2,updated_at=NOW() WHERE id=$1',[j.id,result.disabled?'no_device':'sent']);
 }catch(e){await pool.query("UPDATE marketing_delivery_jobs SET state='uncertain',error=$2,updated_at=NOW() WHERE id=$1",[j.id,String(e.message).slice(0,160)]);}}
 }finally{draining=false;}
}
module.exports={tick,drain,candidates,hasCapacity,available};
