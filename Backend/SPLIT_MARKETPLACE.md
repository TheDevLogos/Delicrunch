# Split 1:1 — DeliCrunch 1.3.0

La decisión comercial es retener **18% total**, incluyendo la tarifa de Mercado Pago, y entregar **82% al comercio**. Si un pack cuesta $100 y la tarifa contractual de ese pago es F, la comisión enviada a administración es $18 − F; Mercado Pago recibe F y el comercio $82. No enviar $18 como `application_fee`/`marketplace_fee`: eso cargaría la tarifa adicional al vendedor.

## Estado de activación

El código admite OAuth por comercio y ambos checkouts. El reparto permanece apagado hasta completar configuración, autorización del comercio y verificación de su tarifa. La integración anterior sigue disponible con `MP_SPLIT_ENABLED=false`. No se ha confirmado un pago real, un reparto real ni el guardado de tarjetas: la credencial de prueba actual recibió 403 al crear clientes en Mercado Pago.

## Configuración privada del servidor

- `MP_CLIENT_ID`: aplicación del marketplace.
- `MP_CLIENT_SECRET`: secreto de esa aplicación, exclusivamente en Render.
- `MP_MARKETPLACE_USER_ID`: cuenta propietaria, para impedir vincularla como vendedor.
- `MP_TOKEN_ENCRYPTION_KEY`: 32 bytes aleatorios codificados en base64; conservarla. Rotarla sin migrar los datos cifrados deja inaccesibles las vinculaciones existentes.
- `MP_PROCESSING_FEE_RULE`: objeto JSON indexado por collector ID del vendedor. Cada entrada contiene `verified: true`, `rateBps`, `fixedCents`, `taxBps`. Introducir únicamente la tarifa contractual comprobada, con su tratamiento de IVA. La regla debe ser válida para todos los medios habilitados y para el ambiente correspondiente. Si varía por medio de pago o plazo de liberación, no activar: se necesita cotización por medio o restringirlo antes del cobro.
- `MP_SPLIT_ENABLED`: activar solamente después de validar el flujo de prueba y el neto recibido.

En Mercado Pago registrar exactamente `https://delicrunch.onrender.com/api/seller-payments/callback`, habilitar PKCE y mantener los permisos necesarios de OAuth. No cambiar el secreto de firma del webhook existente. Usar únicamente vendedores/compradores y tarjetas de prueba mientras `MP_SANDBOX=true`.

## Flujo y controles

1. Perfil de comercio → Cuenta y avisos → Vincular cuenta para recibir ventas. El propietario autoriza su propia cuenta en Mercado Pago.
2. Estado OAuth aleatorio, de un solo uso y diez minutos; PKCE S256; se comprueba nuevamente la propiedad del comercio al regresar. Tokens cifrados con AES-256-GCM, nunca enviados al cliente. Renovación bloqueada por fila para evitar carreras.
3. La reserva guarda vendedor, comisión, tarifa cotizada y neto esperado como instantánea. Un comercio sin cuenta vinculada o sin tarifa verificada no puede iniciar cobros Split. Se rechazan importes cuya tarifa supere el 18%.
4. Checkout Pro usa el token del vendedor y `marketplace_fee`; Checkout API usa su token y `application_fee`. La public key corresponde al integrador. Los clientes y tarjetas del formulario propio quedan separados por cuenta receptora; no se importan las tarjetas personales de una cuenta de Mercado Pago.
5. El webhook firmado recupera el pago del proveedor y valida referencia, monto, moneda, vendedor y comisión antes de confirmar. Se compara `net_received_amount` con el 82%; una diferencia genera aviso para administración. La compensación de diferencias y los reembolsos requieren revisión: no se transfieren fondos automáticamente.
6. Efectivo no ejecuta Split ni retiene comisiones electrónicas. Reembolsos dependen del saldo y las reglas de Mercado Pago. No se simulan transferencias a cuentas bancarias externas.

## Validación pendiente antes de habilitar

Guardar configuración OAuth y secreto del cliente; vincular vendedor de prueba distinto del marketplace; verificar creación de cliente/tarjeta y pago con formulario; probar Checkout Pro; recibir webhook firmado; comparar los tres importes y el saldo real; verificar cancelación y reembolso. Solo después definir la tarifa comprobada y activar el reparto. No usar dinero real para resolver la validación técnica.

Validación local: 60 pruebas automatizadas y exportaciones Android/web exitosas. Incluye propiedad del comercio, PKCE, repetición/expiración del estado, cifrado, permisos de base de datos, reparto con centavos y validación del receptor/comisión. Las tarifas de las pruebas son sintéticas y no constituyen precios de Mercado Pago.

Documentación oficial: https://www.mercadopago.com.mx/developers/es/docs/split-payments/split-1-1/integration-configuration/integrate-marketplace
