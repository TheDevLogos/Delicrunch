const pool = require('../db');
const asyncHandler = require('../middleware/asyncHandler');
const { uploadStoreCover } = require('../services/storeImages');

// @desc    Obtener todas las tiendas
// @route   GET /api/stores
// @access  Público
exports.getAllStores = asyncHandler(async (req, res, next) => {
    const result = await pool.query(`
        SELECT s.id, s.nombre_comercio, s.direccion, s.latitud, s.longitud, 
               s.descripcion, s.telefono, s.horario, s.logo_url, s.cover_url, s.etiquetas,
               COUNT(DISTINCT p.id) as total_productos,
               AVG(r.calificacion) as calificacion_promedio,
               COUNT(DISTINCT r.id) as total_resenas
        FROM stores s
        LEFT JOIN products p ON s.id = p.store_id AND p.cantidad_disponible > 0 AND p.activo = true
        LEFT JOIN reviews r ON r.store_id = s.id
        WHERE s.activo = true
        GROUP BY s.id
        ORDER BY s.nombre_comercio ASC
    `);
    
    res.json({
        success: true,
        count: result.rows.length,
        data: result.rows
    });
});

// @desc    Obtener la tienda del usuario autenticado (comercio)
// @route   GET /api/stores/my-store
// @access  Privado (Solo comercios)
exports.getMyStore = asyncHandler(async (req, res, next) => {
    const userId = req.user?.id;
    if (!userId) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
    }

    const result = await pool.query(
        `SELECT s.id, s.nombre_comercio, s.direccion, s.latitud, s.longitud,
                s.descripcion, s.telefono, s.horario, s.logo_url, s.cover_url, s.etiquetas
         FROM stores s
         WHERE s.user_id = $1`,
        [userId]
    );

    if (result.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }

    res.json(result.rows[0]);
});

// @desc    Obtener todas las tiendas con ubicación y packs disponibles
// @route   GET /api/stores/with-products
// @access  Público
exports.getStoresWithProducts = asyncHandler(async (req, res, next) => {
    // Solo tiendas con packs disponibles y ubicación
    const result = await pool.query(`
        SELECT s.id, s.nombre_comercio, s.direccion, s.latitud, s.longitud, s.descripcion,
               s.logo_url, s.cover_url, s.etiquetas,
               COUNT(p.id) as productos_disponibles
        FROM stores s
        LEFT JOIN products p ON s.id = p.store_id AND p.cantidad_disponible > 0 AND p.activo = true
        WHERE s.activo = true AND s.latitud IS NOT NULL AND s.longitud IS NOT NULL
        GROUP BY s.id
        ORDER BY s.nombre_comercio ASC
    `);
    res.json(result.rows);
});

// @desc    Obtener detalles de una tienda específica con sus productos y reseñas
// @route   GET /api/stores/:id
// @access  Público
exports.getStoreById = asyncHandler(async (req, res, next) => {
    const { id } = req.params;

    // Obtener datos de la tienda usando columnas del esquema actual
    const storeResult = await pool.query(`
        SELECT s.id, s.nombre_comercio, s.direccion, s.latitud, s.longitud,
               s.descripcion, s.telefono, s.horario, s.logo_url, s.cover_url, s.etiquetas
        FROM stores s
        WHERE s.id = $1 AND s.activo = true
    `, [id]);

    if (storeResult.rows.length === 0) {
        return res.status(404).json({ msg: 'Tienda no encontrada' });
    }

    const store = storeResult.rows[0];

    // Productos activos de la tienda con métricas básicas - con aliases en español
    const productsResult = await pool.query(`
        SELECT p.id, 
               p.nombre, 
               p.descripcion, 
               p.precio_descuento, 
               p.precio_original,
               p.imagen_url, 
               p.cantidad_disponible, 
               p.categoria
        FROM products p
        WHERE p.store_id = $1 AND p.activo = true AND p.cantidad_disponible > 0
        ORDER BY p.created_at DESC
    `, [id]);

    // Reseñas de la tienda (directamente por store_id)
    const reviewsResult = await pool.query(`
        SELECT r.id, r.calificacion, r.comentario, r.created_at AS fecha,
               u.nombre AS nombre_usuario
        FROM reviews r
        JOIN users u ON r.user_id = u.id
        WHERE r.store_id = $1
        ORDER BY r.created_at DESC
        LIMIT 20
    `, [id]);

    // Rating promedio y última reseña
    const totalReviews = reviewsResult.rows.length;
    const avgRating = totalReviews > 0
        ? (reviewsResult.rows.reduce((sum, r) => sum + Number(r.calificacion || 0), 0) / totalReviews)
        : 0;
    const lastReview = reviewsResult.rows[0] || null;

    res.json({
        ...store,
        productos: productsResult.rows,
        resenas: reviewsResult.rows,
        calificacion_promedio: avgRating,
        total_resenas: totalReviews,
        ultima_resena: lastReview,
    });
});

// @desc    Actualizar portada (cover_url) de la tienda del usuario
// @route   PUT /api/stores/me/cover
// @access  Privado (Solo comercios)
exports.updateStoreCover = asyncHandler(async (req, res, next) => {
    const userId = req.user?.id;
    if (!userId) {
        return res.status(401).json({ success: false, error: 'No autenticado' });
    }
    if (req.user.rol !== 'comercio') {
        return res.status(403).json({ success: false, msg: 'Solo comercios pueden actualizar la portada.' });
    }

    // Verificar que el usuario es dueño de la tienda
    const storeResult = await pool.query(
        'SELECT id FROM stores WHERE user_id = $1',
        [userId]
    );

    if (storeResult.rows.length === 0) {
        return res.status(404).json({ success: false, error: 'Tienda no encontrada' });
    }

    const storeId = storeResult.rows[0].id;
    if (!req.file || !req.file.buffer || !req.file.buffer.length) {
        return res.status(400).json({ success: false, msg: 'Selecciona una imagen para la portada.', error: 'Selecciona una imagen para la portada.' });
    }

    // Guardar los bytes reales recibidos. Nunca aceptar una URL arbitraria del
    // cliente: la portada pertenece a la tienda y debe residir en nuestro CDN.
    const cover_url = await uploadStoreCover(req.file, storeId);

    // Actualizar cover_url
    const updateResult = await pool.query(
        'UPDATE stores SET cover_url = $1, updated_at = NOW() WHERE id = $2 RETURNING id, nombre_comercio, cover_url, updated_at',
        [cover_url, storeId]
    );

    res.json({
        success: true,
        message: 'Portada actualizada',
        cover_url,
        store: updateResult.rows[0]
    });
});

