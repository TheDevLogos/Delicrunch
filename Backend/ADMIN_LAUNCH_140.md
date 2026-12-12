# Estado de cobros DeliCrunch · 9 de diciembre de 2026

- Base funcional: DeliCrunch 1.9.0, versionCode 31.
- Modelo en preparación: Stripe Connect Direct, con 20% de comisión de plataforma y 80% para el comercio. La tarifa de procesamiento y los saldos negativos de cuentas Express se cargan a la plataforma.
- Los pagos permanecen desactivados hasta configurar claves del mismo ambiente, aplicar la migración aditiva, completar el acuerdo de Connect, registrar y verificar el webhook, y ejecutar compras y devoluciones de prueba.
- No se migran tarjetas almacenadas en otro proveedor. Cada cliente debe guardar nuevamente su tarjeta con consentimiento explícito.
- Las filas históricas y referencias antiguas se conservan para conciliación; no se admiten como método de cobro en nuevas reservas.
- Guía operativa: [STRIPE_CONNECT_DIRECT.md](STRIPE_CONNECT_DIRECT.md).
