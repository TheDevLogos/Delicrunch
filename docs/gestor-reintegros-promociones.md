# Gestor de reintegros de promociones · 1.7.1

Acceso: Perfil Admin → Reintegros de promociones. También desde Pedidos y comisiones.

## Regla aprobada para pedidos nuevos

La base G es el precio del DeliPack antes del cupón, no el precio comercial de referencia. D es el descuento monetario; P = G − D es lo que paga el cliente.

- Comisión bruta C = redondeo a centavos de 18% × G.
- Deducción de la promoción = redondeo de 18% × D.
- Recuperación neta R = D − deducción.
- En Split 1:1, `application_fee` = C − tarifa MP verificada, incluidos los impuestos configurados sobre esa tarifa. El comercio recibe P − C en el cobro inicial. Su reintegro posterior es R. La tarifa MP se absorbe dentro de C; no se descuenta otra vez de R.
- Ejemplo aprobado: G $100, D $20, P $80, C $18, R $16.40. Neto final del comercio $78.40. Con tarifa ilustrativa de 3% más IVA 16% sobre esa tarifa, MP $2.78, application_fee $15.22, comercio inicialmente $62, reintegro posterior $16.40.
- En efectivo el comercio cobra P directamente. La comisión C se compensa primero contra R: reintegro a transferir = max(0,R−C), comisión por cobrar = max(0,C−R). En el ejemplo no se envía reintegro, y el comercio debe $1.60 netos a Administración. Se conserva el desglose C/R para no simular una comisión recibida.
- Sin cupón de Administración, los procesos previos continúan sin modificaciones. Los cupones financiados por el propio comercio no generan una obligación de reintegro de Administración.

Política del snapshot: `gross18-recovery82-v1`. Cada pedido guarda importes, nombre/código del cupón, producto y cantidades. Los pedidos históricos conservan su política; no se recalculan con la nueva.

## Reconocimiento, conciliación y registro

El canje se reserva al crear el pedido y sólo pasa a gasto reconocido al recogerlo y pagarlo. Una reserva pendiente no es un importe exigible. Cancelaciones, reembolsos y contracargos revierten la obligación; los registros de transferencias se preservan para revisar recuperaciones. No se ejecutan transferencias bancarias.

En pagos electrónicos, sólo un evento verificado del proveedor puede confirmar el pago. La conciliación coteja el neto recibido contra el neto inicial esperado. Las diferencias bloquean la liquidación; repetir el webhook no borra la diferencia y no aumenta automáticamente el reintegro acordado. Si falta neto del proveedor, permanece pendiente.

El reporte usa hora America/Chihuahua: día natural, semana desde el lunes, mes natural, histórico o fechas inclusivas (hasta 366 días). Filtros por comercio, pago, estado, búsqueda de cupón/negocio/pedido y orden por fecha/saldo. Los agregados y gráficas abarcan todo el resultado, no sólo las 30 filas de la página.

Se puede registrar una transferencia externa por pedido (incluido abono parcial) o seleccionar hasta 100 pedidos del mismo comercio para un único folio. El servidor bloquea los saldos durante el registro y rechaza importes excesivos, referencias repetidas incompatibles, pedidos revertidos y pagos sin conciliar. Las comisiones en efectivo recibidas tienen registro separado. Las tablas financieras son privadas, con RLS y sin privilegios para anon/authenticated.

La tarifa usada en el ejemplo es exclusivamente de prueba. En producción se utiliza la regla verificada del vendedor. No se inventan retenciones fiscales adicionales ni tasas ISR/IVA sobre los ingresos del comercio; la cifra conciliada de MP registra sus cargos agregados y el impuesto de la tarifa cotizada se identifica como estimación.

## Validación

Pruebas de centavos y del ejemplo autorizado; efectivo y compensación; límites para cupones que no permiten cobrar electrónicamente; ciclo de webhook firmado con proveedor simulado → confirmación → recogida → conciliación → registro de transferencia → reversión; repetición de eventos con discrepancia; permisos, filtros, paginación, lotes atómicos y cobros en efectivo. No son cargos ni transferencias reales.
