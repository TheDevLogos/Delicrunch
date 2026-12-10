# Plan de cierre: migración DeliCrunch a Stripe Connect Direct

Base: DeliCrunch 1.9.0 / Android 31. Fecha: 9 de diciembre de 2026.
Objetivo: cargo directo al comercio, comisión de aplicación del 20%, saldo del comercio del 80%, tarjetas tokenizadas por Stripe y eliminación del procesador anterior del código/configuración activos.

## Estado comprobado

- Código publicado en la rama feat/stripe-connect-delicrunch-direct, PR #17 en borrador. El despliegue de esta integración sigue pendiente.
- Migración aditiva aplicada a Supabase Delicrunch (pruesizqytpscldieivb). Conserva historial y columnas anteriores.
- Última ejecución del backend: 112 pruebas aprobadas, 0 fallos. Esto no acredita una operación real de Stripe ni cobertura completa de webhooks.
- Exportaciones previas de Expo para web, Android e iOS correctas. Falta compilación nativa firmada y prueba en dispositivo.
- Configuración de Connect seleccionada: los comercios cobran directamente. Falta verificar responsabilidades y capacidades efectivas en cuentas creadas por API.
- Webhook TEST creado en Chrome: we_1Ukpse4wPhwNrw0SmMwmUSsr, nombre DeliCrunch Connect TEST, cuenta acct_1SRRXZ4wPhwNrw0S.
- URL TEST actualmente registrada: https://delicrunch.onrender.com/api/checkout/webhook. Es una configuración provisional: no se ha validado la entrega.
- Snapshot, ámbito Cuentas conectadas, 5 eventos: account.updated, payment_intent.succeeded, payment_intent.payment_failed, payment_intent.canceled, charge.refunded.
- Versión del destino: 2025-10-29.clover. Código usa por defecto 2026-09-30.endive: revisar compatibilidad y alinear versiones antes de validar.
- El receptor desplegado respondió 401 en la última comprobación; /api/health respondió 200. No prueba que el código nuevo esté desplegado.
- El secreto de firma sigue en Stripe y no está instalado en Render. No se han enviado eventos ni cobros de prueba.
- Bloqueo de publicación resuelto mediante limpieza verificable de credenciales, logs y datos fuera de avisos. La revisión aceptó el árbol saneado. PR: https://github.com/TheDevLogos/Delicrunch/pull/17. Ver AUDITORIA_PUBLICACION_STRIPE.md.

## Secuencia y criterios de cierre

| Paso | Trabajo | Dependencias | Evidencia para cerrar |
|---|---|---|---|
| 1. Publicación segura | Inventariar archivos exactos, revisar diff y contenido añadido, localizar datos personales fuera de avisos, retirar datos innecesarios y secretos, identificar cambios ajenos; resolver rechazo de revisión sin eludirlo | Ninguna | Commit remoto revisable, SHA y PR con diff exacto; autorización de avisos ya otorgada |
| 2. Auditoría del backend | Revisar autorización por propietario, idempotencia de creación y conciliación, exclusión test/live, validación de importe/moneda/comercio/comisión, stock/cupones, cancelaciones, pagos tardíos, devoluciones parciales/completas, fallos de devolución y reintentos | 1 para publicar; trabajo local independiente | Pruebas que ejecuten rutas con fixtures firmados y verificaciones de persistencia; no limitarse a pruebas de fórmulas |
| 3. Auditoría del frontend | Completar onboarding de comercios en web (actualmente solo remite a móvil), validar SDK nativo real y requisitos Android/iOS, checkout web y móvil, consentimiento de tarjetas, devolución al app, cancelación y recuperación de estado | Backend estable | Recorridos verificables cliente/comercio/admin en PWA y Android; no pantallas provisionales |
| 4. Separar ambientes | Preparar backend y frontend de pruebas con base aislada/datos sintéticos, claves test y destino test; mantener producción con claves live y secreto distinto. No intercambiar claves en el servidor público durante la operación | 1 | URLs, servicios, bases y nombres de variables documentados; pruebas no alteran pedidos reales |
| 5. Desplegar receptor | Verificar branch/SHA, build, dependencias y migración, desplegar con cobros desactivados, registrar SHA en health o diagnóstico no sensible, configurar health HTTP y verificar logs | 1, 2, 4 | Deploy live del SHA esperado, health 200, webhook sin firma devuelve 400 y nunca 401 por JWT |
| 6. Conectar webhook TEST | Ajustar URL del destino creado al servicio de pruebas; alinear API; instalar secreto de firma y claves test en secretos del servidor; conservar payload original y verificación criptográfica | 4, 5 | Entrega firmada devuelve 2xx, firma inválida/ambiente incorrecto rechazados, evento registrado una sola vez |
| 7. Incorporar comercio TEST | Crear cuenta desde la app vinculada a store_id, completar onboarding y sincronizar account.updated. No crear cuentas huérfanas desde Dashboard | 3, 6 | charges_enabled/payouts_enabled/details_submitted correctos, aislamiento de comercio y usuario demostrado |
| 8. Pago y tarjetas TEST | Ejecutar matriz de pruebas inferior; comparar total, comisión, saldo, tarifa real y estados | 6, 7 | IDs Stripe y pedidos sintéticos correlacionados, capturas sin datos sensibles, resultados y conciliación |
| 9. Operación y economía | Confirmar quién paga tarifas, responsabilidad de saldos negativos, calendario de depósitos, devoluciones y disputas; revisar costo Connect por cuenta/depósito y margen con ticket de $75; decidir tratamiento de cupones financiados | 8 | Reporte de margen real, política operativa y reportes administración/comercio; revisión fiscal profesional del modelo |
| 10. Retiro de MP | Retirar variables, SDK, rutas, OAuth, UI, jobs, webhooks y scripts activos; resolver pedidos MP pendientes y su conciliación antes de retirar el acceso. Preservar datos históricos necesarios | 8, plan de corte | Escaneo runtime limpio, ninguna reserva nueva usa MP, historial accesible, credenciales antiguas revocadas cuando ya no sean necesarias |
| 11. Producción Stripe | Verificar cuenta de plataforma, acuerdos y requisitos; incorporar un comercio real con sus propios datos; crear destino LIVE separado con eventos Connect; instalar claves live solo en servidor y clave publicable en frontend | 8–10 | Receptor live firmado validado; cuenta real lista; confirmación al momento de aceptar acuerdos; el usuario realiza acciones financieras que exijan intervención |
| 12. Nueva versión Android | Actualizar versión/código por encima de la última aceptada en Play (consultar antes), compilar AAB firmado, validar manifest/deep links/SDK, publicar primero interna y comprobar dispositivo | 3, 8, 11 | SHA/certificado correctos, instalación desde Play interna y flujo integral aprobado antes del lanzamiento general |
| 13. Seguimiento y reversión | Alertas por webhooks fallidos, pagos sin conciliar, refund_required/refund_pending, cuentas restringidas y fallos de depósitos; conciliación diaria inicial, límites y plan de respuesta | 11, 12 | Responsable y procedimiento; desactivar nuevas compras Stripe sin perder conciliación ni webhooks; rollback compatible con migración aditiva |

## Matriz mínima de pruebas integrales

1. Pack $75 MXN: cargo directo en la cuenta del comercio; comisión de aplicación $15; saldo bruto del comercio $60. Separar tarifa real y margen neto de plataforma.
2. Pago aprobado, tarjeta rechazada, autenticación bancaria completada/cancelada, abandono y reinicio de app.
3. Doble toque, dos solicitudes concurrentes y reintento de red: un pedido, un PaymentIntent y un cobro.
4. Vencimiento antes/durante/después del pago; restaurar stock y cupón una sola vez. Pago tardío: devolución y comisión devuelta; revisar fallos y estados pendientes.
5. Evento duplicado y fuera de orden, incluso después del vencimiento: no revertir pedido pagado ni duplicar movimientos.
6. Firma ausente/incorrecta, payload alterado, ambiente equivocado, comercio equivocado, importe/moneda/comisión incorrectos: rechazar y no confirmar el pedido.
7. Guardar tarjeta con consentimiento; no guardarla sin consentimiento; reutilizar y eliminar; el usuario B no ve tarjetas del A; tarjetas de un comercio no se mezclan con otro.
8. Reembolso parcial/completo, devolución de application fee, saldo insuficiente, retry y conciliación de administración/comercio. Registrar estado final del pedido y del inventario según política.
9. Cuenta restringida, permisos insuficientes y comercio ajeno: rechazar; account.updated debe reflejar restricciones sin bloquear efectivo.
10. Efectivo, cupones de comercio y cupones de Administración. El código actual no admite cupones financiados por Administración en Stripe: resolver el requisito o documentar/aprobar la limitación antes del cierre.
11. Pedido histórico MP visible en reportes sin permitir cobros nuevos por el procesador retirado.
12. Webhook fallido 5xx y reenvío: recuperación sin pérdida; eventos ajenos reconocidos sin modificar pedidos.

## Endpoints y contrato esperado

- GET /api/health: 200 y evidencia no sensible de versión desplegada.
- POST /api/checkout/webhook: público sin JWT, autenticado con stripe-signature; cuerpo original; 400 ante firma inválida, 2xx al procesar, 5xx para fallo recuperable. No confundir 2xx de evento irrelevante con un pago conciliado.
- GET /api/checkout/capabilities: autenticado; disponibilidad por comercio/ambiente, mínimo y restricciones de cupón.
- POST /api/orders: autenticado; importe y comisión calculados en servidor; stock/cupón transaccionales e idempotencia por requestId.
- POST /api/checkout/orders/:id/payment-intent y /sync: solo comprador propietario; cuenta conectada de ese pedido, importe/moneda consistentes.
- GET /api/checkout/cards, POST /api/checkout/card-setup y DELETE /api/checkout/cards/:id: solo titular y comercio correcto; referencias Stripe, nunca PAN/CVC.
- GET /api/seller-payments/status, POST /connect y /account-session: solo propietario del comercio; separar estado de configuración, onboarding y habilitación de cobros.

## Configuración de secretos

Por ambiente: STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_API_VERSION, STRIPE_MOBILE_API_VERSION y STRIPE_ENABLED. Frontend solo EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY y URL pública del API correspondiente. No guardar secretos en Git, documentos o mensajes. Revisar que la API de ephemeral keys coincida con la versión del SDK móvil instalado. Cualquier traslado de credenciales debe limitarse al servidor/servicio autorizado.

## Condiciones para declarar terminado

Commit desplegado identificable + migración verificada + separación de ambientes + comercio validado + webhook firmado y reintentos correctos + pago/tarjetas/devoluciones comprobados + reportes conciliados + retiro de MP activo + AAB probado desde Play + alertas operativas. Registrar evidencia por requisito. Las 112 pruebas unitarias y una exportación Expo no sustituyen estas condiciones.
