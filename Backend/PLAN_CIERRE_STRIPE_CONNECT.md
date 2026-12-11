# Plan de cierre: migración DeliCrunch a Stripe Connect Direct

Base: DeliCrunch 1.9.0 / Android 31. Fecha: 9 de diciembre de 2026.
Objetivo: cargo directo al comercio, comisión de aplicación del 20%, saldo del comercio del 80%, tarjetas tokenizadas por Stripe y eliminación del procesador anterior del código/configuración activos.

## Estado comprobado (actualizado 10 de diciembre de 2026)

- PR #17 en borrador, rama de integración sin fusionar a main. Al 11 de diciembre, la plataforma LIVE muestra pagos y depósitos activos y ninguna tarea activa; no hay comercios LIVE conectados. Producción no se ha desplegado ni habilitado para Stripe.
- Backend TEST desplegado con PostgreSQL independiente y datos sintéticos. Base sin acceso externo, claves TEST aisladas. Stripe habilitado solo en TEST para recorridos visuales; producción permanece desactivada. Los identificadores operativos y credenciales se conservan fuera de este documento público.
- Build remoto: 43 pruebas aprobadas, 0 fallos. Incluyen pedidos, vencimiento, configuración Connect, firmas, conciliación, aislamiento de tarjetas y regresión del checkout web sin guardado. Además se completó la ejecución con Stripe TEST real descrita abajo.
- Receptor HTTP comprobado: sin firma devuelve 400. Una entrega auténtica firmada account.updated de Stripe quedó persistida en la base TEST. La ejecución posterior también acreditó conciliación de pagos y devoluciones reales de TEST.
- Cuenta sintética creada desde el servicio de aplicación y vinculada a su comercio QA. Stripe aceptó Accounts v2 con dashboard none, fees_collector application y losses_collector stripe.
- Alta sintética completada en Stripe con datos ficticios y STRIPE TEST BANK, con aceptación autorizada del contrato. Stripe muestra la cuenta habilitada, con pagos y transferencias activos.
- Web Connect implementado y publicado en la PWA TEST: configuración, perfil, avisos, pagos y depósitos. Carga comprobada con el comercio ficticio; el usuario completó la autenticación y se visualizaron perfil, pagos y depósitos del comercio TEST. En móvil, el SDK instalado aún no exporta AccountManagement/NotificationBanner.
- PWA: dos reservas reales desde la interfaz, pago de $75 con consentimiento de guardado y segundo pago de $75 con la misma tarjeta sin recapturar datos. Ambos pagos se conciliaron mediante webhooks auténticos y se devolvieron por completo junto con sus comisiones. El checkout PWA completó el desafío 3DS y volvió con pago confirmado; posteriormente la devolución total se reflejó en la aplicación. Faltan el recorrido Android y conciliación de costos netos, depósitos y operación. Mantener cobros reales desactivados.
- Base TEST alineada con las migraciones de la aplicación para los recorridos visuales. Preparación y repetición comprobadas con PGlite. Perfil, configuración, preferencias, ubicación del comercio, ventas y estado de cobro devolvieron HTTP 200 en pruebas locales con las rutas reales. Storage TEST sigue sin configurar y no utiliza credenciales de producción.

## Ejecución real de backend con Stripe TEST (10 de diciembre)

Resultado aprobado y persistido en la base aislada. El runner solo escucha en loopback, usa JWT efímero del proceso y usuarios ficticios, y rechaza claves LIVE o una base diferente. No habilita el servidor público ni crea endpoints de diagnóstico públicos.

- SetupIntent confirmado con tarjeta de Stripe TEST; listado expone solo campos de presentación. Otro comprador no puede listar ni eliminar la tarjeta. Eliminación por propietario aprobada y ausencia posterior comprobada.
- Dos solicitudes concurrentes obtuvieron el mismo PaymentIntent. Pago directo de $75 MXN aprobado; comisión de aplicación $15 y saldo bruto del comercio $60, verificado también en Dashboard.
- Los estados paid, partially_refunded y refunded se comprobaron consultando la base después de entregas genuinas firmadas de Stripe; el runner no llamó conciliación directamente para forzar el resultado.
- Devolución parcial de $10 y devolución restante de $65 aprobadas. Comisión de aplicación devuelta por completo: $15.
- Segundo pago con tarjeta previamente guardada aprobado y devuelto por completo.
- Tarjeta rechazada produjo card_declined. El token 3DS produjo requires_action y se comprobó cancelación. En una ejecución adicional se completó el reto de Stripe en Chrome; el backend registró el pago por webhook firmado y su devolución completa posterior. El checkout completo de la PWA también completó 3DS en una prueba posterior; Android sigue pendiente.
- Pago confirmado después de marcar la reserva como vencida produjo devolución automática y estado refunded.
- Dos defectos encontrados y corregidos: omitir payment_method_save_usage cuando guardar está deshabilitado; pasar stripeAccount en las opciones de solicitud, no en parámetros de consulta, al recuperar una tarjeta con el SDK instalado.
- Los identificadores de pedidos, pagos, SetupIntent y devoluciones permanecen en el registro privado de ejecución y en la base QA; no se publican aquí.

PWA: detalle e historial de ambas compras muestran Pago devuelto y ocultan los códigos de recogida, comprobado en Chrome tras el despliegue. La respuesta del historial incluye dc_payment_state y tiene regresión sobre la ruta real. La tarjeta TEST nueva se eliminó desde Avisos y tarjetas y dejó de aparecer; las tarjetas anteriores permanecieron. Guardar y eliminar ahora tienen confirmaciones visibles en web.

Las exportaciones JavaScript web y Android terminaron correctamente. No son builds nativos firmados ni evidencia de instalación en dispositivo.

Límites: stock/cupones completo, depósitos al banco, recuperación 3DS en dispositivo y producción siguen pendientes. Una devolución completa de un pedido no recogido cancela la reserva y restituye inventario y cupón una vez; la devolución parcial o posterior a la entrega no repone inventario. La prueba TEST con 3DS y devolución mostró el inventario de 17 a 18; falta probar más casos, en particular cupones y fallos de devolución. No se generó ni probó una AAB en dispositivo. El PR sigue sin fusionar y los cobros reales desactivados.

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

## Cupón financiado por Administración: decisión y validación pendiente (11 de diciembre)

El titular confirmó conservar la regla vigente de efectivo. Ejemplo: pack $100, cupón $50, cliente paga $50 y el comercio debe recibir $70 antes de costos adicionales. Con el cargo directo y comisión del 20% sobre $50, Stripe entregaría inicialmente $40 al comercio; la compensación requerida es $30. El cálculo preparatorio y sus pruebas no ejecutan transferencias ni habilitan el cupón con tarjeta.

La transferencia TEST de $1 quedó sin ejecutar por saldo disponible insuficiente en la plataforma TEST. Stripe informa que en México agregar saldo para transferir a cuentas conectadas no está disponible; debe confirmarse con Stripe si el saldo procedente de comisiones y la configuración específica de esta cuenta pueden financiar transferencias a comercios mexicanos. La disponibilidad en sandbox no demuestra disponibilidad en LIVE.

Antes de habilitar esta modalidad: registrar por pedido el derecho del comercio, importe, estado y origen del saldo; transferir con idempotencia y conservar el identificador; conciliar contra Stripe; reintentar sin duplicar y mostrar saldo pendiente hasta confirmar; definir reversos parciales o completos, saldos insuficientes, reversiones fallidas, disputas y responsabilidad operativa; probar concurrencia y recuperación tras fallo. No habilitar cupones financiados hasta verificar el fondeo, transferencias y reversiones en TEST y obtener confirmación de disponibilidad para LIVE.
