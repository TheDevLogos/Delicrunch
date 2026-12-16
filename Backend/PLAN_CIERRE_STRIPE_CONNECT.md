# Plan de implementación y cierre: Stripe Connect Direct

Actualizado: 16 de diciembre de 2026.

## Objetivo y alcance

DeliCrunch usará Stripe como único pago electrónico. El efectivo al recoger se conserva. No habrá convivencia con otro procesador electrónico.

El modelo comercial implementado es Stripe Connect Direct:

- Cada comercio cobra mediante una cuenta conectada propia y completada con el onboarding alojado de Stripe.
- Stripe crea un cargo directo sobre la cuenta del comercio.
- DeliCrunch retiene una comisión de aplicación del 20% sobre el importe cobrado.
- El 80% restante queda inicialmente en el saldo del comercio, antes de otros conceptos propios de su cuenta.
- TheDevLogos asume las tarifas de procesamiento según la configuración de la cuenta conectada.
- Stripe asume la responsabilidad por pérdidas y saldos negativos configurada para las cuentas nuevas.
- El total mínimo para pago con tarjeta es de 10 MXN.
- Los cupones financiados por Administración no se habilitan para pago electrónico hasta demostrar disponibilidad, fondeo, transferencia y reversión en LIVE.

La contabilidad de la comisión, la tarifa real y el neto de cada parte se concilia por separado del simple redondeo comercial 20/80.

## Base revisada

- Rama de integración: `feat/stripe-connect-delicrunch-direct`.
- Pull request de integración: #17, todavía en borrador.
- Último commit revisado de la rama: `8fa459b`.
- Integración compuesta por checkout nativo y web, onboarding de comercios, tarjetas guardadas por comercio, cuentas Accounts v2, webhooks separados, reembolsos, conciliación, disputas y cierre de reservas.
- PR #18 contiene la preparación aislada de Android TEST y sigue fuera de la rama principal de integración.
- La base de código activa solo admite efectivo y Stripe como métodos de pago nuevos.

## Evidencia revisada

### Automatización reproducible

El 16 de diciembre de 2026 se instalaron las dependencias exactas de Backend y Frontend y se ejecutó:

```bash
cd Backend
npm test
```

Resultado: **181 pruebas aprobadas, 0 fallidas**. La cifra publicada anteriormente en el PR, 112, está desactualizada.

La suite cubre, entre otros:

- cargos directos de 20/80, centavos y mínimo MXN;
- cuentas Accounts v2 con tarifas a cargo de la aplicación y pérdidas a cargo de Stripe;
- alta y habilitación independiente del comercio;
- checkout web y nativo, tarjetas guardadas y aislamiento entre compradores y comercios;
- reservas idempotentes, concurrencia y exclusividad de canal;
- vencimiento y devolución de inventario una sola vez;
- webhooks firmados de plataforma y de cuentas conectadas;
- notificaciones Accounts v2 firmadas con secreto independiente;
- importe, moneda, comercio y comisión alterados;
- eventos duplicados, antiguos o fuera de orden;
- pagos tardíos y devolución automática de la comisión;
- reembolsos parciales y totales, conciliación y fallos recuperables;
- disputas y bloqueo de entrega hasta revisión administrativa;
- cupones, promociones y reportes financieros;
- regresiones de efectivo, perfiles, pedidos y API.

La página pública suma 7 pruebas aprobadas, incluida una que impide anunciar el procesador retirado. El escáner de publicación revisó 606 archivos sin hallazgos dentro de sus patrones.

La integración continua del PR #17 también reporta la verificación de backend, Frontend y despliegues de vista previa correctos.

### Stripe TEST ya ejercitado

El registro de validación del repositorio acredita:

- cuenta conectada sintética creada con Accounts v2;
- onboarding completado con datos ficticios y capacidades de cobro y depósitos activas;
- dos pagos reales de prueba de $75 MXN desde la PWA;
- primer pago con una tarjeta nueva y segundo pago con la tarjeta guardada;
- comisión de aplicación de $15 y $60 en el saldo bruto del comercio;
- devolución total y devolución de la comisión por ambos pagos;
- devolución parcial de $10 y devolución del resto;
- tarjeta rechazada;
- desafío 3DS completado en Chrome y regreso al checkout;
- pago tardío con devolución automática;
- firmas ausentes, alteradas, reutilizadas y de ambiente incorrecto rechazadas;
- endurecimiento posterior para notificaciones Accounts v2 con un secreto propio.

Estas pruebas son evidencia registrada en la rama y sus reportes operativos. No sustituyen la repetición sobre el despliegue final ni una comprobación independiente de los saldos LIVE.

## Estado de producción

- Stripe permanece desactivado para cobros productivos.
- Las pruebas se hicieron con datos sintéticos y una base aislada.
- El backend gratuito de Render puede suspenderse y añadir latencia al regreso del comprador o al webhook.
- La cuenta de plataforma debe conservar su acuerdo Connect y sus capacidades activas.
- No hay un comercio real incorporado todavía.
- La versión nativa que incluye Stripe aún debe compilarse, instalarse y probarse en Android.
- La conciliación económica de tarifas reales, depósitos y margen aún requiere revisión del responsable financiero.
- Las credenciales live deben sustituirse por claves restringidas por función. Una clave live de acceso completo no es aceptable para la operación final.
- Los secretos antiguos que hayan estado expuestos fuera de este cambio deben revocarse en su proveedor; retirar su texto del árbol actual no los invalida.

## Arquitectura vigente

### Cobro

1. El comprador autenticado crea una reserva con método `stripe`.
2. El servidor consulta la cuenta conectada del comercio para el ambiente vigente y calcula el total y la comisión.
3. La reserva queda pendiente y aparta stock durante cinco minutos.
4. El backend crea un PaymentIntent en la cuenta conectada con `application_fee_amount` del 20%.
5. La app móvil usa PaymentSheet con clave efímera; la web usa Payment Element con Customer Session.
6. Stripe procesa el pago y entrega eventos firmados.
7. El webhook consulta el estado real del pago y confirma una sola vez.
8. El regreso a la app solo consulta el estado; no confirma el pedido.

### Webhooks

El endpoint público es:

```text
https://delicrunch.onrender.com/api/checkout/webhook
```

El cuerpo original se conserva antes del análisis JSON. Cada destino tiene su propio secreto:

| Destino | Variable del backend | Eventos principales |
| --- | --- | --- |
| Cuentas conectadas | `STRIPE_WEBHOOK_SECRET` | `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refunded`, `application_fee.refunded`, `charge.dispute.*` |
| Cuenta de plataforma, eventos de instantánea | `STRIPE_PLATFORM_WEBHOOK_SECRET` | `account.updated` |
| Cuenta de plataforma, notificaciones delgadas Accounts v2 | `STRIPE_PLATFORM_V2_WEBHOOK_SECRET` | actualización de cuenta, capacidades de comercio, requisitos y cierre |

Los secretos de pruebas y LIVE son distintos. No se reutiliza el secreto de un destino en otro.

### Reembolsos y disputas

- La devolución total de una reserva no recogida cancela y repone stock y cupón una sola vez.
- La devolución parcial o posterior a la entrega no repone inventario.
- Se comprueba por separado el reembolso del cargo y de la comisión de aplicación.
- Una disputa bloquea la entrega y queda sujeta a revisión administrativa; no se desbloquea automáticamente.

## Fases para terminar

### Avances de la revisión del 16 de diciembre

- El plan quedó centrado únicamente en Stripe Connect Direct 20/80.
- Los tres secretos de webhook están documentados; los secretos opcionales mal escritos ya hacen fallar la configuración.
- Las claves restringidas `rk_live_` y `rk_test_` se reconocen sin relajar la comprobación de ambiente.
- `/health` y `/api/health` identifican servicio, versión y SHA del despliegue sin exponer el entorno.
- README y la página pública anuncian Stripe.
- El arranque local ya no escribe `.env`, no reinicia bases de datos, no muestra credenciales de ejemplo y solo detiene los procesos que inició.
- Se retiraron scripts obsoletos que llamaban a rutas de cobro eliminadas.

### Fase 1. Cerrar la configuración de la rama

Trabajo:

- documentar los tres destinos y secretos de webhook;
- validar que un secreto opcional mal escrito falle cerrado;
- comprobar en cada despliegue el identificador de versión que ya exponen las rutas de salud;
- actualizar README, guías de inicio y scripts para iniciar únicamente el flujo Stripe;
- actualizar avisos legales y textos públicos para mencionar Stripe;
- eliminar documentación operativa que todavía anuncie el procesador anterior.

Salida: una persona puede configurar y arrancar el proyecto siguiendo solo documentación vigente, sin obtener credenciales ni instrucciones del procesador retirado.

### Fase 2. Preparar el candidato de lanzamiento

Trabajo:

- revisar y fusionar la rama de integración en el orden de dependencias correcto;
- mantener una rama de producción siempre activa;
- comprobar que la migración es aditiva, repetible y está aplicada en cada ambiente;
- fijar la versión de API de Stripe y la versión del SDK móvil compatibles;
- crear credenciales restringidas de TEST y LIVE;
- usar una base, servicio, dominio y destinos de webhook aislados para pruebas;
- desactivar cobros y altas de comercios por bandera hasta completar cada paso.

Salida: backend de pruebas identificable por URL, SHA y configuración no sensible; producción sin claves TEST; cobros todavía desactivados.

### Fase 3. Repetir la aceptación integral en TEST

Ejecutar y registrar:

1. Alta de comercio ficticio desde la aplicación y onboarding alojado.
2. Webhook firmado de Accounts v2 que actualice el estado sin consulta manual.
3. Pago aprobado de $75: comisión $15, saldo bruto del comercio $60.
4. Pago rechazado, 3DS aprobado/cancelado, abandono, reintento y doble toque.
5. Guardar una tarjeta con consentimiento, reutilizarla, borrarla y comprobar aislamiento.
6. Vencimiento antes, durante y después del pago; devolución y stock correctos.
7. Webhook duplicado, fuera de orden, firma inválida y reintento tras error 5xx.
8. Devolución total, parcial y fallida; devolución de comisión.
9. Disputa, bloqueo de entrega y revisión administrativa.
10. Cupones de comercio y efectivo sin regresión.
11. Compilación e instalación Android interna con 3DS y regreso profundo.
12. Exportación web y compra real de TEST desde navegador.

Salida: acta de resultados con pedidos e identificadores de prueba correlacionados, sin datos personales ni secretos públicos.

### Fase 4. Economía y operación

Trabajo:

- medir para pagos de $10, $75 y un ticket alto: tarifa Stripe real, comisión de DeliCrunch, neto de la plataforma y saldo del comercio;
- confirmar tratamiento fiscal de la comisión, tarifas y depósitos con un profesional;
- definir política de reembolsos, disputas, saldos negativos y cupones administrados;
- revisar que la comisión de $10 no produzca una pérdida sistemática;
- configurar alertas de webhook fallido, pago sin conciliar, devolución pendiente, cuenta restringida y depósito fallido;
- documentar conciliación diaria y responsable operativo.

Salida: aprobación económica y procedimiento operable antes de exponer cobros reales.

### Fase 5. Piloto LIVE controlado

Trabajo:

- confirmar capacidades Connect de plataforma y aceptación de sus términos por el responsable;
- incorporar un comercio real solo desde la aplicación, con sus propios datos;
- crear destinos LIVE separados y validar una entrega firmada;
- configurar claves LIVE restringidas solo en el backend y publicable en la app;
- compilar nueva versión nativa por encima de la última aceptada en Play;
- liberar primero a prueba interna;
- con autorización expresa del responsable, ejecutar un cobro real mínimo y verificarlo en Stripe y en los reportes;
- revisar reembolso y conciliación antes de ampliar el piloto.

Salida: cobro, comisión, saldo, estado del pedido y reportes coinciden; alertas y soporte funcionan.

### Fase 6. Despliegue general y seguimiento

Trabajo:

- habilitar Stripe por comercios ya verificados;
- mantener efectivo como alternativa permitida por producto;
- vigilar tasa de pago, rechazos, 3DS, devoluciones, disputas y tiempos de webhook;
- conservar migraciones aditivas y posibilidad de desactivar nuevas compras Stripe sin detener la conciliación de pagos existentes;
- revisar semanalmente tarifas, depósitos y conciliación durante el inicio de operación.

Salida: operación estable, conciliación diaria al día y ningún pedido pagado sin entrega o reembolso resuelto.

## Criterios de terminado

No se considera terminada la integración hasta cumplir todos:

- cero referencias operativas al procesador anterior en código, configuración, UI y documentación vigente;
- 181 o más pruebas aprobadas y nuevas pruebas para cualquier corrección;
- CI verde sobre el SHA desplegado;
- backend siempre disponible y con metadatos de versión;
- secretos TEST y LIVE separados, restringidos y fuera de Git;
- migración aplicada y reversible operativamente sin borrar datos;
- onboarding, pago, tarjeta guardada, 3DS, devolución, disputa y conciliación TEST aprobados;
- build Android firmado probado en dispositivo real;
- comercio piloto LIVE incorporado desde la app;
- primer cobro real conciliado y reembolsado o cerrado según prueba acordada;
- responsables de operación, soporte y conciliación asignados.

## Lo que no debe hacerse

- No activar STRIPE_ENABLED en producción para “probar” con tarjetas reales.
- No cargar claves TEST en el backend LIVE ni claves LIVE en un backend de pruebas.
- No usar una clave secreta en variables EXPO_PUBLIC, código móvil o respuestas.
- No confirmar pedidos desde la pantalla de retorno.
- No permitir transferencias para cupones administrados sin disponibilidad y conciliación comprobadas.
- No borrar migraciones, pedidos ni movimientos históricos para ocultar el proveedor anterior.
- No fusionar ni publicar el piloto LIVE sin revisar antes el diff exacto y contar con autorización para las acciones financieras.
