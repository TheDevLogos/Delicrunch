# Stripe Connect Direct para DeliCrunch

## Alcance

Base de código: DeliCrunch 1.9.0, versionCode 31. La integración procesa pagos de tarjeta como cargos directos en la cuenta conectada del comercio. De cada pago cobrado, Stripe aplica 20% como comisión de plataforma y deja 80% en el saldo del comercio. La tarifa de procesamiento se carga a TheDevLogos. Stripe fija un mínimo de $10 MXN para cargos en MXN; los importes menores conservan la opción de efectivo. No se cambia el flujo de efectivo al recoger.

Un cargo directo se crea con la cuenta del comercio como contexto Stripe y `application_fee_amount` por el 20% del total en centavos. La plataforma asume la tarifa de procesamiento. Con cuentas Express, la configuración también asigna a la plataforma la responsabilidad por saldos negativos; valorar ese riesgo al operar y al definir reservas y devoluciones. El reparto contable de fondos no determina por sí solo el tratamiento fiscal de las partes.

## Variables

Servidor (`Backend/.env`):

```dotenv
STRIPE_ENABLED=false
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_API_VERSION=2026-09-30.endive
STRIPE_MOBILE_API_VERSION=2020-08-27
```

Aplicación (`Frontend/.env`):

```dotenv
EXPO_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...
EXPO_PUBLIC_API_URL=https://delicrunch.onrender.com/api
```

La llave secreta y la llave publicable deben pertenecer al mismo ambiente. Configurar primero llaves `test`; mantener `STRIPE_ENABLED=false` hasta completar la validación. Nunca guardar secretos en el frontend ni en Git.

## Preparación de base de datos

Aplicar la migración aditiva desde `Backend`:

```sh
npm run migrate:stripe
```

Agrega cuentas conectadas por comercio y ambiente, enlaces cliente-cuenta, datos Stripe de checkout y registro de webhooks. Conserva columnas y operaciones históricas. El archivo `Backend/database/schema.sql` quedó retirado porque contenía `DROP TABLE`; no debe ejecutarse.

## Endpoint de webhook

En el Dashboard de Stripe, registrar el endpoint público:

```text
https://delicrunch.onrender.com/api/checkout/webhook
```

Habilitar eventos de la cuenta y eventos Connect para:

- `account.updated`
- `payment_intent.succeeded`
- `payment_intent.payment_failed`
- `payment_intent.canceled`
- `charge.refunded`

Copiar el secreto de firma de ese endpoint en `STRIPE_WEBHOOK_SECRET`. El backend verifica la firma sobre el cuerpo original. Probar entrega, reintento y deduplicación desde el panel de eventos.

## Validación antes de activar producción

1. Confirmar que el acuerdo de plataforma Connect está aceptado y que la capacidad Connect está habilitada para la cuenta de Stripe de TheDevLogos.
2. Aplicar la migración aditiva en la base de datos de producción después de revisar respaldo y conexión.
3. Configurar llaves de prueba y `STRIPE_ENABLED=true` solo en el entorno de prueba.
4. Completar onboarding de al menos un comercio de prueba; confirmar `charges_enabled`, `payouts_enabled` y `details_submitted`.
5. Confirmar que un cobro de prueba MXN deja 80% en el saldo del comercio y genera una comisión de aplicación de 20%; revisar además que la tarifa se facture a la plataforma.
6. Probar guardar, reutilizar y eliminar una tarjeta, con consentimiento explícito; revisar que PaymentSheet/Payment Element muestran únicamente tarjetas asociadas a ese comercio.
7. Probar pago aprobado, rechazado, autenticación bancaria, vencimiento, evento repetido, cancelación y devolución tardía. Confirmar la devolución de la comisión de aplicación y el comportamiento de saldos.
8. Comprobar el resumen de ventas del comercio, las métricas administrativas y los pedidos históricos.
9. Revisar el aviso de privacidad y condiciones de servicio antes de publicar.
10. Solo tras completar lo anterior, sustituir por llaves `live`, configurar un webhook Live separado, activar `STRIPE_ENABLED=true` y subir un nuevo build nativo. El AAB 1.9.0 / code 31 no incluye este cambio.

## Tarjetas guardadas

El backend crea un Customer separado por usuario y comercio conectado. La app recopila consentimiento antes de crear un SetupIntent o solicitar que el PaymentIntent guarde el método con `off_session`. DeliCrunch conserva IDs y metadatos enmascarados; Stripe tokeniza los datos. No se importan tarjetas de otro procesador. El cliente tendrá que ingresar y guardar otra vez su tarjeta.

## Alcance histórico

Las reservas nuevas solo aceptan `efectivo` o `stripe`. Las referencias antiguas se conservan para reportes y conciliación. Los filtros de pagos en línea agrupan registros nuevos y anteriores, sin reactivar la integración anterior.

## Referencias oficiales

- https://docs.stripe.com/connect/charges
- https://docs.stripe.com/connect/account-sessions
- https://docs.stripe.com/connect/embedded-components
- https://docs.stripe.com/payments/save-and-reuse-cards
- https://docs.stripe.com/connect/connected-account-configuration
