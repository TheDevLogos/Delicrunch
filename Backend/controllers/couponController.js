/**
 * Coupon Controller
 * Gestión de cupones para el sistema de recompensas
 */
const pool = require('../db');

/**
 * Obtener todos los cupones del usuario
 */
const getMyCoupons = async (req, res) => {
  try {
    const userId = req.user.id;
    const { status } = req.query;

    let query = `
      SELECT 
        id, code, name, description, type, value, category,
        min_purchase, max_discount, icon, color, extra_discount,
        status, obtained_at, expires_at, used_at, level_obtained, source,
        CASE WHEN status = 'used' THEN 'used'
             WHEN expires_at < NOW() THEN 'expired' ELSE status END as current_status
      FROM user_coupons 
      WHERE user_id = $1
    `;
    const params = [userId];

    if (status === 'active') {
      query += ` AND status = 'active' AND expires_at > NOW()`;
    } else if (status === 'used') {
      query += ` AND status = 'used'`;
    } else if (status === 'expired') {
      query += ` AND (status = 'expired' OR expires_at < NOW())`;
    }

    query += ` ORDER BY 
      CASE WHEN status = 'active' AND expires_at > NOW() THEN 0 ELSE 1 END,
      expires_at ASC`;

    const result = await pool.query(query, params);

    // Agrupar por estado
    const coupons = {
      active: result.rows.filter(c => c.current_status === 'active' && new Date(c.expires_at) > new Date()),
      used: result.rows.filter(c => c.current_status === 'used'),
      expired: result.rows.filter(c => c.current_status === 'expired')
    };

    res.json({
      success: true,
      coupons: status ? result.rows : coupons,
      counts: {
        active: coupons.active.length,
        used: coupons.used.length,
        expired: coupons.expired.length
      }
    });
  } catch (error) {
    console.error('Error getting coupons:', error);
    res.status(500).json({ success: false, error: 'Error al obtener cupones' });
  }
};

/**
 * Obtener cupones disponibles para aplicar a una compra
 */
const getAvailableCoupons = async (req,res)=>{try{const {couponDiscount}=require('../domain/rescueImpact');const q=Number(req.query.quantity??1);if(!Number.isSafeInteger(q)||q<1||q>100)return res.status(400).json({error:'Cantidad inválida'});let p,subtotal;if(req.query.productId){if(!Number.isSafeInteger(Number(req.query.productId)))return res.sendStatus(400);const r=await pool.query('SELECT p.* FROM products p JOIN stores s ON s.id=p.store_id WHERE p.id=$1 AND p.activo AND s.activo',[req.query.productId]);p=r.rows[0];if(!p)return res.status(409).json({error:'Pack no disponible'});subtotal=Math.round(Number(p.precio_descuento)*q*100)/100;}else{subtotal=Number(req.query.total||0);if(!Number.isFinite(subtotal)||subtotal<0)return res.sendStatus(400);p={categoria:req.query.category||'ALL',precio_descuento:subtotal/q};}const r=await pool.query("SELECT * FROM user_coupons WHERE user_id=$1 AND status='active' AND expires_at>NOW() ORDER BY expires_at,id",[req.user.id]);const coupons=[],unavailable=[];for(const c of r.rows){try{coupons.push({...c,potential_discount:couponDiscount(c,p,q,subtotal)});}catch(e){unavailable.push({id:c.id,name:c.name,reason:e.message});}}res.json({success:true,coupons,unavailable,count:coupons.length});}catch(e){res.status(500).json({success:false,error:'No se pudieron consultar los cupones.'});}};

/**
 * Otorgar cupón por subir de nivel
 */
const grantLevelCoupon = async (req, res) => {
  const client = await pool.connect();
  try {
    const userId = req.user.id;
    const level = Number(req.body.level);
    const definitionId=req.body.definitionId==null?null:Number(req.body.definitionId);
    if(definitionId!==null&&(!Number.isSafeInteger(definitionId)||definitionId<=0))return res.status(400).json({error:"Cupón inválido"});
    if (!Number.isInteger(level) || level < 1 || level > 15) {
      return res.status(400).json({ success: false, error: 'Nivel inválido' });
    }

    await client.query('BEGIN');

    const profileResult = await client.query(
      'SELECT COALESCE(total_xp, 0) AS total_xp FROM profiles WHERE user_id = $1 FOR UPDATE',
      [userId]
    );
    const levelThresholds = [0, 135, 340, 675, 1150, 1755, 2700, 4050, 6075, 8775, 12150, 16875, 23625, 33750, 47250];
    if (Number(profileResult.rows[0]?.total_xp || 0) < levelThresholds[level - 1]) {
      await client.query('ROLLBACK');
      return res.status(403).json({ success: false, error: 'Aún no alcanzas este nivel' });
    }

    // Buscar definición de cupón para este nivel
    const defResult = await client.query(`
      SELECT * FROM coupon_definitions 
      WHERE level_required = $1 AND is_active = true AND ($2::integer IS NULL OR id=$2)
      ORDER BY id LIMIT 1
    `, [level,definitionId]);

    if (defResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.json({ success: true, message: 'No hay cupón para este nivel', coupon: null });
    }

    const couponDef = defResult.rows[0];

    // Verificar si ya tiene este cupón
    const existing = await client.query(`
      SELECT id FROM user_coupons 
      WHERE user_id = $1 AND coupon_definition_id = $2 AND level_obtained = $3
    `, [userId, couponDef.id, level]);

    if (existing.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.json({ success: true, message: 'Cupón ya otorgado', coupon: null });
    }

    // Calcular fecha de expiración
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + couponDef.valid_days);

    // Crear instancia de cupón para el usuario
    const insertResult = await client.query(`
      INSERT INTO user_coupons (
        user_id, coupon_definition_id, code, name, description, type, value,
        category, min_purchase, max_discount, icon, color, extra_discount,
        expires_at, level_obtained, source
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'level_reward')
      RETURNING *
    `, [
      userId, couponDef.id, `${couponDef.code}_${userId}_${Date.now()}`,
      couponDef.name, couponDef.description || `Recompensa por alcanzar nivel ${level}`,
      couponDef.type, couponDef.value, couponDef.category,
      couponDef.min_purchase, couponDef.max_discount,
      couponDef.icon, couponDef.color, couponDef.extra_discount,
      expiresAt, level
    ]);

    await client.query('COMMIT');

    res.json({
      success: true,
      message: `¡Felicidades! Has desbloqueado: ${couponDef.name}`,
      coupon: insertResult.rows[0]
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Error granting level coupon:', error);
    res.status(500).json({ success: false, error: 'Error al otorgar cupón' });
  } finally {
    client.release();
  }
};

/**
 * Obtener historial de XP
 */
const getXpHistory = async (req, res) => {
  try {
    const userId = req.user.id;
    const { limit = 20 } = req.query;

    const result = await pool.query(`
      SELECT * FROM xp_transactions 
      WHERE user_id = $1 
      ORDER BY created_at DESC 
      LIMIT $2
    `, [userId, parseInt(limit)]);

    // Obtener total
    const totalResult = await pool.query(`
      SELECT COALESCE(SUM(amount), 0) as total_xp FROM xp_transactions WHERE user_id = $1
    `, [userId]);

    res.json({
      success: true,
      transactions: result.rows,
      totalXp: parseInt(totalResult.rows[0].total_xp)
    });
  } catch (error) {
    console.error('Error getting XP history:', error);
    res.status(500).json({ success: false, error: 'Error al obtener historial de XP' });
  }
};

/**
 * Obtener estadísticas de gamificación del usuario
 */
const getGamificationStats = async (req, res) => {
  try {
    const userId = req.user.id;

    // Stats del perfil
    const profileResult = await pool.query(`
      SELECT total_xp, current_level, current_streak, best_streak, last_purchase_date
      FROM profiles WHERE user_id = $1
    `, [userId]);

    // Cupones activos
    const couponsResult = await pool.query(`
      SELECT COUNT(*) as active_coupons 
      FROM user_coupons 
      WHERE user_id = $1 AND status = 'active' AND expires_at > NOW()
    `, [userId]);

    // Cupones usados este mes
    const usedThisMonthResult = await pool.query(`
      SELECT COUNT(*) as used_this_month, COALESCE(SUM(value), 0) as savings_this_month
      FROM user_coupons 
      WHERE user_id = $1 AND status = 'used' 
        AND used_at >= DATE_TRUNC('month', CURRENT_DATE)
    `, [userId]);

    // XP ganado este mes
    const xpThisMonthResult = await pool.query(`
      SELECT COALESCE(SUM(amount), 0) as xp_this_month
      FROM xp_transactions 
      WHERE user_id = $1 
        AND created_at >= DATE_TRUNC('month', CURRENT_DATE)
    `, [userId]);

    const profile = profileResult.rows[0] || {};
    
    res.json({
      success: true,
      stats: {
        totalXp: profile.total_xp || 0,
        currentLevel: profile.current_level || 1,
        currentStreak: profile.current_streak || 0,
        bestStreak: profile.best_streak || 0,
        lastPurchaseDate: profile.last_purchase_date,
        activeCoupons: parseInt(couponsResult.rows[0].active_coupons),
        usedThisMonth: parseInt(usedThisMonthResult.rows[0].used_this_month),
        savingsThisMonth: parseFloat(usedThisMonthResult.rows[0].savings_this_month),
        xpThisMonth: parseInt(xpThisMonthResult.rows[0].xp_this_month)
      }
    });
  } catch (error) {
    console.error('Error getting gamification stats:', error);
    res.status(500).json({ success: false, error: 'Error al obtener estadísticas' });
  }
};

/**
 * Obtener definiciones de cupones agrupadas por nivel indicando si el usuario las tiene
 * @route GET /api/coupons/definitions
 */
const getLevelCoupons = async (req, res) => {
  try {
    const userId = req.user.id;

    // Calcular nivel desde total_xp (no leer current_level que puede estar desactualizado)
    const LEVEL_XP = [0, 135, 340, 675, 1150, 1755, 2700, 4050, 6075, 8775, 12150, 16875, 23625, 33750, 47250];
    const profileRes = await pool.query('SELECT total_xp, total_pedidos FROM profiles WHERE user_id = $1', [userId]);
    const totalXP = parseInt((profileRes.rows[0] || {}).total_xp) || 0;
    let currentLevel = 1;
    for (let i = LEVEL_XP.length - 1; i >= 0; i--) {
      if (totalXP >= LEVEL_XP[i]) { currentLevel = i + 1; break; }
    }

    // Obtener todas las definiciones activas
    const defsRes = await pool.query('SELECT * FROM coupon_definitions WHERE is_active = true ORDER BY level_required ASC');
    const defs = defsRes.rows;

    // Obtener cupones del usuario para saber qué ya tiene
    const userCouponsRes = await pool.query('SELECT coupon_definition_id, id, status FROM user_coupons WHERE user_id = $1', [userId]);
    const owned = new Map();
    userCouponsRes.rows.forEach(r => {
      if (!owned.has(r.coupon_definition_id)) owned.set(r.coupon_definition_id, []);
      owned.get(r.coupon_definition_id).push({ id: r.id, status: r.status });
    });

    // Agrupar por nivel
    const byLevel = {};
    defs.forEach(def => {
      const lvl = def.level_required || 1;
      if (!byLevel[lvl]) byLevel[lvl] = { level: lvl, definitions: [] };

      const has = owned.has(def.id) ? true : false;
      const unlocked = lvl <= currentLevel;

      byLevel[lvl].definitions.push({
        definition: def,
        unlocked,
        has,
        ownedInstances: owned.get(def.id) || []
      });
    });

    res.json({ success: true, currentLevel, levels: Object.values(byLevel) });
  } catch (error) {
    console.error('Error getting level coupons:', error);
    res.status(500).json({ success: false, error: 'Error al obtener definiciones de cupones' });
  }
};

module.exports = {
  getMyCoupons,
  getAvailableCoupons,
  grantLevelCoupon,
  getXpHistory,
  getGamificationStats
  ,getLevelCoupons
};
