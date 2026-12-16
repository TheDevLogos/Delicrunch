# Validación de cobros de comercio · revisión Stripe

La versión anterior describía un flujo de vinculación que ya no forma parte del checkout activo. La integración actual prepara Stripe Connect Direct para DeliCrunch 1.9.0 (versionCode 31): 20% de comisión de plataforma y 80% para el comercio; tarifas de procesamiento asumidas por la plataforma.

La incorporación de comercios se realiza con componentes integrados Connect dentro de la app móvil. El checkout nativo usa PaymentSheet y el sitio usa Payment Element. Las tarjetas quedan asociadas a cada comercio de forma separada y solo se guardan con consentimiento.

El estado actual, variables de entorno, webhook, migración y puertas de activación se detallan en [STRIPE_CONNECT_DIRECT.md](STRIPE_CONNECT_DIRECT.md). Los datos de pagos históricos se conservan para conciliación.
