const pool = require('../db');
const asyncHandler = require('../middleware/asyncHandler');
const {uploadProductImage}=require('../services/productImages');
const path = require('path');
const crypto = require('crypto');
const { assertCanPublish } = require('../services/merchantPaymentGate');
const validTime=value=>typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);
const bool=value=>value===true||value==='true';


exports.createProduct = asyncHandler(async (req, res, next) => {
    const setup=await pool.query('SELECT onboarding_completed_at FROM profiles WHERE user_id=$1',[req.user.id]);
    if(process.env.REQUIRE_COMPLETE_PROFILE==='true'&&!setup.rows[0]?.onboarding_completed_at)return res.status(422).json({msg:'Completa el perfil de tu comercio antes de publicar packs.',code:'PROFILE_REQUIRED'});
    // Extraer los datos del producto - aceptar nombres en español del frontend
    const {
        // Nombres en español del frontend
        nombre,
        descripcion,
        precio_original,
        precio_descuento,
        cantidad_inicial,
        cantidad_disponible,
        categoria,
        imagen_url: imagenUrlBody,
        // Nombres en inglés alternativos
        name,
        description,
        price,
        compare_price,
        stock,
        category,
        image_url: imageUrlBody
    } = req.body;

    const start=req.body.hora_recogida_inicio||'14:00';
    const end=req.body.hora_recogida_fin||'18:00';
    if(!validTime(start)||!validTime(end))return res.status(400).json({msg:'Horario inválido. Usa HH:mm.'});
    // Mapear a nombres reales de la BD (inglés)
    const productName = nombre || name;
    const productDescription = descripcion || description || '';
    const productPrice = Number(precio_descuento ?? price);
    const productComparePrice = Number(precio_original ?? compare_price ?? productPrice);
    const productStock = Number(cantidad_disponible ?? cantidad_inicial ?? stock ?? 0);
    const productCategory = categoria || category || 'Otros';

    // Validación básica
    if (!String(productName || '').trim() || !Number.isFinite(productPrice) || productPrice <= 0 ||
        !Number.isFinite(productComparePrice) || productComparePrice < productPrice ||
        !Number.isSafeInteger(productStock) || productStock < 0) {
        return res.status(400).json({ msg: 'Por favor, complete todos los campos obligatorios (nombre, precio, cantidad).' });
    }
    
    // El vendedor es el usuario actual - obtener store_id del usuario
    const userId = req.user.id;
    
    // Obtener store_id del usuario comercio
    const storeResult = await pool.query(
        'SELECT id FROM stores WHERE user_id = $1',
        [userId]
    );
    
    if (storeResult.rows.length === 0) {
        return res.status(400).json({ msg: 'No tienes una tienda asociada' });
    }
    
    const storeId = storeResult.rows[0].id;
    await assertCanPublish(storeId);

    const weight=req.body.peso_estimado_kg==null||req.body.peso_estimado_kg===''?null:Number(req.body.peso_estimado_kg);
    if(weight!==null&&(!Number.isFinite(weight)||weight<=0||weight>20))return res.status(400).json({msg:'El peso por pack debe ser mayor que 0 y hasta 20 kg.'});
    const requestKey = req.get('Idempotency-Key') || null;
    if (requestKey && !/^[a-zA-Z0-9_-]{16,128}$/.test(requestKey)) {
        return res.status(400).json({msg:'Clave de publicación no válida.'});
    }
    const imageDigest = req.file && req.file.buffer ? crypto.createHash('sha256').update(req.file.buffer).digest('hex') : null;
    const digest = requestKey ? crypto.createHash('sha256').update(JSON.stringify([
        productName, productDescription, productPrice, productComparePrice, productStock, productCategory,
        start, end, bool(req.body.producto_listo), weight, imageDigest, imagenUrlBody || imageUrlBody || null
    ])).digest('hex') : null;
    if (requestKey) {
        const prior = await pool.query(
            'SELECT id,nombre,descripcion,precio_descuento,precio_original,cantidad_disponible,categoria,imagen_url,activo,created_at,publication_request_digest FROM products WHERE store_id=$1 AND publication_request_key=$2',
            [storeId, requestKey]
        );
        if (prior.rows[0]) {
            const product = prior.rows[0];
            if (product.publication_request_digest !== digest) return res.status(409).json({msg:'La clave ya se usó para otro pack.'});
            delete product.publication_request_digest;
            return res.status(200).json(product);
        }
    }
    const finalImageUrl=req.file?await uploadProductImage(req.file,storeId):(imagenUrlBody||imageUrlBody||null);
    // Insertar el nuevo producto en la base de datos con columnas en español
    const newProduct = await pool.query(
        `INSERT INTO products (store_id, nombre, descripcion, precio_descuento, precio_original, 
            cantidad_disponible, categoria, imagen_url, activo, hora_recogida_inicio, hora_recogida_fin, producto_listo,peso_estimado_kg,publication_request_key,publication_request_digest)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9, $10, $11,$12,$13,$14)
            ON CONFLICT (store_id, publication_request_key) WHERE publication_request_key IS NOT NULL DO NOTHING
            RETURNING 
                id,
                nombre,
                descripcion,
                precio_descuento,
                precio_original,
                cantidad_disponible,
                categoria,
                imagen_url,
                activo,
                created_at`,
        [storeId, productName, productDescription, productPrice, productComparePrice, 
         productStock, productCategory, finalImageUrl, start, end, bool(req.body.producto_listo),weight, requestKey, digest]
    );

    if (!newProduct.rows[0] && requestKey) {
        const previous = await pool.query(
            'SELECT id,nombre,descripcion,precio_descuento,precio_original,cantidad_disponible,categoria,imagen_url,activo,created_at,publication_request_digest FROM products WHERE store_id=$1 AND publication_request_key=$2',
            [storeId, requestKey]
        );
        const product = previous.rows[0];
        if (!product || product.publication_request_digest !== digest) return res.status(409).json({msg:'La clave ya se usó para otro pack.'});
        delete product.publication_request_digest;
        return res.status(200).json(product);
    }
    res.status(201).json(newProduct.rows[0]);
});

// @desc    Obtener todos los productos de la tienda del comercio logueado
// @acceso  Privado (solo para rol 'comercio')
exports.getStoreProducts = asyncHandler(async (req, res, next) => {
    // El storeId viene del middleware getStoreId
    const storeId = req.storeId;
    
    if (!storeId) {
        return res.status(400).json({ msg: 'Store ID no disponible' });
    }

    const products = await pool.query(
        `SELECT 
            id,
            nombre,
            descripcion,
            precio_descuento,
            precio_original,
            cantidad_disponible,
            categoria,
            imagen_url,
            activo,
            destacado,
            producto_listo,
            created_at,
            updated_at
        FROM products 
        WHERE store_id = $1 
        ORDER BY created_at DESC`, 
        [storeId]
    );
    res.json(products.rows);
});

// @desc    Obtener TODOS los productos disponibles de TODAS las tiendas
// @acceso  Público
exports.getAllAvailableProducts = asyncHandler(async (req, res, next) => {
    // Obtenemos productos con aliases para compatibilidad con frontend (español)
    const products = await pool.query(
        `SELECT 
            p.id, (SELECT ROUND(AVG(r.calificacion),1) FROM reviews r WHERE r.product_id=p.id AND r.visible=true) AS calificacion_promedio,
            p.nombre,
            p.descripcion,
            p.precio_descuento,
            p.precio_original,
            p.cantidad_disponible,
            p.categoria,p.peso_estimado_kg,
            p.imagen_url, p.hora_recogida_inicio, p.hora_recogida_fin, p.producto_listo,
            p.activo,
            p.store_id,
            p.created_at,
            p.updated_at,
            -- Campos del comercio
            s.nombre_comercio,
            s.direccion,
            s.latitud,
            s.longitud,
            s.telefono
        FROM products p
        LEFT JOIN stores s ON  p.store_id = s.id
        WHERE p.cantidad_disponible > 0 AND p.activo = true AND s.activo = true
        ORDER BY p.created_at DESC`
    );
    res.json(products.rows);
});


// @desc    Actualizar un producto existente
// @acceso  Privado (solo el comercio dueño del producto)
exports.updateProduct = asyncHandler(async (req, res, next) => {
    const productId = req.params.id;
    const userId = req.user.id;
    
    // Obtener store_id del usuario
    const storeResult = await pool.query(
        'SELECT id FROM stores WHERE user_id = $1',
        [userId]
    );
    
    if (storeResult.rows.length === 0) {
        return res.status(404).json({ msg: 'No tienes una tienda asociada' });
    }
    
    const storeId = storeResult.rows[0].id;
    
    // Aceptar campos en español (frontend)
    const { 
        nombre,
        descripcion,
        precio_original,
        precio_descuento,
        cantidad_disponible,
        categoria,
        imagen_url,
        activo
    } = req.body;

    // Verificar que el producto pertenece a la tienda del usuario
    const currentProduct = await pool.query(
        'SELECT * FROM products WHERE id = $1 AND store_id = $2', 
        [productId, storeId]
    );
    if (currentProduct.rows.length === 0) {
        return res.status(404).json({ msg: 'Producto no encontrado o no tienes permiso para editarlo.' });
    }
    const current = currentProduct.rows[0];

    // Mapear campos (usar valores proporcionados o mantener actuales)
    const finalNombre = nombre || current.nombre;
    const finalDescripcion = descripcion !== undefined ? descripcion : current.descripcion;
    const finalPrecioOriginal = precio_original || current.precio_original;
    const finalPrecioDescuento = precio_descuento || current.precio_descuento;
    const finalCantidadDisponible = cantidad_disponible !== undefined ? cantidad_disponible : current.cantidad_disponible;
    const finalCategoria = categoria || current.categoria;
    const finalActivo = activo !== undefined ? bool(activo) : current.activo;
    if(activo!==undefined&&![true,false,'true','false'].includes(activo))return res.status(400).json({msg:'Disponibilidad inválida.'});
    const start=req.body.hora_recogida_inicio??current.hora_recogida_inicio;
    const end=req.body.hora_recogida_fin??current.hora_recogida_fin;
    if((start&&!validTime(start))||(end&&!validTime(end)))return res.status(400).json({msg:'Horario inválido. Usa HH:mm.'});
    const ready=req.body.producto_listo!==undefined?bool(req.body.producto_listo):current.producto_listo;
    if (!Number.isFinite(Number(finalPrecioDescuento)) || Number(finalPrecioDescuento) <= 0 ||
        !Number.isFinite(Number(finalPrecioOriginal)) || Number(finalPrecioOriginal) < Number(finalPrecioDescuento) ||
        !Number.isSafeInteger(Number(finalCantidadDisponible)) || Number(finalCantidadDisponible) < 0 ||
        typeof finalActivo !== 'boolean') {
        return res.status(400).json({ msg: 'Precio, cantidad o disponibilidad inválidos.' });
    }

    // Un pack activo solo puede publicarse o seguir editado mientras la cuenta
    // de cobro del comercio esté verificada. Despausar también vuelve a exigirla.
    if (finalActivo === true) await assertCanPublish(storeId);

    const weight=req.body.peso_estimado_kg===undefined?current.peso_estimado_kg:(req.body.peso_estimado_kg===''||req.body.peso_estimado_kg===null?null:Number(req.body.peso_estimado_kg));
    if(weight!=null&&(!Number.isFinite(Number(weight))||Number(weight)<=0||Number(weight)>20))return res.status(400).json({msg:'Peso por pack inválido (0–20 kg).'});
    const newImageUrl=req.file?await uploadProductImage(req.file,storeId):imagen_url;
    // Actualizar producto con columnas en español
    const updatedProduct = await pool.query(
        `UPDATE products SET 
            nombre = $1, 
            descripcion = $2, 
            precio_original = $3, 
            precio_descuento = $4, 
            cantidad_disponible = $5, 
            categoria = $6,
            imagen_url = $7,
            activo = $8,
            hora_recogida_inicio = $10, hora_recogida_fin = $11, producto_listo = $12,peso_estimado_kg=$13,
            updated_at = CURRENT_TIMESTAMP
         WHERE id = $9 
         RETURNING 
            id,
            nombre,
            descripcion,
            precio_descuento,
            precio_original,
            cantidad_disponible,
            categoria,
            imagen_url,
            activo,
            updated_at`,
        [
            finalNombre, 
            finalDescripcion, 
            finalPrecioOriginal, 
            finalPrecioDescuento, 
            finalCantidadDisponible, 
            finalCategoria,
            newImageUrl || current.imagen_url,
            finalActivo,
            productId, start, end, ready,weight
        ]
    );

    res.json(updatedProduct.rows[0]);
});

// @desc    Eliminar un producto
// @acceso  Privado (solo el comercio dueño del producto)
exports.deleteProduct = asyncHandler(async (req, res, next) => {
    const productId = req.params.id;
    const userId = req.user.id;
    
    // Obtener store_id del usuario
    const storeResult = await pool.query(
        'SELECT id FROM stores WHERE user_id = $1',
        [userId]
    );
    
    if (storeResult.rows.length === 0) {
        return res.status(404).json({ msg: 'No tienes una tienda asociada' });
    }
    
    const storeId = storeResult.rows[0].id;

    // Verificar propiedad y obtener imagen para eliminar
    const productResult = await pool.query(
        'SELECT imagen_url FROM products WHERE id = $1 AND store_id = $2', 
        [productId, storeId]
    );
    
    if (productResult.rows.length === 0) {
        return res.status(404).json({ msg: 'Producto no encontrado o no tienes permiso para eliminarlo.' });
    }

    // Conservar los items históricos para reseñas y estadísticas de ventas.
    await pool.query('UPDATE products SET activo = false, updated_at = NOW() WHERE id = $1', [productId]);
    
    res.json({ msg: 'Producto desactivado exitosamente.' });
});


// @desc    Obtener un único producto por su ID
// @acceso  Público
exports.getProductById = asyncHandler(async (req, res, next) => {
    const productId = req.params.id;

    const product = await pool.query(
        `SELECT 
            p.id, (SELECT ROUND(AVG(r.calificacion),1) FROM reviews r WHERE r.product_id=p.id AND r.visible=true) AS calificacion_promedio,
            p.nombre,
            p.descripcion,
            p.precio_descuento,
            p.precio_original,
            p.cantidad_disponible,
            p.categoria,p.peso_estimado_kg,
            p.imagen_url, p.hora_recogida_inicio, p.hora_recogida_fin, p.producto_listo,
            p.activo,
            p.destacado,
            p.store_id,
            p.created_at,
            -- Información de la tienda
            s.nombre_comercio,
            s.direccion,
            s.telefono,
            s.latitud,
            s.longitud
        FROM products p
        LEFT JOIN stores s ON p.store_id = s.id
        WHERE p.id = $1 AND p.activo = true AND p.cantidad_disponible > 0 AND s.activo = true`,
        [productId]
    );

    if (product.rows.length === 0) {
        return res.status(404).json({ msg: 'Producto no encontrado.' });
    }

    res.json(product.rows[0]);
});

// @desc    Obtener estadísticas de productos para la tienda del comercio
// @acceso  Privado (solo para rol 'comercio')
exports.getProductStats = asyncHandler(async (req, res, next) => {
    // El storeId viene del middleware getStoreId
    const storeId = req.storeId;
    
    if (!storeId) {
        return res.status(400).json({ msg: 'Store ID no disponible' });
    }

    const stats = await pool.query(
        `SELECT 
            p.id, (SELECT ROUND(AVG(r.calificacion),1) FROM reviews r WHERE r.product_id=p.id AND r.visible=true) AS calificacion_promedio, 
            p.nombre, 
            p.cantidad_disponible,
            p.precio_descuento,
            COUNT(oi.id) AS total_pedidos
         FROM products p
         LEFT JOIN order_items oi ON p.id = oi.product_id
         WHERE p.store_id = $1
         GROUP BY p.id
         ORDER BY total_pedidos DESC`,
        [storeId]
    );

    res.json(stats.rows);
});

// @desc    Obtener productos recomendados para el usuario basados en su historial
// @acceso  Privado (solo para rol 'comprador')
exports.getRecommendedProducts = asyncHandler(async (req, res, next) => {
    const userId = req.user.id;

    // Obtener categorías de productos que el usuario ha comprado o marcado como favoritos
    const userCategories = await pool.query(
        `SELECT DISTINCT p.categoria
         FROM products p
         LEFT JOIN order_items oi ON p.id = oi.product_id
         LEFT JOIN orders o ON oi.order_id = o.id
         LEFT JOIN favorites f ON p.store_id = f.store_id
         WHERE (o.user_id = $1 OR f.user_id = $1) AND p.categoria IS NOT NULL
         LIMIT 10`,
        [userId]
    );

    const categories = userCategories.rows.map(row => row.categoria);

    if (categories.length === 0) {
        // Si no hay categorías, devolver productos aleatorios
        const randomProducts = await pool.query(
            `SELECT 
                p.id, (SELECT ROUND(AVG(r.calificacion),1) FROM reviews r WHERE r.product_id=p.id AND r.visible=true) AS calificacion_promedio,
                p.nombre,
                p.descripcion,
                p.precio_descuento,
                p.precio_original,
                p.cantidad_disponible,
                p.categoria,p.peso_estimado_kg,
                p.imagen_url, p.hora_recogida_inicio, p.hora_recogida_fin, p.producto_listo,
                p.activo,
                s.nombre_comercio,
                s.direccion,
                s.latitud,
                s.longitud
             FROM products p
             LEFT JOIN stores s ON p.store_id = s.id
             WHERE p.cantidad_disponible > 0 AND p.activo = true AND s.activo = true
             ORDER BY RANDOM()
             LIMIT 20`
        );
        return res.json(randomProducts.rows);
    }

    // Obtener productos de las categorías favoritas del usuario
    const recommendedProducts = await pool.query(
        `SELECT 
            p.id, (SELECT ROUND(AVG(r.calificacion),1) FROM reviews r WHERE r.product_id=p.id AND r.visible=true) AS calificacion_promedio,
            p.nombre,
            p.descripcion,
            p.precio_descuento,
            p.precio_original,
            p.cantidad_disponible,
            p.categoria,p.peso_estimado_kg,
            p.imagen_url, p.hora_recogida_inicio, p.hora_recogida_fin, p.producto_listo,
            p.activo,
            s.nombre_comercio,
            s.direccion,
            s.latitud,
            s.longitud
         FROM products p
         LEFT JOIN stores s ON p.store_id = s.id
         WHERE p.categoria = ANY($1) AND p.cantidad_disponible > 0 AND p.activo = true AND s.activo = true
         ORDER BY p.created_at DESC
         LIMIT 20`,
        [categories]
    );

    res.json(recommendedProducts.rows);
});

// @desc    Obtener productos destacados (destacado = true)
// @acceso  Público
exports.getReadyProducts = asyncHandler(async (req, res, next) => {
    const readyProducts = await pool.query(
        `SELECT 
            p.id, (SELECT ROUND(AVG(r.calificacion),1) FROM reviews r WHERE r.product_id=p.id AND r.visible=true) AS calificacion_promedio,
            p.nombre,
            p.descripcion,
            p.precio_descuento,
            p.precio_original,
            p.cantidad_disponible,
            p.categoria,p.peso_estimado_kg,
            p.imagen_url, p.hora_recogida_inicio, p.hora_recogida_fin, p.producto_listo,
            p.activo,
            p.destacado,
            p.producto_listo,
            s.nombre_comercio,
            s.direccion,
            s.latitud,
            s.longitud
         FROM products p
         LEFT JOIN stores s ON p.store_id = s.id
         WHERE (p.destacado = true OR p.producto_listo = true) AND p.cantidad_disponible > 0 AND p.activo = true AND s.activo = true
         ORDER BY p.created_at DESC
         LIMIT 20`
    );

    res.json(readyProducts.rows);
});

// @desc    Obtener productos nuevos (creados hoy o de tiendas nuevas)
// @acceso  Público
exports.getNewProducts = asyncHandler(async (req, res, next) => {
    const newProducts = await pool.query(
        `SELECT 
            p.id, (SELECT ROUND(AVG(r.calificacion),1) FROM reviews r WHERE r.product_id=p.id AND r.visible=true) AS calificacion_promedio,
            p.nombre,
            p.descripcion,
            p.precio_descuento,
            p.precio_original,
            p.cantidad_disponible,
            p.categoria,p.peso_estimado_kg,
            p.imagen_url, p.hora_recogida_inicio, p.hora_recogida_fin, p.producto_listo,
            p.activo,
            p.created_at,
            s.nombre_comercio,
            s.direccion,
            s.latitud,
            s.longitud,
            s.created_at as store_created_at
         FROM products p
         LEFT JOIN stores s ON p.store_id = s.id
         WHERE p.cantidad_disponible > 0 AND p.activo = true AND s.activo = true
         AND (p.created_at >= CURRENT_DATE OR s.created_at >= CURRENT_DATE - INTERVAL '7 days')
         ORDER BY p.created_at DESC
         LIMIT 20`
    );

    res.json(newProducts.rows);
});
exports.getProductForManagement=asyncHandler(async(req,res)=>{
 const result=await pool.query('SELECT * FROM products WHERE id=$1',[req.params.id]);
 if(!result.rows.length)return res.status(404).json({msg:'Producto no encontrado.'});
 res.json(result.rows[0]);
});

exports.getPickupSlots=asyncHandler(async(req,res)=>{
 if(!/^\d+$/.test(req.params.id))return res.status(400).json({msg:'Producto inválido.'});
 const result=await pool.query(require('../utils/pickupSlots').slotsSql,[req.params.id]);
 res.json({timeZone:'America/Chihuahua',slots:result.rows.map(r=>r.pickup_at)});
});
