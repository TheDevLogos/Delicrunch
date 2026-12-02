# Perfiles, bandeja y pagos — DeliCrunch 1.2.0

Base: commit 491d2b255583baeaad583dfa4572d2561cbb4d56, versión 1.1.5/código 12.
Nueva versión preparada: 1.2.0/código 13. No publicada ni activada en producción.

## Comportamiento implementado

- Asistente por cuenta y tipo de perfil. Introducción automática de 4 segundos; formularios con avance manual para no perder datos. Guarda parciales en el servidor. Foto personal para comprador y comercio, logotipo para comercio, contacto y dirección, ubicación y horario del comercio. Respeta reducción de movimiento. Al omitir, queda un aviso persistente en la bandeja. Completar resuelve el pendiente. Crear un comercio no lo aprueba automáticamente.
- Bandeja existente reutilizada para pedidos, pagos, promociones y perfil pendiente. Preferencias por usuario para novedades internas, promociones y push. Los avisos operativos siguen disponibles en bandeja. Promociones requieren autorización explícita. Android usa token FCM nativo; iOS conserva Expo. Desregistro al salir y al desactivar, renovación del token y reintentos de entrega.
- Formulario propio de tarjetas mediante MercadoPago.js (campos sensibles en iframe), dentro de WebView en Android/iOS. En web abre formulario separado. Sesión de formulario aleatoria, en fragmento URL, hash en base de datos, vigencia 10 minutos, invalidación tras operación. Solo se devuelven tarjetas enmascaradas del customer del usuario autenticado. CVV siempre se vuelve a capturar. El access token nunca llega al cliente.
- Efectivo al recoger; Checkout Pro con redirección externa; o Checkout API Payments con tarjeta guardada y 3DS opcional. Los medios de pago online se habilitan únicamente al configurar el servidor. El precio final y cupón salen del servidor, no de un total enviado por el cliente.
- Pedido online en `pendiente`, stock apartado hasta 15 minutos (o la recogida si llega antes), confirmación solo al validar el pago. El regreso del navegador nunca confirma pagos. Firma de webhook, consulta del pago al proveedor, validación de referencia/moneda/importe/collector, bloqueo por pedido, idempotencia y canal exclusivo de pago. Expiración devuelve stock y cupón una sola vez. Pago tardío o duplicado genera aviso para revisión/reembolso; no se recrea una reserva vencida.
- Código de recogida oculto en vistas de reserva pendiente/cancelada. Entrega de un pedido online solo si está verificado como pagado; no solicita cobrar efectivo otra vez. Cancelación de pedido pagado exige revisión de reembolso.

## Configuración pendiente de verificar en proveedor

Backend confirmado: Render, workspace TheLogosDev, servicio `delicrunch-backend`, `srv-d61rs5lactks73cv3c70`, URL `https://delicrunch.onrender.com`. Despliegue automático desactivado. Último backend vivo observado: `f34014496c6660f0d709d9cfa98c977084de0956`.
Supabase: proyecto Delicrunch `pruesizqytpscldieivb`; se inspeccionó esquema, migración aditiva `profile_setup_notifications_checkout` aplicada y verificada el 2 de diciembre de 2026. Sesiones y registro de pagos con RLS y sin lectura de anon/authenticated. Backend/aplicación aún no desplegados.
Firebase Android del repositorio: `delicrunch-95227`.

Las herramientas disponibles permiten identificar el servicio Render pero no leer sus variables. No se ha comprobado si ya existen credenciales equivalentes. No se pudo acceder a la sesión Chrome solicitada para Mercado Pago. No se realizaron cobros reales ni se almacenaron tarjetas reales en las pruebas.

Variables del backend (establecer mediante el administrador de secretos, nunca en Git):

| Variable | Uso |
| --- | --- |
| `MP_ENABLED` | `false` hasta completar pruebas; `true` habilita pagos configurados |
| `MP_SANDBOX` | `true` para Checkout Pro de prueba; usar credenciales de prueba también para Checkout API |
| `MP_ACCESS_TOKEN` | Access token privado de la aplicación de Mercado Pago |
| `MP_PUBLIC_KEY` | Public key del mismo ambiente, para los campos seguros |
| `MP_COLLECTOR_ID` | ID del vendedor receptor esperado |
| `MP_WEBHOOK_SECRET` | Secreto de validación de Webhooks de la aplicación |
| `PUBLIC_API_ORIGIN` | `https://delicrunch.onrender.com` o el dominio HTTPS de pruebas |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Cuenta de servicio del proyecto `delicrunch-95227`, autorización de envío FCM v1 |

Registrar en Mercado Pago el webhook HTTPS `/api/checkout/webhook` para eventos `payment`. Retorno web: `/api/checkout/return`. Los formularios propios se sirven desde `/api/checkout/card-form`. La cuenta vendedora de prueba y las tarjetas de prueba deben corresponder a México. Ningún valor de credencial forma parte de este documento.

## Validación y activación

Pruebas automatizadas: `cd Backend && npm ci && cd ../Frontend && npm ci && cd .. && node --test Backend/tests/*.test.js`.
La suite incluye PostgreSQL aislado con PGlite para ejecutar dos veces la migración, los endpoints reales de onboarding, persistencia de omisión/completado, creación de comercio sin aprobación y permisos privados de sesiones. Incluye HTTP con proveedor simulado para autenticación, titularidad, preferencia reutilizada, canal exclusivo, token expirado y webhook sin firma; comprobaciones de importe/collector/firma, expiración transaccional y entrega.
Exportación verificada con `cd Frontend && npx expo export --platform android --platform web --output-dir /tmp/delicrunch-export`.

Antes de publicar:
1. Configurar ambiente de pruebas de Mercado Pago y Firebase. Revisar el formulario real en dispositivo y navegador: guardar/eliminar tarjeta, CVV, emisor y desafío 3DS aprobado/rechazado.
2. Confirmar aprobación y rechazo online, cierre de checkout, reingreso a la app, callback repetido, dos toques, expiración y pago tardío. Verificar evento auténtico de webhook y la entrega FCM con la app en primer plano, segundo plano y cerrada.
3. La migración `Backend/db/migrations/20261202_profiles_checkout.sql` ya se aplicó al proyecto Supabase Delicrunch y se verificaron tablas/RLS. Para otro entorno, aplicarla y verificar allí. Este archivo es para el migrador propio del repositorio. No modifica campos ni tablas existentes de Stripe.
4. Coordinar despliegue de backend y versión Android nueva. Este backend exige onboarding completado para nuevas reservas y publicación de packs: los clientes anteriores no incluyen el asistente. No desplegar ese requisito sin un plan de actualización de clientes.
5. Completar prueba de reservas en efectivo y de entrega sin doble cobro, habilitar producción solo después de los resultados anteriores, compilar AAB firmado y subirlo a prueba cerrada.

## Límites explícitos

No está implementado el reembolso automático ni el reparto/split de fondos a cuentas de cada comercio. Los pagos se reciben en el collector configurado; la conciliación y el pago al comercio necesitan definirse antes de activar cobros reales. No se afirma cumplimiento PCI ni aprobación de la integración por Mercado Pago por haber usado campos tokenizados. Las pruebas automatizadas no sustituyen pruebas del SDK, 3DS, credenciales ni entrega push reales. No hay integración push web en esta iteración.
