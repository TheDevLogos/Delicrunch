const pool = require('../db');
const { supabase } = require('../db');
const asyncHandler = require('../middleware/asyncHandler');
const crypto = require('crypto');

// Helper para subir imágenes a Supabase Storage
const uploadToSupabase = async (fileBuffer, originalFilename, folder = 'profiles') => {
    try {
        // Generar nombre único para el archivo
        const jpg=fileBuffer[0]===255&&fileBuffer[1]===216&&fileBuffer[2]===255;
        const png=fileBuffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
        const webp=fileBuffer.subarray(0,4).toString()==='RIFF'&&fileBuffer.subarray(8,12).toString()==='WEBP';
        if(!jpg&&!png&&!webp)throw Object.assign(new Error('Usa una imagen JPEG, PNG o WebP.'),{statusCode:400});
        const fileExt=jpg?'jpg':png?'png':'webp';
        const contentType=jpg?'image/jpeg':`image/${fileExt}`;
        const fileName=`${folder}/${crypto.randomBytes(16).toString('hex')}-${Date.now()}.${fileExt}`;

        // Subir a Supabase Storage en el bucket 'avatars'
        const { data, error } = await supabase.storage
            .from(process.env.PROFILE_IMAGES_BUCKET || 'delicrunch-images')
            .upload(fileName, fileBuffer, {
                contentType,
                upsert: false
            });
        
        if (error) {
            console.error('Error uploading to Supabase:', error);
            throw new Error('Error al subir imagen a Supabase Storage');
        }
        
        // Obtener URL pública
        const { data: urlData } = supabase.storage
            .from(process.env.PROFILE_IMAGES_BUCKET || 'delicrunch-images')
            .getPublicUrl(fileName);
        
        return urlData.publicUrl;
    } catch (error) {
        console.error('Error in uploadToSupabase:', error);
        throw error;
    }
};

// @desc    Obtener el perfil del usuario logueado (con datos de perfil y su tienda si es comercio)
exports.getLoggedInUserProfile = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;

    // Unimos users + profiles (datos de comprador) + stores (si es comercio)
    const profileData = await pool.query(
        `SELECT 
            u.id,
            u.nombre,
            u.email,
            u.rol,
            u.role_selected_at IS NULL AS onboarding_required,
            u.created_at,
            -- Datos del perfil extendido
            p.telefono,
            p.direccion,
            p.ciudad,
            p.foto_perfil,p.avatar_icon_id,
            p.preferencias_alimentarias,
            p.total_pedidos,
            p.total_ahorrado,
            p.co2_ahorrado,
            p.total_xp,
            -- Datos de tienda si es vendedor
            s.id AS store_id,
            s.nombre_comercio,
            s.direccion AS store_direccion,
            s.latitud,
            s.longitud,
            s.descripcion,
            s.horario AS horario_recogida,s.logo_url,s.cover_url,s.etiquetas
         FROM users u
         LEFT JOIN profiles p ON u.id = p.user_id
         LEFT JOIN stores s ON u.id = s.user_id
         WHERE u.id = $1`,
        [userId]
    );

    if (profileData.rows.length === 0) {
        return res.status(404).json({ msg: 'Perfil no encontrado.' });
    }

    res.json(profileData.rows[0]);
});

// @desc    Actualizar datos del usuario logueado (nombre, teléfono, dirección, ciudad, foto_perfil)
exports.updateLoggedInUserProfile = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;

    const { nombre, telefono, direccion, ciudad } = req.body;
    const fotoFile = req.file;
    const avatarId=req.body.avatar_icon_id;
    if(avatarId!=null&&avatarId!==''&&!/^(deli_(food|drinks|kitchen|animals|eco|fun)_[1-5]|[a-z_]{2,40})$/.test(String(avatarId)))return res.status(400).json({msg:'Avatar inválido.'});

    const client=await pool.connect();
    await client.query('BEGIN');
    try {
        // 1) Actualizar nombre del usuario si viene (users.nombre)
        if (nombre) {
            await client.query(
                `UPDATE users SET 
                    nombre = $1,
                    updated_at = NOW() 
                 WHERE id = $2`, 
                [nombre, userId]
            );
        }

        // 2) Subir foto a Supabase Storage si viene archivo
        let foto_perfil = null;
        if (fotoFile && fotoFile.buffer) {
            foto_perfil = await uploadToSupabase(fotoFile.buffer, fotoFile.originalname, 'profiles');
        }

        // 3) Hacer upsert en profiles (telefono, direccion, ciudad están en profiles, NO en users)
        const upsertResult = await client.query(
            `INSERT INTO profiles (user_id, telefono, direccion, ciudad, foto_perfil, updated_at)
             VALUES ($1, $2, $3, $4, $5, NOW())
             ON CONFLICT (user_id)
             DO UPDATE SET
                telefono = COALESCE(EXCLUDED.telefono, profiles.telefono),
                direccion = COALESCE(EXCLUDED.direccion, profiles.direccion),
                ciudad   = COALESCE(EXCLUDED.ciudad, profiles.ciudad),
                foto_perfil = COALESCE(EXCLUDED.foto_perfil, profiles.foto_perfil),
                updated_at = NOW()
             RETURNING *`,
            [userId, telefono || null, direccion || null, ciudad || null, foto_perfil]
        );

        if(avatarId!=null||fotoFile){await client.query('UPDATE profiles SET avatar_icon_id=$2 WHERE user_id=$1',[userId,fotoFile?null:(avatarId||null)]);upsertResult.rows[0].avatar_icon_id=fotoFile?null:(avatarId||null);}
        await client.query('COMMIT');

        res.json({ msg: 'Perfil actualizado correctamente', profile: upsertResult.rows[0] });
    } catch (err) {
        await client.query('ROLLBACK');
        throw err;
    } finally { client.release(); }
});

// @desc    Actualizar el perfil de la tienda para un usuario de tipo 'comercio'
exports.updateStoreProfile = asyncHandler(async (req, res, next) => {
    // Verificar que el usuario es vendedor
    const userRole = (req.user.rol || req.user.role || '').toLowerCase();
    if (!['seller', 'comercio', 'admin'].includes(userRole)) {
        return res.status(403).json({ msg: 'Acción no autorizada. Solo para comercios.' });
    }

    const { nombre_comercio, direccion, descripcion, horario_recogida, horario } = req.body;
    const userId = req.user.id;

    // Primero verificar si existe la tienda
    const storeExists = await pool.query('SELECT id,latitud,longitud FROM stores WHERE user_id = $1', [userId]);
    if(!storeExists.rows.length)require('../domain/merchantCoverage').requireRegistrationGPS(req.body.registrationGPS);else require('../domain/merchantCoverage').requirePoint(storeExists.rows[0].latitud,storeExists.rows[0].longitud);
    
    let updatedStore;
    if (storeExists.rows.length === 0) {
        // Crear tienda si no existe
        updatedStore = await pool.query(
            `INSERT INTO stores (user_id, nombre_comercio, direccion, descripcion, horario, activo,latitud,longitud)
             VALUES ($1, $2, $3, $4, $5, false,$6,$7)
             RETURNING id, user_id, nombre_comercio, direccion, descripcion, horario, activo, updated_at`,
            [userId, nombre_comercio, direccion, descripcion, horario_recogida || horario,req.body.registrationGPS?.latitude,req.body.registrationGPS?.longitude]
        );
    } else {
        // Actualizar tienda existente
        updatedStore = await pool.query(
            `UPDATE stores SET 
                nombre_comercio = COALESCE($1, nombre_comercio), 
                direccion = COALESCE($2, direccion), 
                descripcion = COALESCE($3, descripcion), 
                horario = COALESCE($4, horario),
                updated_at = NOW()
             WHERE user_id = $5 
             RETURNING id, user_id, nombre_comercio, direccion, descripcion, horario, activo, updated_at`,
            [nombre_comercio, direccion, descripcion, horario_recogida || horario, userId]
        );
    }

    res.json(updatedStore.rows[0]);
});

// @desc    Obtener datos de gamificación del usuario
// @route   GET /api/profiles/gamification
// @access  Privado
exports.uploadSetupImage = asyncHandler(async(req,res)=>{
 if(!req.file)return res.status(400).json({msg:'Selecciona una imagen.'});
 const bytes=req.file.buffer;
 const valid=(bytes[0]===255&&bytes[1]===216&&bytes[2]===255)||bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))||(bytes.subarray(0,4).toString()==='RIFF'&&bytes.subarray(8,12).toString()==='WEBP');
 if(!valid)return res.status(400).json({msg:'Usa una imagen JPEG, PNG o WebP.'});

 if(!['portrait','logo','cover'].includes(req.body.kind))return res.status(400).json({msg:'Tipo de imagen inválido.'});
 if(['logo','cover'].includes(req.body.kind)&&req.user.rol!=='comercio')return res.sendStatus(403);
 const url=await uploadToSupabase(req.file.buffer,req.file.originalname,'profiles');
 if(['logo','cover'].includes(req.body.kind)){
 if(req.user.rol!=='comercio')return res.status(403).json({msg:'Solo comercios.'});
 const column=req.body.kind==='cover'?'cover_url':'logo_url';
 const r=await pool.query(`UPDATE stores SET ${column}=$1,updated_at=NOW() WHERE user_id=$2 RETURNING id`,[url,req.user.id]);if(!r.rowCount)return res.status(409).json({msg:'Guarda primero los datos del comercio.'});
 }else await pool.query('INSERT INTO profiles(user_id,foto_perfil) VALUES($1,$2) ON CONFLICT(user_id) DO UPDATE SET foto_perfil=$2',[req.user.id,url]);
 res.json({url});
});
exports.getGamification = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;

    const result = await pool.query(
        `SELECT 
            COALESCE(p.total_xp, 0) AS total_xp,
            COALESCE(p.total_packs_saved, 0) AS total_packs_saved,
            COALESCE(p.total_ahorrado, 0) AS total_savings,
            COALESCE(p.co2_ahorrado, 0) AS total_co2_saved,
            (SELECT count(*)::int FROM reviews r WHERE r.user_id=p.user_id) AS total_reviews,
            COALESCE(p.unlocked_badges, '[]'::jsonb) AS unlocked_badges
         FROM profiles p
         WHERE p.user_id = $1`,
        [userId]
    );

    // Si no existe perfil, devolver defaults
    if (result.rows.length === 0) {
        return res.json({
            total_xp: 0,
            total_packs_saved: 0,
            total_savings: 0,
            total_co2_saved: 0,
            total_reviews: 0,
            unlocked_badges: [],
        });
    }

    res.json(result.rows[0]);
});

// @desc    Marcar que se ha mostrado el primer login modal
// @route   POST /api/profiles/first-login
// @access  Privado
exports.markFirstLoginShown = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;

    // Actualizar el perfil para marcar first_login_shown como true
    const result = await pool.query(
        `INSERT INTO profiles (user_id, first_login_shown, last_login_at, created_at, updated_at)
         VALUES ($1, true, NOW(), NOW(), NOW())
         ON CONFLICT (user_id)
         DO UPDATE SET
            first_login_shown = true,
            last_login_at = NOW(),
            updated_at = NOW()
         RETURNING first_login_shown, last_login_at`,
        [userId]
    );

    res.json({
        msg: 'First login marked as shown',
        first_login_shown: result.rows[0].first_login_shown,
        last_login_at: result.rows[0].last_login_at
    });
});

// @desc    Verificar si el usuario necesita ver el modal de primer login
// @route   GET /api/profiles/check-first-login
// @access  Privado
exports.checkFirstLogin = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;

    const result = await pool.query(
        `SELECT COALESCE(first_login_shown, false) AS first_login_shown
         FROM profiles
         WHERE user_id = $1`,
        [userId]
    );

    // Si no existe perfil, significa que nunca se ha mostrado
    const shouldShow = result.rows.length === 0 || !result.rows[0].first_login_shown;

    res.json({
        should_show_modal: shouldShow,
        first_login_shown: result.rows.length > 0 ? result.rows[0].first_login_shown : false
    });
});

// @desc    Obtener leaderboard de compradores ordenados por XP
// @route   GET /api/profiles/leaderboard
// @access  Privado
exports.getLeaderboard = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;

    // Umbrales XP por nivel — deben coincidir con Frontend/src/constants/gamification.js LEVELS
    const LEVEL_XP   = [0, 135, 340, 675, 1150, 1755, 2700, 4050, 6075, 8775, 12150, 16875, 23625, 33750, 47250];
    const LEVEL_TIER = ['BRONZE','BRONZE','BRONZE','SILVER','SILVER','SILVER','GOLD','GOLD','GOLD','PLATINUM','PLATINUM','PLATINUM','DIAMOND','DIAMOND','DIAMOND'];

    const calcLevel = (xp) => {
        for (let i = LEVEL_XP.length - 1; i >= 0; i--) {
            if (xp >= LEVEL_XP[i]) return i + 1;
        }
        return 1;
    };
    const calcTier = (level) => LEVEL_TIER[Math.min(level - 1, LEVEL_TIER.length - 1)] || 'BRONZE';

    const page=Number(req.query.page||1),limit=20;
    if(!Number.isSafeInteger(page)||page<1||page>100000)return res.status(400).json({msg:'Página de ranking inválida.'});
    const result=await pool.query(require('../domain/leaderboard').rankingSql,[userId,(page-1)*limit,limit]);
    const data=result.rows[0],convert=row=>{const xp=Number(row.xp)||0,level=calcLevel(Number(row.lifetime_xp??xp));return {...row,xp,level,tier:calcTier(level)};};
    const leaderboard=(data.leaderboard||[]).map(convert);
    const userRank=data.user_rank?convert(data.user_rank):null;

    res.json({leaderboard,userRank,total:Number(data.total),page,hasMore:page*limit<Number(data.total)});
});

exports.uploadImageBuffer=uploadToSupabase;
