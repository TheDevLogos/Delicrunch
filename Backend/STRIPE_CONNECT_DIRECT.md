# Stripe Connect Direct para DeliCrunch

## Alcance

DeliCrunch usa Stripe como único procesador de pagos electrónicos. Las reservas nuevas aceptan efectivo al recoger o Stripe. El reparto comercial es 20% de comisión de aplicación para DeliCrunch y 80% para el comercio, calculado en centavos sobre el total cobrado.

El pago es un cargo directo en la cuenta conectada del comercio:

- Stripe crea el cargo en la cuenta del comercio.
- DeliCrunch recibe una comisión de aplicación del 20%.
- El comercio conserva inicialmente el 80% del importe en su saldo de Stripe.
- TheDevLogos cubre la tarifa de procesamiento según la configuración de la cuenta del comercio.
- Stripe asume la responsabilidad por pérdidas y saldos negativos configurada para las cuentas creadas por la aplicación.
- El mínimo para pago con tarjeta es 10 MXN. Los importes menores pueden pagarse en efectivo.
- La comisión comercial no equivale al ingreso neto final: tarifas reales, impuestos, devoluciones y depósitos se concilian por separado.

## Variables del backend

Copiar los nombres desde `Backend/.env.example`; los valores se cargan exclusivamente en el gestor de secretos del servicio.

```dotenv
STRIPE_ENABLED=false
STRIPE_CONNECT_ONBOARDING_ENABLED=false
STRIPE_SECRET_KEY=sk_test_replace_me
STRIPE_PUBLISHABLE_KEY=pk_test_replace_me
STRIPE_WEBHOOK_SECRET=whsec_replace_me
STRIPE_PLATFORM_WEBHOOK_SECRET=
STRIPE_PLATFORM_V2_WEBHOOK_SECRET=
STRIPE_API_VERSION=2026-09-30.endive
STRIPE_MOBILE_API_VERSION=2020-08-27
```

- `STRIPE_SECRET_KEY` y `STRIPE_PUBLISHABLE_KEY` deben pertenecer al mismo ambiente.
- `STRIPE_WEBHOOK_SECRET` pertenece al destino de eventos de cuentas conectadas.
- `STRIPE_PLATFORM_WEBHOOK_SECRET` es opcional si no se crea el destino de eventos de plataforma en formato de instantánea.
- `STRIPE_PLATFORM_V2_WEBHOOK_SECRET` es opcional si no se crea el destino de notificaciones delgadas de Accounts v2.
- Un secreto opcional informado debe empezar por `whsec_`; si está mal escrito, Stripe no se considera configurado.
- `STRIPE_ENABLED=true` solo habilita cobros cuando todas las credenciales requeridas son válidas.
- `STRIPE_CONNECT_ONBOARDING_ENABLED=true` permite vincular comercios sin habilitar todavía sus cobros.

Mantener `STRIPE_ENABLED=false` y `STRIPE_CONNECT_ONBOARDING_ENABLED=false` en producción hasta completar las pruebas de la fase correspondiente. Nunca versionar valores reales.

## Variables de la aplicación

```dotenv
EXPO_PUBLIC_API_URL=http://localhost:5001
EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_replace_me
```

La aplicación solo recibe la clave publicable del mismo ambiente. Las claves secretas y los secretos de firma nunca se incluyen en Expo, web, respuestas HTTP ni repositorios.

## Base de datos

Desde `Backend`:

```bash
npm run migrate:stripe
```

La migración agrega cuentas conectadas por comercio y ambiente, vínculos de clientes de Stripe, datos Stripe del checkout, evidencia de conciliación y eventos procesados. Es aditiva y repetible. No ejecutar archivos de esquema que contengan eliminación de tablas.

## Destinos de webhook

El endpoint compartido es:

```text
https://delicrunch.onrender.com/api/checkout/webhook
```

Registrar destinos separados en Stripe Workbench:

1. **Cuentas conectadas**

   Secreto: `STRIPE_WEBHOOK_SECRET`.

   Eventos: `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.canceled`, `charge.refunded`, `application_fee.refunded` y `charge.dispute.*`.

2. **Cuenta de plataforma, eventos de instantánea**

   Secreto: `STRIPE_PLATFORM_WEBHOOK_SECRET`.

   Evento requerido por la implementación actual: `account.updated`.

   Si no se usa este formato, dejar la variable vacía.

3. **Cuenta de plataforma, notificaciones delgadas Accounts v2**

   Secreto: `STRIPE_PLATFORM_V2_WEBHOOK_SECRET`.

   Eventos: actualización de cuenta, capacidades de comercio o receptor, requisitos y cierre de cuenta. Este destino requiere un secreto distinto de los otros dos.

Cada destino TEST y LIVE tiene secretos propios. El backend prueba las firmas con los secretos configurados para su ambiente y rechaza eventos de otro modo, firma alterada, cuerpo modificado o ámbito equivocado. El cuerpo original se captura antes de analizar JSON.

## Operación de Stripe

- Las cuentas de comercio se crean con Accounts v2 y onboarding alojado por Stripe.
- DeliCrunch no recibe ni almacena documentos de identidad, datos bancarios o números completos de tarjeta.
- Cada comprador tiene un Customer separado en la cuenta conectada de cada comercio.
- Las tarjetas se guardan solo con consentimiento y se muestran enmascaradas.
- El pago web usa Customer Session y Payment Element; Android usa PaymentSheet con clave efímera.
- Un pago se confirma por webhook o consulta autenticada al proveedor, nunca por el simple regreso a la aplicación.
- Las reservas pendientes vencen a los cinco minutos y restauran stock y cupón una sola vez.

## Reembolsos, disputas y cupones

La devolución total de una reserva no recogida la cancela y restaura inventario y cupón una sola vez. Una devolución parcial o posterior a la recogida no restituye inventario. El reembolso del cargo y el de la comisión de aplicación se comprueban por separado.

Una disputa bloquea la entrega y permanece sujeta a revisión administrativa. Las herramientas administrativas registran evidencia; no desbloquean automáticamente el pedido ni convierten un saldo pendiente en disponible.

Los cupones financiados por Administración están bloqueados para pago con tarjeta. Antes de habilitarlos debe demostrarse que la plataforma puede financiar y revertir transferencias en el ambiente correspondiente y debe existir conciliación por pedido.

## Pruebas

```bash
cd Backend
npm ci --no-audit --no-fund
npm test
```

La integración de referencia aprueba 180 pruebas de backend. Las pruebas automatizadas con proveedor simulado no demuestran por sí solas el funcionamiento de la cuenta LIVE. Seguir [PLAN_CIERRE_STRIPE_CONNECT.md](PLAN_CIERRE_STRIPE_CONNECT.md) para el recorrido de aceptación y lanzamiento.

## Referencias oficiales

- https://docs.stripe.com/connect/charges
- https://docs.stripe.com/connect/accounts-v2
- https://docs.stripe.com/connect/account-sessions
- https://docs.stripe.com/connect/embedded-components
- https://docs.stripe.com/payments/save-and-reuse-cards
- https://docs.stripe.com/webhooks
