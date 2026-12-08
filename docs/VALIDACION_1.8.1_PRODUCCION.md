# DeliCrunch 1.8.1 · validación del 8 de diciembre de 2026

## Cambios
- Ranking: nueva temporada desde el despliegue de la migración, sin eliminar XP histórico, niveles ni recompensas.
- Cobertura: Delicias, Meoqui, Rosales, Saucillo y Julimes. Polígonos municipales de INEGI; GPS reciente (máximo 2 minutos, precisión hasta 200 m) y punto del negocio dentro de cobertura. El GPS no sustituye una revisión antifraude de ubicación.
- Comercios fuera de cobertura: retirados del catálogo, con respaldo de auditoría e historial de pedidos intacto.
- Mascota: icono Android blanco con transparencia y mascota a color en imagen de campaña. Requiere instalar este AAB para actualizar el icono pequeño. Recepción física pendiente de verificar en dispositivo.
- Pre-reservación: eliminada la explicación extensa del modelo de categoría; permanecen ahorro e impacto estimado.

## Evidencia de pago y límites
El backend consultado seguía con sandbox=true, split=false, sin cuentas de comercio vinculadas y sin guardado de tarjetas habilitado. La API de Mercado Pago creó el token de tarjeta de prueba (HTTP 201), pero el intento de cobro de $50 respondió con rechazo de credencial del servidor (HTTP 401, código 7, confirmado en los registros del servidor). Pedido técnico 20 cancelado y stock restaurado, sin pago aprobado. Catálogo QA desactivado al terminar.

Esta versión no queda certificada para pagos productivos. No se hizo cargo real ni se validó una liquidación Split.

## Configuración final, en orden
1. En Developers > DeliCrunch, verificar que la integración elegida sea Checkout API y que Mercado Pago habilite pagos y Split 1:1 para la aplicación y sus cuentas. Completar la verificación de identidad requerida del vendedor.
2. Resolver primero el rechazo 401/403: comprobar que Access Token y Public Key sean una pareja del mismo ambiente y de esta aplicación, con permisos vigentes, incluido el alcance payment para /v1/payments. La documentación oficial asocia el rechazo 401 de credenciales productivas con la falta de este alcance; debe comprobarse en la aplicación y no presumirse resuelto al renovar un token. Guardarlos únicamente en las variables privadas del backend. No basta con que /users/me funcione: el cobro debe estar autorizado.
3. Para pruebas usar el ambiente y los usuarios indicados por la documentación del Checkout elegido. Nunca usar una tarjeta de prueba dentro de una sesión personal real de Mercado Pago. El código 145 corresponde a mezclar usuarios reales y de prueba. No solucionar esto poniendo credenciales productivas mientras se mantiene una tarjeta de prueba.
4. Para pasar a producción configurar MP_ACCESS_TOKEN, MP_PUBLIC_KEY y MP_COLLECTOR_ID de producción; MP_ENABLED=true y MP_SANDBOX=false. Verificar los nombres de variables contra la configuración del backend. Mantener los secretos fuera de GitHub y del cliente móvil.
5. Verificar Client ID/Secret OAuth de DeliCrunch, identificador del marketplace y URI de retorno configurada en el backend. Cada comercio debe vincular desde su perfil una cuenta real de vendedor distinta de la cuenta de la plataforma. No reutilizar enlaces OAuth del ambiente de prueba.
6. Configurar Webhooks productivos de pagos a https://delicrunch.onrender.com/api/checkout/webhook y guardar su clave de firma en MP_WEBHOOK_SECRET. Confirmar la firma y consultar el pago a la API antes de aprobar un pedido.
7. Habilitar MP_SPLIT_ENABLED únicamente cuando exista una conexión de vendedor real válida y la regla de tarifa de procesamiento haya sido contrastada con Mercado Pago. Comisión de administración: 18% del precio anterior al cupón; administración absorbe la tarifa de MP y su IVA según la configuración vigente. No inventar una tarifa estándar.
8. Guardado de tarjetas: mantener deshabilitado hasta validar permisos de Customers/Cards y el ciclo guardar/listar/eliminar con el vendedor correspondiente. Luego habilitar MP_CARD_VAULT_ENABLED. Nunca almacenar CVV ni PAN en DeliCrunch.
9. Hacer una compra real de importe bajo con comprador y tarjeta reales, distintos del vendedor. Revisar aprobación, live_mode=true, importe, moneda, collector, application_fee, webhook firmado y un solo pedido confirmado aun con notificaciones repetidas. Revisar los importes efectivos en las cuentas de plataforma y comercio. Después probar recogida, reseña y reembolso cuando corresponda.
10. Si hay cupón, cotejar el gestor de reintegros: ejemplo autorizado $100 menos $20 = cliente paga $80; comisión $18 y reintegro administrativo $16.40. No efectuar transferencias automáticas.

Render continúa en plan gratuito; los trabajos programados pueden retrasarse cuando el servicio se suspende.

## Fuentes oficiales
- https://www.mercadopago.com.mx/developers/es/docs/checkout-api-payments/error-messages/card-token-creation-errors
- https://www.mercadopago.com.mx/developers/es/docs/checkout-api-payments/integration-test/make-test-purchase
- https://www.mercadopago.com.mx/developers/es/docs/split-payments/split-1-1/prerequisites
- https://www.mercadopago.com.mx/developers/es/reference/online-payments/checkout-api-payments/create-payment/post
- https://www.inegi.org.mx/servicios/catalogounico/

## Verificación técnica
145 pruebas automatizadas aprobadas. Exportación Expo Android/iOS/web completada. La comprobación en un dispositivo con la nueva versión y un pago productivo siguen pendientes.
