const router = require('express').Router();
const pool = require('../db');
const protect = require('../middleware/authMiddleware');
const asyncHandler = require('../middleware/asyncHandler');
router.use(protect);
router.post('/test-push',asyncHandler(async(req,res)=>{
 const ready=await pool.query('SELECT push_enabled,EXISTS(SELECT 1 FROM push_devices WHERE user_id=$1 AND disabled_at IS NULL) AS device FROM profiles WHERE user_id=$1',[req.user.id]);
 if(!ready.rows[0]?.push_enabled||!ready.rows[0]?.device)return res.status(409).json({msg:'Activa push en este dispositivo antes de probar.'});
 await pool.query(`INSERT INTO notifications(user_id,tipo,titulo,mensaje,data,event_key,push_status) VALUES($1,'sistema','Prueba de notificaciones','Este es tu aviso de prueba de DeliCrunch.','{"type":"push_test"}'::jsonb,'push-test:'||floor(extract(epoch FROM NOW())/60)::text,'pending') ON CONFLICT(user_id,event_key) DO NOTHING`,[req.user.id]);
 res.status(202).json({queued:true});
}));
router.get('/preferences',asyncHandler(async(req,res)=>{const r=await pool.query('SELECT inbox_enabled,push_enabled,promotions_enabled FROM profiles WHERE user_id=$1',[req.user.id]);res.json(r.rows[0]||{inbox_enabled:true,push_enabled:false,promotions_enabled:false});}));
router.put('/preferences',asyncHandler(async(req,res)=>{const b=req.body||{};if(['inbox_enabled','push_enabled','promotions_enabled'].some(k=>typeof b[k]!=='boolean'))return res.status(400).json({msg:'Preferencias inválidas.'});
 await pool.query(`INSERT INTO profiles(user_id,inbox_enabled,push_enabled,promotions_enabled) VALUES($1,$2,$3,$4) ON CONFLICT(user_id) DO UPDATE SET inbox_enabled=$2,push_enabled=$3,promotions_enabled=$4`,[req.user.id,b.inbox_enabled,b.push_enabled,b.promotions_enabled]);res.json(b);
}));
router.get('/', asyncHandler(async (req, res) => {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
  const before = req.query.before;
  if (before && !/^\d+$/.test(before)) return res.status(400).json({ msg: 'Cursor inválido.' });
  const [items, count] = await Promise.all([
    pool.query(`SELECT id, tipo, titulo, mensaje, leido, data, created_at FROM notifications
      WHERE user_id=$1 AND (data->>'type' IS DISTINCT FROM 'campaign' OR EXISTS(SELECT 1 FROM profiles WHERE profiles.user_id=$1 AND inbox_enabled)) AND visible_at<=NOW() AND ($2::bigint IS NULL OR id<$2) ORDER BY id DESC LIMIT $3`, [req.user.id, before || null, limit]),
    pool.query(`SELECT COUNT(*)::int AS count FROM notifications WHERE user_id=$1 AND (data->>'type' IS DISTINCT FROM 'campaign' OR EXISTS(SELECT 1 FROM profiles WHERE profiles.user_id=$1 AND inbox_enabled)) AND leido=false AND visible_at<=NOW()`, [req.user.id]),
  ]);
  res.json({ notifications: items.rows, unread: count.rows[0].count,
    nextCursor: items.rows.length === limit ? items.rows[items.rows.length - 1].id : null });
}));
router.patch('/read-all', asyncHandler(async (req, res) => {
  // Only acknowledge what the client actually saw, preserving newly arriving notices.
  if (!/^\d+$/.test(String(req.body.throughId || ''))) return res.status(400).json({ msg: 'Referencia inválida.' });
  await pool.query(`UPDATE notifications SET leido=true WHERE user_id=$1 AND (data->>'type' IS DISTINCT FROM 'campaign' OR EXISTS(SELECT 1 FROM profiles WHERE profiles.user_id=$1 AND inbox_enabled)) AND visible_at<=NOW() AND id<=$2 AND leido=false`, [req.user.id, req.body.throughId]);
  res.json({ ok: true });
}));
router.patch('/:id/read', asyncHandler(async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ msg: 'Aviso inválido.' });
  const result = await pool.query('UPDATE notifications SET leido=true WHERE id=$1 AND user_id=$2 RETURNING id', [req.params.id, req.user.id]);
  if (!result.rowCount) return res.status(404).json({ msg: 'Aviso no encontrado.' });
  res.json({ ok: true });
}));
module.exports = router;
