# Comercio — 1.3.1

## Integrado
- Perfil y panel del comercio enlazan a cuenta de cobro OAuth, tarjetas de compra y preferencias de avisos. El receptor de las ventas es la cuenta Mercado Pago vinculada; una tarjeta guardada no es una cuenta de depósitos. OAuth está configurado; no hay vendedores vinculados ni Split activado todavía.
- Resumen compartido en Inicio/Pedidos: día, semana calendario desde lunes y mes calendario, en America/Chihuahua. Filtros por efectivo/Mercado Pago, cobrado y entregado, neto registrado, retenciones, pagado pendiente de entrega, pedidos activos y detalle diario. Solo consulta el comercio autorizado. Se conservan los filtros durante la actualización.
- Imágenes de productos se suben desde el buffer multipart a Supabase Storage, con nombres únicos, MIME verificado mediante firma JPEG/PNG/WebP y URL HTTPS persistente. Corrección tanto al crear como al editar. Android y web envían el archivo correctamente.
- Bandeja transaccional avisa al crear un pedido y al cambiar su estado. Un pedido electrónico pendiente se identifica como no pagado.
- Recordatorios 20/10/5 minutos antes de la recogida elegida por el cliente: comprador y comercio, bandeja + push si sus preferencias/dispositivo lo permiten. Programación en base de datos y recuperación periódica. Se cancelan al cancelar/entregar o reprogramar. Se retiran los recordatorios locales anteriores para evitar duplicados. No se envían códigos de recogida por push.
- Botón de prueba de notificaciones al propio dispositivo; solo para el usuario autenticado, con push activado y dispositivo registrado. Límite de una prueba por minuto. Un token inválido se desactiva y no se reporta como entrega aceptada.

## Pruebas
- 68 pruebas automatizadas aprobadas, incluyendo cálculos reales de Postgres, aislamiento de comercio, tipos de pago, recordatorios sin duplicados y cancelación desde trigger.
- Exportación Android/iOS/web exitosa.
- Prueba real en servicio desplegado: usuario técnico 50, comercio 13 inactivo, pack 76. Creación con PNG de 750201 bytes: HTTP 200 y SHA-256 igual al original; edición con PNG de 959009 bytes: HTTP 200, URL distinta y SHA-256 igual al original. Listado privado correcto; pack desactivado al finalizar. No hubo pedidos ni cobros.
- Reportes reales day/week/month respondieron con cero ventas, como corresponde a la cuenta técnica. Cuenta comercial devuelve merchant=true y configured=true.
- Migración 20/10/5 aplicada y verificada. No se observaron errores del procesador de avisos tras desplegar.

## Límites pendientes
- La recepción visual/sonora de push en un teléfono debe probarse después de instalar la nueva app. El proveedor puede aceptar un mensaje sin garantizar que el sistema operativo lo muestre.
- Render Free suspende el servidor después de 15 minutos sin tráfico. Los avisos quedan guardados, pero su envío puntual requiere ejecución continua. Se solicitó autorización específica para el plan de US$7/mes; no se cambia el plan sin respuesta.
- Split 82%/18% y tarjetas guardadas necesitan todavía autorizar un vendedor, verificar la tarifa aplicable y completar el pago de prueba. No se declara esa integración validada.
