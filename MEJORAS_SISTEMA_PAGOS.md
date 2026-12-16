# Sistema de pagos de DeliCrunch

La configuración operativa anterior de pagos ha sido retirada de este documento para evitar reutilizar instrucciones y credenciales obsoletas.

La implementación vigente se desarrolla en Stripe Connect Direct:

- Modelo: cargo directo en la cuenta conectada del comercio y comisión de aplicación del 20%.
- Guía técnica: [Backend/STRIPE_CONNECT_DIRECT.md](Backend/STRIPE_CONNECT_DIRECT.md).
- Etapas y validación pendientes: [Backend/PLAN_CIERRE_STRIPE_CONNECT.md](Backend/PLAN_CIERRE_STRIPE_CONNECT.md).
- Revisión de publicación: [Backend/AUDITORIA_PUBLICACION_STRIPE.md](Backend/AUDITORIA_PUBLICACION_STRIPE.md).

Mantener los cobros desactivados hasta validar el despliegue, las firmas de webhook, el comercio conectado, las tarjetas y la conciliación. Las claves se configuran en el gestor de secretos del entorno correspondiente.
