const errorHandler = (err, req, res, next) => {
    // Copia el objeto de error para poder modificarlo
    let error = { ...err };

    error.message = err.message;

    // Log en la consola para el desarrollador
    console.error('❌ Error:', err.stack);

    // Puedes añadir manejos de errores específicos de la base de datos (como códigos de error de PostgreSQL)
    // o de validación si lo necesitas en el futuro.

    if(err.code==='23514'&&/^(Comercio fuera de cobertura|El comercio no tiene una ubicación regional válida)/.test(err.message)){error.statusCode=403;err.publicMessage=err.message;}
    if(err.name==='MulterError'){
        err.statusCode=err.code==='LIMIT_FILE_SIZE'?413:400;
        err.publicMessage=err.code==='LIMIT_FILE_SIZE'?'La imagen supera el límite de 5 MB.':'No se pudo recibir la imagen. Selecciona otra e intenta de nuevo.';
    }
    // Asegurar que siempre respondemos con JSON válido
    const statusCode = err.statusCode || error.statusCode || 500;
    const errorMessage = err.publicMessage || (process.env.NODE_ENV === 'production'
        ? 'Error en el servidor'
        : error.message || 'Error en el servidor');

    // Prevenir headers ya enviados
    if (res.headersSent) {
        console.error('Headers ya enviados, no se puede responder');
        return next(err);
    }

    res.status(statusCode).json({
        success: false,
        ...(/^[a-zA-Z0-9_:-]{1,100}$/.test(String(err.providerCode||''))?{providerCode:String(err.providerCode),providerStatus:err.providerStatus}:{}),
        msg: errorMessage,
        ...(err.publicCode ? { code: err.publicCode } : {}),
        error: errorMessage,
        message: errorMessage,
        ...(process.env.NODE_ENV !== 'production' && { stack: err.stack })
    });
};

module.exports = errorHandler;
