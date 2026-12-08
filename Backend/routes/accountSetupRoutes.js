const router=require('express').Router();
const pool=require('../db');
const protect=require('../middleware/authMiddleware');
const handle=require('../middleware/asyncHandler');
const {missingFields}=require('../domain/profileCompletion');
router.use(protect);
async function load(db,id){const r=await db.query(`SELECT u.nombre,u.email,u.rol,p.telefono,p.ciudad,p.direccion,p.foto_perfil,p.onboarding_completed_at,p.onboarding_deferred_at,p.location_latitude,p.location_longitude,
 s.nombre_comercio,s.direccion AS store_direccion,s.descripcion,s.horario AS horario_recogida,COALESCE(s.latitud,p.location_latitude) AS latitud,COALESCE(s.longitud,p.location_longitude) AS longitud,s.logo_url,s.cover_url,s.etiquetas,p.business_gps_enabled,p.inbox_enabled,p.push_enabled,p.promotions_enabled
 FROM users u LEFT JOIN profiles p ON p.user_id=u.id LEFT JOIN stores s ON s.user_id=u.id WHERE u.id=$1`,[id]);return r.rows[0];}
router.get('/',handle(async(req,res)=>{const p=await load(pool,req.user.id);
 if(!p.onboarding_completed_at)await pool.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status) VALUES($1,'perfil','Completa tu perfil','Faltan datos necesarios para reservar o publicar packs. Toca para continuar.','{"type":"profile_required"}','profile:required','skipped') ON CONFLICT(user_id,event_key) DO NOTHING`,[req.user.id]);
 res.json({profile:p,missing:missingFields(p,p.rol),show:!p.onboarding_completed_at&&!p.onboarding_deferred_at});}));
router.put('/',handle(async(req,res)=>{
 const b=req.body||{};const strings=['nombre','telefono','ciudad','direccion','nombre_comercio','store_direccion','descripcion','horario_recogida'];
 if(strings.some(k=>b[k]!==undefined&&(typeof b[k]!=='string'||b[k].length>(k==='telefono'?20:['nombre','nombre_comercio'].includes(k)?255:1000))))return res.status(400).json({msg:'Datos de perfil inválidos.'});
 for(const [key,min,max] of [['latitud',-90,90],['longitud',-180,180]])if(b[key]!==undefined&&(b[key]===null||!Number.isFinite(Number(b[key]))||Number(b[key])<min||Number(b[key])>max))return res.status(400).json({msg:'Ubicación inválida.'});
 if(b.etiquetas!==undefined&&(!Array.isArray(b.etiquetas)||b.etiquetas.length>12||b.etiquetas.some(t=>typeof t!=='string'||!t.trim()||t.trim().length>40)))return res.status(400).json({msg:'Elige hasta 12 categorías de máximo 40 caracteres.'});
 for(const k of ['business_gps_enabled','inbox_enabled','push_enabled'])if(b[k]!==undefined&&typeof b[k]!=='boolean')return res.status(400).json({msg:'Preferencias inválidas.'});
 const c=await pool.connect();try{await c.query('BEGIN');
 await c.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[req.user.id]);
 if(b.nombre!==undefined)await c.query('UPDATE users SET nombre=$1,updated_at=NOW() WHERE id=$2',[b.nombre.trim(),req.user.id]);
 await c.query(`INSERT INTO profiles(user_id,telefono,ciudad,direccion,location_latitude,location_longitude) VALUES($1,$2,$3,$4,$5,$6)
 ON CONFLICT(user_id) DO UPDATE SET telefono=COALESCE($2,profiles.telefono),ciudad=COALESCE($3,profiles.ciudad),direccion=COALESCE($4,profiles.direccion),location_latitude=COALESCE($5,profiles.location_latitude),location_longitude=COALESCE($6,profiles.location_longitude),updated_at=NOW()`,[req.user.id,b.telefono,b.ciudad,b.direccion,b.latitud,b.longitud]);
 if(req.user.rol==='comercio'){
 const s=await c.query('SELECT id,latitud,longitud FROM stores WHERE user_id=$1',[req.user.id]);
 const prior=s.rows[0];if(b.latitud!==undefined||b.longitud!==undefined||!prior){require('../domain/merchantCoverage').requirePoint(b.latitud??prior?.latitud,b.longitud??prior?.longitud);if(!prior||Number(b.latitud??prior.latitud)!==Number(prior.latitud)||Number(b.longitud??prior.longitud)!==Number(prior.longitud))require('../domain/merchantCoverage').requireRegistrationGPS(b.registrationGPS);}
 if(!s.rows.length){await c.query(`INSERT INTO stores(user_id,nombre_comercio,direccion,descripcion,horario,latitud,longitud,telefono,activo) VALUES($1,$2,$3,$4,$5,$6,$7,$8,false)`,[req.user.id,b.nombre_comercio||'Mi comercio',b.store_direccion||'',b.descripcion||'',b.horario_recogida||'',b.latitud,b.longitud,b.telefono]);}
 else await c.query(`UPDATE stores SET nombre_comercio=COALESCE($2,nombre_comercio),direccion=COALESCE($3,direccion),descripcion=COALESCE($4,descripcion),horario=COALESCE($5,horario),latitud=COALESCE($6,latitud),longitud=COALESCE($7,longitud),telefono=COALESCE($8,telefono),updated_at=NOW() WHERE user_id=$1`,[req.user.id,b.nombre_comercio,b.store_direccion,b.descripcion,b.horario_recogida,b.latitud,b.longitud,b.telefono]);
 }
 if(b.etiquetas!==undefined&&req.user.rol==='comercio')await c.query('UPDATE stores SET etiquetas=$2,categoria=$3 WHERE user_id=$1',[req.user.id,[...new Set(b.etiquetas.map(t=>t.trim()))],b.etiquetas[0]?.trim()||null]);
 await c.query('UPDATE profiles SET business_gps_enabled=COALESCE($2,business_gps_enabled),inbox_enabled=COALESCE($3,inbox_enabled),push_enabled=COALESCE($4,push_enabled) WHERE user_id=$1',[req.user.id,b.business_gps_enabled,b.inbox_enabled,b.push_enabled]);
 if(b.latitud!==undefined&&b.longitud!==undefined&&b.location_confirmed===true&&req.user.rol==='comercio')await c.query('UPDATE stores SET location_verified_at=NOW() WHERE user_id=$1',[req.user.id]);
 const p=await load(c,req.user.id);const missing=missingFields(p,p.rol);
 if(missing.length)await c.query('UPDATE profiles SET onboarding_completed_at=NULL WHERE user_id=$1',[req.user.id]);
 if(b.complete && missing.length){await c.query('ROLLBACK');return res.status(422).json({msg:'Completa los datos y la fotografía para terminar.',missing});}
 if(b.complete){await c.query('UPDATE profiles SET onboarding_completed_at=NOW(),onboarding_deferred_at=NULL WHERE user_id=$1',[req.user.id]);await c.query("DELETE FROM notifications WHERE user_id=$1 AND event_key='profile:required'",[req.user.id]);}
 await c.query('COMMIT');res.json({ok:true,missing});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}));
router.post('/defer',handle(async(req,res)=>{const c=await pool.connect();try{await c.query('BEGIN');
 await c.query(`INSERT INTO profiles(user_id,onboarding_deferred_at) VALUES($1,NOW()) ON CONFLICT(user_id) DO UPDATE SET onboarding_deferred_at=NOW()`,[req.user.id]);
 await c.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status) VALUES($1,'perfil','Completa tu perfil','Faltan datos necesarios para reservar o publicar packs. Toca para continuar.','{"type":"profile_required"}','profile:required','skipped') ON CONFLICT(user_id,event_key) DO UPDATE SET leido=false`,[req.user.id]);await c.query('COMMIT');res.json({ok:true});
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}}));
module.exports=router;
