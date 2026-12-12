const pool = require('../db');
const { randomInt } = require('crypto');
const { calculateCO2Saved } = require('../utils/co2Factors');
const {estimateImpact,rewardPreview,flashEligibility,couponDiscount}=require('../domain/rescueImpact');
const LEVEL_XP = [0, 135, 340, 675, 1150, 1755, 2700, 4050, 6075, 8775, 12150, 16875, 23625, 33750, 47250];
const asyncHandler = require('../middleware/asyncHandler');


/**
 * Genera un código de recogida legible estilo TGTG (ej: AB-123)
 */
const generatePickupCode = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // Sin I, O para evitar confusión
    const nums = '0123456789';
    let code = '';
    code += chars.charAt(randomInt(chars.length));
    code += chars.charAt(randomInt(chars.length));
    code += '-';
    for (let i = 0; i < 5; i += 1) code += nums.charAt(randomInt(nums.length));
    return code;
};

// @desc    Reservar un producto y emitir un ticket para pago en efectivo en tienda
// @route   POST /api/orders
// @access  Privado (comprador)
exports.createOrder = asyncHandler(async (req, res, next) => {
    const roleResult = await pool.query('SELECT rol FROM users WHERE id = $1', [req.user.id]);
    const userRole = (roleResult.rows[0]?.rol || '').toLowerCase();
    if (!['buyer', 'comprador', 'admin'].includes(userRole)) {
        return res.status(403).json({ msg: 'Solo los compradores pueden realizar pedidos.' });
    }

    const { productId, cantidad = 1, couponId = null, notas = '', requestId = null, pickupAt = null } = req.body;
    const userId = req.user.id;
    const method=req.body.paymentMethod||'efectivo';
    if(!['efectivo','stripe'].includes(method))return res.status(400).json({msg:'Medio de pago inválido.'});
    const stripeConnect=method==='stripe'?require('../services/stripeConnect'):null;
    if(stripeConnect)stripeConnect.assertEnabled();
    const ready=await pool.query('SELECT onboarding_completed_at FROM profiles WHERE user_id=$1',[userId]);
    const allowIncompleteTestProfile = process.env.STRIPE_QA_OPTIONAL_PROFILE === 'true' && process.env.NODE_ENV === 'test' && String(process.env.STRIPE_SECRET_KEY || '').startsWith('sk_test_');
    if(!allowIncompleteTestProfile && (method==='stripe'||process.env.REQUIRE_COMPLETE_PROFILE==='true')&&!ready.rows[0]?.onboarding_completed_at)return res.status(422).json({msg:'Completa tu perfil antes de reservar.',code:'PROFILE_REQUIRED'});


    if (!Number.isSafeInteger(Number(productId)) || Number(productId) <= 0 ||
        !Number.isSafeInteger(Number(cantidad)) || Number(cantidad) <= 0 || Number(cantidad) > 100 ||
        (couponId !== null && (!Number.isSafeInteger(Number(couponId)) || Number(couponId) <= 0)) ||
        typeof notas !== 'string' || notas.trim().length > 500) {
        return res.status(400).json({ msg: 'Producto o cantidad inválida.' });
    }

    if (requestId !== null && (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(requestId))) return res.status(400).json({msg:'Referencia de solicitud inválida.'});

    const client = await pool.connect();
    let committed = false;

    try {
        await client.query('BEGIN');
        await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[userId]);

        if (requestId) {
            await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`${userId}:${requestId}`]);
            const previous=await client.query(`SELECT o.*,oi.cantidad,p.nombre AS nombre_producto,s.nombre_comercio FROM orders o JOIN order_items oi ON oi.order_id=o.id JOIN products p ON p.id=oi.product_id JOIN stores s ON s.id=o.store_id WHERE o.user_id=$1 AND o.client_request_id=$2`,[userId,requestId]);
            if(previous.rows.length) {
                await client.query('COMMIT');committed=true;
                return res.status(200).json({...previous.rows[0],replayed:true});
            }
        }

        // 1. Obtener producto con bloqueo para evitar race conditions
        const productResult = await client.query(
            `SELECT p.*, s.nombre_comercio as seller_name, s.direccion as store_address, s.activo as store_active
             FROM products p 
             LEFT JOIN stores s ON p.store_id = s.id 
             WHERE p.id = $1 FOR UPDATE OF p`,
            [productId]
        );
        
        if (productResult.rows.length === 0) {
            throw new Error('Producto no encontrado.');
        }

        const product = productResult.rows[0];

        if (!product.activo || !product.store_id || !product.store_active) {
            throw new Error('Producto no disponible.');
        }

        const availableSlots=await client.query(require('../utils/pickupSlots').slotsSql,[productId]);
        const selectedPickup=pickupAt ? new Date(pickupAt) : new Date(availableSlots.rows[0]?.pickup_at);
        if(!Number.isFinite(selectedPickup.getTime()) || !availableSlots.rows.some(r=>new Date(r.pickup_at).getTime()===selectedPickup.getTime())) throw new Error('Horario de recogida no disponible. Elige otro horario.');

        // 2. Verificar stock
        if (product.cantidad_disponible < cantidad) {
            throw new Error(`Stock insuficiente. Solo hay ${product.cantidad_disponible} disponibles.`);
        }

        // 3. Calcular totales
        const subtotal = Math.round(parseFloat(product.precio_descuento) * Number(cantidad)*100)/100;
        if (!Number.isFinite(subtotal) || subtotal < 0) {
            throw new Error('Precio del producto inválido.');
        }
        // Delicrunch no cobra ni transfiere dinero en reservas en efectivo.
        let comisionPlataforma = 0;
        let discount = 0,couponFunding=0;
        if (couponId !== null) {
            const couponResult = await client.query(
                `SELECT * FROM user_coupons WHERE id = $1 AND user_id = $2 FOR UPDATE`,
                [couponId, userId]
            );
            const coupon = couponResult.rows[0];
            discount=couponDiscount(coupon,product,Number(cantidad),subtotal);
            if(coupon.funded_by!=='merchant')couponFunding=discount;
        }
        const total = Math.round((subtotal - discount) * 100) / 100;
        let stripeConnection=null,stripeQuote=null,splitQuote=null;
        if(method==='stripe'){
          if(couponFunding>0 && !(process.env.NODE_ENV==='test' && process.env.STRIPE_FUNDED_COUPON_TEST==='true' && stripeConnect.modeFromSecret()==='test'))throw Object.assign(Error('Los cupones financiados por Administración deben pagarse al recoger por ahora.'),{statusCode:409});
          stripeConnection=await stripeConnect.forStore(product.store_id,client);
          if(!stripeConnect.accountReady(stripeConnection))throw Object.assign(Error('El comercio debe terminar la verificación de Stripe antes de recibir pagos.'),{statusCode:409});
          stripeQuote=stripeConnect.quote(total);
          if(couponFunding>0) splitQuote=require('../domain/promotionFunding').stripeFundedSnapshot(subtotal,couponFunding);
          comisionPlataforma=stripeQuote.platformFee;
        }

        if(method==='efectivo'&&couponFunding>0){splitQuote=require('../domain/promotionFunding').cashRecoveryQuote(subtotal,couponFunding);comisionPlataforma=splitQuote.grossFee;}
        const impact=estimateImpact(product,Number(cantidad));
        const flashId=await flashEligibility(client,userId,product,req.body.campaignId??null);
        const savings=Math.round((Number(product.precio_original)*Number(cantidad)-total)*100)/100;
        const rewards=rewardPreview(Number(cantidad),Math.max(0,savings),impact.kgCO2e,!!flashId);
        // 4. Generar código de recogida único
        let codigoRecogida;
        let codigoUnico = false;
        for (let attempt = 0; attempt < 20 && !codigoUnico; attempt += 1) {
            codigoRecogida = generatePickupCode();
            const existe = await client.query(
                "SELECT id FROM orders WHERE codigo_recogida = $1",
                [codigoRecogida]
            );
            if (existe.rows.length === 0) codigoUnico = true;
        }
        if (!codigoUnico) throw new Error('No se pudo emitir un código de recogida.');

        // 5. Reservar stock
        await client.query(
            'UPDATE products SET cantidad_disponible = cantidad_disponible - $1 WHERE id = $2',
            [cantidad, productId]
        );

        // 6. Crear el pedido
        const orderResult = await client.query(
            `INSERT INTO orders (
                user_id, store_id, codigo_recogida, subtotal, 
                total, comision_plataforma, estado, metodo_pago, coupon_id, coupon_discount, notas, client_request_id, fecha_recogida_programada
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
            RETURNING *`,
            [
                userId, 
                product.store_id, 
                codigoRecogida, 
                subtotal, 
                total,
                comisionPlataforma,
                method==='stripe'?'pendiente':'confirmado',
                method,
                couponId,
                discount,
                notas.trim() || null,
                requestId, selectedPickup.toISOString()
            ]
        );

        const newOrder = orderResult.rows[0];
        await client.query('UPDATE orders SET flash_deal=$2,flash_campaign_id=$3,xp_preview=$4 WHERE id=$1',[newOrder.id,!!flashId,flashId,rewards]);
        if(couponFunding>0)await client.query('UPDATE orders SET admin_coupon_funding=$2 WHERE id=$1',[newOrder.id,couponFunding]);
        Object.assign(newOrder,{admin_coupon_funding:couponFunding,flash_deal:!!flashId,flash_campaign_id:flashId,xp_preview:rewards});
        if(method==='stripe'){
          if(total<=0)throw Object.assign(Error('Usa efectivo para una reserva sin importe pendiente.'),{statusCode:409});
          await client.query("UPDATE orders SET dc_payment_state='pending' WHERE id=$1",[newOrder.id]);
          const session=await client.query(
            "INSERT INTO checkout_sessions(order_id,user_id,external_reference,expires_at,stripe_account_id,platform_fee_cents,save_payment_method) VALUES($1,$2,$3,LEAST(NOW()+INTERVAL '15 minutes',$4::timestamptz),$5,$6,$7) RETURNING expires_at",
            [newOrder.id,userId,require('crypto').randomUUID(),selectedPickup.toISOString(),stripeConnection.stripe_account_id,stripeQuote.platformFeeCents,req.body.savePaymentMethod===true]
          );
          newOrder.dc_payment_state='pending';newOrder.payment_expires_at=session.rows[0].expires_at;
        }

        if (couponId !== null) {
            await client.query(
                `UPDATE user_coupons SET status = 'used', used_at = NOW(), used_in_order_id = $1
                 WHERE id = $2 AND user_id = $3`,
                [newOrder.id, couponId, userId]
            );
        }

        // 7. Crear items del pedido
        await client.query(
            `INSERT INTO order_items (order_id, product_id, cantidad, precio_unitario, subtotal, precio_original, categoria_snapshot)
             VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [newOrder.id, productId, cantidad, product.precio_descuento, subtotal, product.precio_original, product.categoria]
        );

        await client.query('UPDATE order_items SET impact_snapshot=$2 WHERE order_id=$1',[newOrder.id,impact]);
        if(couponFunding>0){
          const snapshot={...splitQuote,couponName:null,couponCode:null,grossPrice:subtotal,customerPaid:total,products:[{name:product.nombre,quantity:Number(cantidad)}],storeName:product.seller_name,retailPrice:Math.round(Number(product.precio_original)*Number(cantidad)*100)/100};
          await client.query(`INSERT INTO coupon_subsidies(order_id,store_id,coupon_id,amount,merchant_due,pricing_snapshot,reconciliation_state) SELECT $1,$2,uc.id,$4,$5,$6::jsonb||jsonb_build_object('couponName',uc.name,'couponCode',uc.code),$7 FROM user_coupons uc WHERE uc.id=$3`,[newOrder.id,product.store_id,couponId,couponFunding,splitQuote.adminDue,JSON.stringify(snapshot),method==='efectivo'?'verified':'pending']);
        }
        // El ahorro se acredita cuando el comercio verifica la entrega.
        const ahorro = Math.max(0,savings);
        const co2Ahorrado = impact.kgCO2e;

        await client.query('COMMIT');
        committed = true;

        res.status(201).json({
            ...newOrder,
            nombre_comercio: product.seller_name,
            direccion_comercio: product.store_address,
            nombre_producto: product.nombre,
            imagen_url: product.imagen_url,
            cantidad: Number(cantidad),
            impact,
            ahorro_total: ahorro,
            co2_ahorrado: co2Ahorrado,
            precio_total: total,
            ahorro,
            pago_pendiente_en_comercio: method==='efectivo'
        });

    } catch (error) {
        if (!committed) await client.query('ROLLBACK');
        console.error('Error en la transacción:', error.message);
        
        if (error.message.includes('Stock insuficiente') || error.message.includes('no encontrado') ||
            error.message.includes('no disponible') || error.message.includes('inválido') || error.message.includes('Cupón') || error.message.includes('cupón')) {
            return res.status(400).json({ msg: error.message });
        }
        next(error);
    } finally {
        client.release();
    }
});

// Detalle para el dueño del comercio. El código de recogida sigue siendo
// exclusivo del cliente y se pide al entregar; aquí se muestra la referencia.
exports.getMerchantOrderById = asyncHandler(async (req, res) => {
    const orderId = Number(req.params.id);
    if (!Number.isSafeInteger(orderId) || orderId <= 0) {
        return res.status(400).json({ msg: 'Pedido inválido.' });
    }
    const result = await pool.query(
        `SELECT o.id, o.estado, o.created_at, o.total, o.subtotal, o.fecha_recogida_real, o.fecha_recogida_programada, o.notas, o.metodo_pago, o.dc_payment_state, EXISTS(SELECT 1 FROM stripe_dispute_guard dg WHERE dg.order_id=o.id) AS dispute_review_required,
                u.nombre AS nombre_comprador, p.nombre AS nombre_producto, p.nombre AS product_name, p.imagen_url,
                s.direccion AS street, s.telefono AS phone, s.nombre_comercio AS seller_name,
                s.direccion, s.telefono, s.latitud, s.longitud, p.hora_recogida_inicio, p.hora_recogida_fin,
                oi.product_id, oi.cantidad AS quantity, oi.precio_unitario AS unit_price,
                oi.cantidad, oi.precio_unitario, s.nombre_comercio
         FROM orders o JOIN stores s ON s.id = o.store_id
         JOIN users u ON u.id = o.user_id
         JOIN order_items oi ON oi.order_id = o.id
         JOIN products p ON p.id = oi.product_id
         WHERE o.id = $1 AND s.user_id = $2`,
        [orderId, req.user.id]
    );
    if (!result.rows.length) return res.status(404).json({ msg: 'Pedido no encontrado.' });
    return res.json({ ...result.rows[0], ticket_reference: `DC-${String(orderId).padStart(6, '0')}` });
});

// @desc    Obtener un pedido específico por ID
// @route   GET /api/orders/:id
// @access  Privado (propietario del pedido o admin)
exports.getOrderById = asyncHandler(async (req, res, next) => {
    const { id } = req.params;
    const userId = req.user.id;
    const roleResult = await pool.query('SELECT rol FROM users WHERE id = $1', [userId]);
    const userRole = (roleResult.rows[0]?.rol || '').toLowerCase();

    const orderResult = await pool.query(
        `SELECT o.*, EXISTS(SELECT 1 FROM stripe_dispute_guard dg WHERE dg.order_id=o.id) AS dispute_review_required,
                s.nombre_comercio as seller_name, s.direccion as street, s.telefono as phone, 
                s.latitud as latitude, s.longitud as longitude,
                oi.product_id, oi.cantidad as quantity, oi.precio_unitario as unit_price,
                p.nombre AS product_name, p.nombre AS nombre_producto, p.imagen_url,
                s.nombre_comercio, s.direccion, s.telefono, s.latitud, s.longitud,
                p.hora_recogida_inicio, p.hora_recogida_fin
         FROM orders o
         LEFT JOIN stores s ON o.store_id = s.id
         LEFT JOIN order_items oi ON oi.order_id = o.id
         LEFT JOIN products p ON oi.product_id = p.id
         WHERE o.id = $1`,
        [id]
    );

    if (orderResult.rows.length === 0) {
        return res.status(404).json({ msg: 'Pedido no encontrado.' });
    }

    const order = orderResult.rows[0];

    // Verificar que el usuario sea el dueño del pedido o admin
    if (String(order.user_id) !== String(userId) && !['admin', 'administrador'].includes(userRole)) {
        return res.status(403).json({ msg: 'No tienes permiso para ver este pedido.' });
    }

    res.json(order.dispute_review_required ? {...order,codigo_recogida:null} : order);
});

// @desc    Obtener los pedidos del comprador logueado
// @acceso  Privado (Comprador)
exports.getMyOrders = asyncHandler(async (req, res, next) => {
    // Permitir compradores y admins para pruebas - aceptar inglés y español
    const userRole = (req.user.rol || req.user.role || '').toLowerCase();
    if (!['buyer', 'comprador', 'admin'].includes(userRole)) {
        return res.status(403).json({ msg: 'Acceso denegado.' });
    }
    const orders = await pool.query(
        `SELECT
            o.id,
            o.user_id,
            o.store_id,
            o.created_at as fecha_pedido,
            COALESCE(o.fecha_recogida_real, o.fecha_recogida_programada) as fecha_recogida,
            o.created_at, o.notas, o.total,o.admin_coupon_funding,o.ready_eta,o.eta_version,o.eta_accepted_version, o.flash_deal,o.flash_campaign_id,o.xp_preview, o.fecha_recogida_programada, oi.cantidad, p.imagen_url,
            p.hora_recogida_inicio, p.hora_recogida_fin,
            o.codigo_recogida,
            o.metodo_pago, o.dc_payment_state, EXISTS(SELECT 1 FROM stripe_dispute_guard dg WHERE dg.order_id=o.id) AS dispute_review_required,
            -- Mapear estado 'recogido' a 'Recogido' para el frontend
            o.estado AS estado,
            -- Alias del total para compatibilidad con frontend
            o.total AS precio_total,
            s.nombre_comercio as nombre_comercio,
            p.nombre AS nombre_producto,
            oi.product_id AS producto_id,
            CASE WHEN r.id IS NOT NULL THEN true ELSE false END AS tiene_resena
        FROM orders o
        JOIN stores s ON o.store_id = s.id
        JOIN order_items oi ON oi.order_id = o.id
        JOIN products p ON oi.product_id = p.id
        LEFT JOIN reviews r ON o.id = r.order_id
        WHERE o.user_id = $1
        ORDER BY o.created_at DESC`,
        [req.user.id]
    );
    res.json(orders.rows.map(order=>order.dispute_review_required?{...order,codigo_recogida:null}:order));
});

// @desc    Obtener los pedidos recibidos por la tienda del comercio logueado
// @acceso  Privado (Comercio)
exports.getStoreOrders = asyncHandler(async (req, res, next) => {
    // El middleware getStoreId proporciona req.storeId
    const storeId = req.storeId;
    
    if (!storeId) {
        return res.status(400).json({ msg: 'Store ID no disponible' });
    }
    
    // Obtener todos los pedidos de esa tienda con información completa (COLUMNAS EN ESPAÑOL)
    const orders = await pool.query(
        `SELECT 
            o.*, EXISTS(SELECT 1 FROM stripe_dispute_guard dg WHERE dg.order_id=o.id) AS dispute_review_required,
            u.nombre AS nombre_comprador, 
            u.email AS email_comprador,
            oi.cantidad as cantidad, 
            oi.precio_unitario as precio_unitario,
            p.nombre AS nombre_producto, 
            p.imagen_url as imagen_url, p.hora_recogida_inicio, p.hora_recogida_fin
         FROM orders o
         JOIN users u ON o.user_id = u.id
         JOIN order_items oi ON oi.order_id = o.id
         JOIN products p ON oi.product_id = p.id
         WHERE o.store_id = $1 AND ($2::boolean IS NULL OR (o.merchant_archived_at IS NOT NULL)=$2)
         ORDER BY o.created_at DESC`,
        [storeId,req.query.view==='all'?null:req.query.view==='archived']
    );
    
    // The code is the customer's proof of pickup, so it must not be sent in
    // the merchant order list before the customer presents it.
    res.json(orders.rows.map(({ codigo_recogida, ...order }) => ({ ...order, ticket_reference: `DC-${String(order.id).padStart(6, '0')}` })));
});

// @desc    Actualizar el estado de un pedido (comercio puede marcar como listo/recogido)
// @route   PATCH /api/orders/:id
// @access  Privado (Comercio o Admin)
exports.updateOrderStatus = asyncHandler(async (req, res, next) => {
    const { id } = req.params;
    const { estado, codigo_recogida } = req.body;
    const userId = req.user.id;
    const roleResult = await pool.query('SELECT rol FROM users WHERE id = $1', [userId]);
    const userRole = (roleResult.rows[0]?.rol || '').toLowerCase();

    // Validar estado - usar nombres en español del schema
    const estadosPermitidos = ['en_preparacion', 'listo', 'recogido', 'cancelado'];
    if (!estadosPermitidos.includes(estado)) {
        return res.status(400).json({ msg: 'Estado inválido.' });
    }

    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');

        // Obtener la orden con store_id
        const orderResult = await client.query(
            'SELECT o.* FROM orders o WHERE o.id = $1 FOR UPDATE',
            [id]
        );

        if (orderResult.rows.length === 0) {
            throw new Error('Pedido no encontrado.');
        }

        const order = orderResult.rows[0];

        // Verificar permisos: solo el comercio dueño de la tienda o admin pueden actualizar
        if (!['admin', 'administrador'].includes(userRole)) {
            // Verificar que el usuario sea dueño de la tienda
            const storeOwner = await client.query(
                'SELECT user_id FROM stores WHERE id = $1',
                [order.store_id]
            );
            
            if (storeOwner.rows.length === 0 || String(storeOwner.rows[0].user_id) !== String(userId)) {
                await client.query('ROLLBACK');
                return res.status(403).json({ msg: 'No tienes permisos para actualizar este pedido.' });
            }
        }

        if (order.metodo_pago === 'stripe' && (await client.query('SELECT 1 FROM stripe_dispute_guard WHERE order_id=$1',[id])).rows.length) {
            await client.query('ROLLBACK');
            return res.status(409).json({ msg: 'Este pago está en disputa. Administración debe revisarlo antes de continuar.' });
        }
        if (order.metodo_pago !== 'efectivo' && order.dc_payment_state !== 'paid') {
            await client.query('ROLLBACK');
            return res.status(409).json({ msg: 'Los pedidos de pago anteriores son de solo lectura.' });
        }
        if(order.dc_payment_state==='paid'&&estado==='cancelado'){
            await client.query('ROLLBACK');return res.status(409).json({msg:'El pedido pagado requiere un reembolso antes de cancelar. Contacta a soporte.'});
        }
        const transitions = {
            confirmado: ['en_preparacion', 'listo', 'recogido', 'cancelado'],
            en_preparacion: ['listo', 'recogido', 'cancelado'],
            listo: ['recogido', 'cancelado'],
        };
        if (!transitions[order.estado]?.includes(estado)) {
            await client.query('ROLLBACK');
            return res.status(409).json({ msg: 'Este cambio de estado no está permitido para el ticket.' });
        }
        if (estado === 'recogido' && order.metodo_pago==='efectivo' && req.body.pago_recibido !== true) {
            await client.query('ROLLBACK');
            return res.status(400).json({ msg: 'Confirma el cobro en efectivo antes de entregar.' });
        }
        if (estado === 'recogido' &&
            String(codigo_recogida || '').trim().toUpperCase() !== order.codigo_recogida) {
            await client.query('ROLLBACK');
            return res.status(400).json({ msg: 'El código de recogida no coincide.' });
        }

        if (estado === 'cancelado' && order.estado !== 'cancelado') {
            if (order.coupon_id) {
                await client.query(
                    `UPDATE user_coupons SET status = CASE WHEN expires_at > NOW() THEN 'active' ELSE 'expired' END,
                         used_at = NULL, used_in_order_id = NULL
                     WHERE id = $1 AND used_in_order_id = $2`,
                    [order.coupon_id, id]
                );
            }
            await client.query(
                `UPDATE products p SET cantidad_disponible = p.cantidad_disponible + oi.cantidad
                 FROM order_items oi WHERE oi.order_id = $1 AND oi.product_id = p.id`,
                [id]
            );
        }

        // Actualizar fecha de recogida real si el estado es 'recogido'
        const fechaRecogidaReal = estado === 'recogido' ? new Date() : null;

        // Actualizar el estado
        const updateResult = await client.query(
            `UPDATE orders 
             SET estado = $1, 
                 fecha_recogida_real = COALESCE($2, fecha_recogida_real),
                 updated_at = NOW()
             WHERE id = $3
             RETURNING *`,
            [estado, fechaRecogidaReal, id]
        );

        // Si la orden se completa (recogido), actualizar métricas si existen funciones
        if (estado === 'recogido' && order.estado !== 'recogido') {
            const delivered = await client.query(
                `SELECT oi.cantidad, oi.impact_snapshot, COALESCE(oi.categoria_snapshot,p.categoria) AS categoria, COALESCE(oi.precio_original,p.precio_original) AS precio_original, oi.precio_unitario
                 FROM order_items oi JOIN products p ON p.id = oi.product_id
                 WHERE oi.order_id = $1`, [id]
            );
            const ahorro = delivered.rows.reduce((sum, item) =>
                sum + Math.max(0, (Number(item.precio_original || item.precio_unitario) - Number(item.precio_unitario)) * item.cantidad), Number(order.coupon_discount||0));
            const co2Ahorrado = delivered.rows.reduce((sum, item) =>
                sum + (item.impact_snapshot?Number(item.impact_snapshot.kgCO2e):calculateCO2Saved(item.categoria || 'otros', item.cantidad)), 0);
            const packsSaved = delivered.rows.reduce((sum, item) => sum + Number(item.cantidad), 0);
            const rewards=rewardPreview(packsSaved,ahorro,Number(co2Ahorrado.toFixed(2)),order.flash_deal===true);
            const xp=rewards.totalXP,multiplier=rewards.comboMultiplier*(order.flash_deal?1.75:1);
            await client.query('INSERT INTO profiles (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [order.user_id]);
            const profileResult = await client.query(
                `UPDATE profiles SET total_pedidos = COALESCE(total_pedidos, 0) + 1,
                    total_packs_saved = COALESCE(total_packs_saved, 0) + $1,
                    total_ahorrado = COALESCE(total_ahorrado, 0) + $2,
                    co2_ahorrado = COALESCE(co2_ahorrado, 0) + $3,
                    total_xp = COALESCE(total_xp, 0) + $4,
                    current_streak = CASE
                        WHEN last_purchase_date = CURRENT_DATE THEN COALESCE(current_streak, 0)
                        WHEN last_purchase_date = CURRENT_DATE - 1 THEN COALESCE(current_streak, 0) + 1
                        ELSE 1 END,
                    last_purchase_date = CURRENT_DATE
                 WHERE user_id = $5 RETURNING total_xp, current_streak, best_streak`,
                [packsSaved, ahorro, co2Ahorrado, xp, order.user_id]
            );
            const profile = profileResult.rows[0];
            const newLevel = LEVEL_XP.reduce((level, required, index) => Number(profile.total_xp) >= required ? index + 1 : level, 1);
            await client.query(
                'UPDATE profiles SET current_level = $1, best_streak = GREATEST(COALESCE(best_streak, 0), $2) WHERE user_id = $3',
                [newLevel, profile.current_streak, order.user_id]
            );
            await client.query(
                `INSERT INTO xp_transactions (user_id, amount, type, description, order_id, multiplier)
                 VALUES ($1, $2, 'pickup', 'Rescate verificado al recoger · incluye bono Flash Deal si aplica', $3, $4)`,
                [order.user_id, xp, order.id, multiplier]
            );
        }

        await client.query('COMMIT');

        res.json({
            msg: 'Estado actualizado exitosamente',
            order: { id: updateResult.rows[0].id, estado: updateResult.rows[0].estado, fecha_recogida_real: updateResult.rows[0].fecha_recogida_real }
        });

    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Error actualizando estado de orden:', error.message);
        
        if (error.message.includes('no encontrado') || error.message.includes('permisos')) {
            return res.status(error.message.includes('permisos') ? 403 : 404).json({ msg: error.message });
        }
        next(error);
    } finally {
        client.release();
    }
});

// @desc    Obtener métricas financieras del comercio
// @route   GET /api/orders/store-metrics
// @access  Privado (Comercio)
exports.getStoreMetrics = asyncHandler(async (req, res, next) => {
    // El middleware getStoreId asigna storeId
    const storeId = req.storeId;
    const { days = 30 } = req.query;
    const daysCount = Number(days);
    if (!Number.isInteger(daysCount) || daysCount < 1 || daysCount > 365) {
        return res.status(400).json({ msg: 'Periodo inválido.' });
    }

    if (!storeId) {
        return res.status(400).json({ msg: 'Store ID no disponible' });
    }

    // Métricas generales - usando campos correctos del schema
    const generalMetrics = await pool.query(
        `SELECT 
            COUNT(*) as total_ordenes,
            COUNT(CASE WHEN estado = 'recogido' THEN 1 END) as ordenes_completadas,
            COUNT(CASE WHEN estado = 'cancelado' THEN 1 END) as ordenes_canceladas,
            COUNT(CASE WHEN estado IN ('confirmado', 'en_preparacion', 'listo') THEN 1 END) as ordenes_pendientes,
            COALESCE(SUM(CASE WHEN estado = 'recogido' THEN total ELSE 0 END), 0) as ventas_totales,
            COALESCE(SUM(CASE WHEN estado = 'recogido' THEN comision_plataforma ELSE 0 END), 0) as comisiones_totales,
            COALESCE(SUM(CASE WHEN estado = 'recogido' THEN (total - comision_plataforma + COALESCE((SELECT (x.pricing_snapshot->>'netRecovery')::numeric FROM coupon_subsidies x WHERE x.order_id=orders.id),admin_coupon_funding,0)) ELSE 0 END), 0) as ingresos_netos
         FROM orders 
         WHERE store_id = $1 AND COALESCE(fecha_recogida_real, created_at) >= NOW() - ($2::int * INTERVAL '1 day')`,
        [storeId, daysCount]
    );

    // Métricas por día (últimos 30 días)
    const dailyMetrics = await pool.query(
        `SELECT 
            DATE(COALESCE(fecha_recogida_real, created_at)) as fecha,
            COUNT(*) as ordenes,
            COALESCE(SUM(CASE WHEN estado = 'recogido' THEN total ELSE 0 END), 0) as ventas,
            COALESCE(SUM(CASE WHEN estado = 'recogido' THEN (total - comision_plataforma + COALESCE((SELECT (x.pricing_snapshot->>'netRecovery')::numeric FROM coupon_subsidies x WHERE x.order_id=orders.id),admin_coupon_funding,0)) ELSE 0 END), 0) as ingresos
         FROM orders 
         WHERE store_id = $1 AND COALESCE(fecha_recogida_real, created_at) >= NOW() - ($2::int * INTERVAL '1 day')
         GROUP BY DATE(COALESCE(fecha_recogida_real, created_at))
         ORDER BY fecha DESC`,
        [storeId, daysCount]
    );

    // Productos más vendidos
    const topProducts = await pool.query(
        `SELECT 
            p.id, p.nombre AS nombre, 
            COUNT(oi.id) as veces_vendido,
            SUM(oi.cantidad) as unidades_vendidas,
            COALESCE(SUM(oi.subtotal * o.total / NULLIF(o.subtotal, 0)), 0) as ingresos_totales
         FROM order_items oi
         JOIN orders o ON oi.order_id = o.id
         JOIN products p ON oi.product_id = p.id
         WHERE o.store_id = $1 AND o.estado = 'recogido' AND COALESCE(o.fecha_recogida_real, o.created_at) >= NOW() - ($2::int * INTERVAL '1 day')
         GROUP BY p.id, p.nombre
         ORDER BY veces_vendido DESC
         LIMIT 5`,
        [storeId, daysCount]
    );

    res.json({
        general: generalMetrics.rows[0],
        daily: dailyMetrics.rows,
        topProducts: topProducts.rows
    });
});

// @desc    Obtener estadísticas detalladas del comercio
// @route   GET /api/orders/store-analytics
// @access  Privado (Comercio)
exports.getStoreAnalytics = asyncHandler(async (req, res, next) => {
    // Usar store_id en lugar de seller_id
    const storeId = req.storeId; // Proporcionado por el middleware getStoreId
    const { period = '30' } = req.query; // días
    const periodDays = Number(period);
    if (!Number.isInteger(periodDays) || periodDays < 1 || periodDays > 365) {
        return res.status(400).json({ msg: 'Periodo inválido.' });
    }

    if (!storeId) {
        return res.status(400).json({ msg: 'Store ID no disponible' });
    }

    // 1. Resumen general - usando campos correctos del schema
    const summary = await pool.query(
        `SELECT 
            COUNT(DISTINCT o.id) as total_pedidos,
            COUNT(DISTINCT CASE WHEN o.estado = 'recogido' THEN o.id END) as pedidos_completados,
            COUNT(DISTINCT CASE WHEN o.estado = 'cancelado' THEN o.id END) as pedidos_cancelados,
            COUNT(DISTINCT CASE WHEN o.estado IN ('pendiente', 'confirmado', 'en_preparacion', 'listo') THEN o.id END) as pedidos_activos,
            COALESCE(SUM(CASE WHEN o.estado = 'recogido' THEN o.total ELSE 0 END), 0) as ventas_totales,
            COALESCE(SUM(CASE WHEN o.estado = 'recogido' THEN o.comision_plataforma ELSE 0 END), 0) as comisiones_totales,
            COALESCE(SUM(CASE WHEN o.estado = 'recogido' THEN (o.total - o.comision_plataforma) ELSE 0 END), 0) as ingresos_netos,
            COALESCE(AVG(CASE WHEN o.estado = 'recogido' THEN o.total END), 0) as ticket_promedio,
            COUNT(DISTINCT o.user_id) as clientes_unicos
         FROM orders o
         WHERE o.store_id = $1 AND o.created_at >= NOW() - ($2::int * INTERVAL '1 day')`,
        [storeId, periodDays]
    );

    // 2. Tendencia diaria (últimos 30 días)
    const dailyTrend = await pool.query(
        `SELECT 
            DATE(o.created_at) as fecha,
            COUNT(*) as pedidos,
            COUNT(CASE WHEN o.estado = 'recogido' THEN 1 END) as completados,
            COALESCE(SUM(CASE WHEN estado = 'recogido' THEN comision_plataforma ELSE 0 END), 0) as comision,
            COALESCE(SUM(CASE WHEN estado = 'recogido' THEN (total - comision_plataforma + COALESCE((SELECT (x.pricing_snapshot->>'netRecovery')::numeric FROM coupon_subsidies x WHERE x.order_id=orders.id),admin_coupon_funding,0)) ELSE 0 END), 0) as ingreso
         FROM orders o
         WHERE o.store_id = $1 AND o.created_at >= NOW() - ($2::int * INTERVAL '1 day')
         GROUP BY DATE(o.created_at)
         ORDER BY fecha ASC`,
        [storeId, periodDays]
    );

    // 3. Top productos - usando campos correctos del schema
    const topProducts = await pool.query(
        `SELECT 
            p.id, 
            p.nombre AS nombre,
            p.imagen_url AS imagen_url,
            COUNT(DISTINCT o.id) as pedidos,
            SUM(oi.cantidad) as unidades,
            COALESCE(SUM(CASE WHEN o.estado = 'recogido' THEN oi.precio_unitario * oi.cantidad ELSE 0 END), 0) as ingresos
         FROM products p
         LEFT JOIN order_items oi ON oi.product_id = p.id
         LEFT JOIN orders o ON oi.order_id = o.id AND o.created_at >= NOW() - ($2::int * INTERVAL '1 day')
         WHERE p.store_id = $1
         GROUP BY p.id, p.nombre, p.imagen_url
         ORDER BY pedidos DESC NULLS LAST, ingresos DESC
         LIMIT 10`,
        [storeId, periodDays]
    );

    // 4. Distribución por estado
    const statusDistribution = await pool.query(
        `SELECT 
            o.estado AS estado,
            COUNT(*) as cantidad,
            ROUND(COUNT(*) * 100.0 / NULLIF(SUM(COUNT(*)) OVER(), 0), 1) as porcentaje
         FROM orders o
         WHERE o.store_id = $1 AND o.created_at >= NOW() - ($2::int * INTERVAL '1 day')
         GROUP BY o.estado
         ORDER BY cantidad DESC`,
        [storeId, periodDays]
    );

    // 5. Horarios de mayor demanda
    const peakHours = await pool.query(
        `SELECT 
            EXTRACT(HOUR FROM o.created_at) as hora,
            COUNT(*) as pedidos,
            COALESCE(SUM(CASE WHEN o.estado = 'recogido' THEN o.total ELSE 0 END), 0) as ventas
         FROM orders o
         WHERE o.store_id = $1 AND o.created_at >= NOW() - ($2::int * INTERVAL '1 day')
         GROUP BY hora
         ORDER BY pedidos DESC`,
        [storeId, periodDays]
    );

    // 6. Tasa de conversión (pedidos completados vs totales)
    const conversionRate = summary.rows[0].total_pedidos > 0
        ? ((summary.rows[0].pedidos_completados / summary.rows[0].total_pedidos) * 100).toFixed(1)
        : 0;

    // 7. Comparación con período anterior
    const previousPeriod = await pool.query(
        `SELECT 
            COUNT(*) as pedidos_anteriores,
            COALESCE(SUM(CASE WHEN estado = 'recogido' THEN total ELSE 0 END), 0) as ventas_anteriores
         FROM orders
         WHERE store_id = $1 
           AND created_at >= NOW() - ($2::int * INTERVAL '2 days')
           AND created_at < NOW() - ($2::int * INTERVAL '1 day')`,
        [storeId, periodDays]
    );

    const prevData = previousPeriod.rows[0];
    const currentData = summary.rows[0];
    
    const pedidosGrowth = prevData.pedidos_anteriores > 0
        ? (((currentData.total_pedidos - prevData.pedidos_anteriores) / prevData.pedidos_anteriores) * 100).toFixed(1)
        : 0;
    
    const ventasGrowth = parseFloat(prevData.ventas_anteriores) > 0
        ? (((parseFloat(currentData.ventas_totales) - parseFloat(prevData.ventas_anteriores)) / parseFloat(prevData.ventas_anteriores)) * 100).toFixed(1)
        : 0;

    res.json({
        summary: {
            ...summary.rows[0],
            conversion_rate: conversionRate,
            pedidos_growth: pedidosGrowth,
            ventas_growth: ventasGrowth
        },
        dailyTrend: dailyTrend.rows,
        topProducts: topProducts.rows,
        statusDistribution: statusDistribution.rows,
        peakHours: peakHours.rows
    });
});

/**
 * Función auxiliar para actualizar métricas financieras del comercio
 */
async function updateFinancialMetrics(client, storeId, total, comision) {
    const fecha = new Date().toISOString().split('T')[0]; // Formato YYYY-MM-DD
    const ingresoComercio = total - comision;

    await client.query(
        `INSERT INTO financial_metrics (store_id, fecha, total_ventas, comision_plataforma, ingreso_comercio, numero_ordenes, ordenes_completadas)
         VALUES ($1, $2, $3, $4, $5, 1, 1)
         ON CONFLICT (store_id, fecha) 
         DO UPDATE SET 
            total_ventas = financial_metrics.total_ventas + $3,
            comision_plataforma = financial_metrics.comision_plataforma + $4,
            ingreso_comercio = financial_metrics.ingreso_comercio + $5,
            numero_ordenes = financial_metrics.numero_ordenes + 1,
            ordenes_completadas = financial_metrics.ordenes_completadas + 1,
            updated_at = NOW()`,
        [storeId, fecha, total, comision, ingresoComercio]
    );
}

/**
 * Función auxiliar para actualizar métricas globales del admin
 */
async function updateAdminMetrics(client, total, comision) {
    const fecha = new Date().toISOString().split('T')[0];

    await client.query(
        `INSERT INTO admin_metrics (fecha, total_ventas, total_comisiones, total_ordenes, ordenes_completadas)
         VALUES ($1, $2, $3, 1, 1)
         ON CONFLICT (fecha)
         DO UPDATE SET
            total_ventas = admin_metrics.total_ventas + $2,
            total_comisiones = admin_metrics.total_comisiones + $3,
            total_ordenes = admin_metrics.total_ordenes + 1,
            ordenes_completadas = admin_metrics.ordenes_completadas + 1,
            updated_at = NOW()`,
        [fecha, total, comision]
    );
}

exports.previewOrder=asyncHandler(async(req,res)=>{
 if(req.user.rol!=='comprador')return res.sendStatus(403);
 const b=req.body,q=Number(b.cantidad??1);if(!Number.isSafeInteger(q)||q<1||q>100||!Number.isSafeInteger(Number(b.productId))||Number(b.productId)<=0||(b.couponId!=null&&(!Number.isSafeInteger(Number(b.couponId))||Number(b.couponId)<=0)))return res.sendStatus(400);
 const r=await pool.query('SELECT p.* FROM products p JOIN stores s ON s.id=p.store_id WHERE p.id=$1 AND p.activo AND s.activo',[b.productId]);const p=r.rows[0];if(!p||Number(p.cantidad_disponible)<q)return res.status(409).json({msg:'Pack no disponible.'});
 const subtotal=Math.round(Number(p.precio_descuento)*q*100)/100;let discount=0,funding=0;
 if(b.couponId!=null){const c=await pool.query('SELECT * FROM user_coupons WHERE id=$1 AND user_id=$2',[b.couponId,req.user.id]);try{discount=couponDiscount(c.rows[0],p,q,subtotal);funding=c.rows[0].funded_by==='merchant'?0:discount;}catch(e){return res.status(422).json({msg:e.message});}}
 const total=Math.round((subtotal-discount)*100)/100,savings=Math.max(0,Math.round((Number(p.precio_original)*q-total)*100)/100);
 const impact=estimateImpact(p,q),campaignId=await flashEligibility(pool,req.user.id,p,b.campaignId??null);res.json({subtotal,couponDiscount:discount,adminCouponFunding:funding,total,savings,impact,rewards:rewardPreview(q,savings,impact.kgCO2e,!!campaignId),campaignId});
});
exports.getFlashOffers=asyncHandler(async(req,res)=>{if(req.user.rol!=='comprador')return res.sendStatus(403);const r=await pool.query(`SELECT DISTINCT ON(p.id) p.id,p.nombre,p.descripcion,p.imagen_url,p.precio_original,p.precio_descuento,p.cantidad_disponible,p.store_id,p.categoria,s.nombre_comercio,g.id AS campaign_id,n.data->>'offerExpiresAt' AS offer_expires_at FROM notifications n JOIN pack_geo_campaigns g ON n.data->>'campaignId'=g.id::text JOIN products p ON p.id=g.product_id JOIN stores s ON s.id=p.store_id WHERE n.user_id=$1 AND n.data->>'automation'='nearby_pack' AND n.data->>'deliveryOwner'='marketing_v2' AND (n.data->>'offerExpiresAt')::timestamptz>now() AND g.state='active' AND g.expires_at>now() AND p.published_at=g.published_at AND p.activo AND s.activo AND p.cantidad_disponible>0 AND NOT EXISTS(SELECT 1 FROM order_items oi JOIN orders o ON o.id=oi.order_id WHERE oi.product_id=p.id AND o.created_at>=g.published_at AND o.estado<>'cancelado') ORDER BY p.id,n.created_at DESC LIMIT 30`,[req.user.id]);res.json(r.rows);});
