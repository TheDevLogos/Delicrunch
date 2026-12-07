# Pedidos, comunicación y promociones

- Un pago electrónico pendiente no autoriza preparar ni entregar. La confirmación llega desde el pago validado; en efectivo, la reserva queda confirmada con el cobro pendiente al recoger.
- Cliente, comercio y Administración reciben los cambios de estado en su bandeja. Push usa una cola persistente con reintentos y depende del permiso y dispositivo del destinatario.
- El comercio puede proponer una hora, el cliente acepta la versión vigente y se actualizan recogida y recordatorios. Ambos pueden escribir mensajes del pedido; después de 72 horas de atención la conversación es de lectura.
- La recogida exige código privado y pago verificado. Activa la invitación a reseñar y acredita XP una vez. Archivar deslizando tras 72 horas oculta el pedido del comercio, conserva ventas, mensajes y reseñas, y permite restaurarlo.

## Cupones y financiación

Consultar cupones o la pre-reserva no los consume. Se validan propietario, categoría, importe, cantidad y vigencia. Los no aplicables permanecen disponibles. Cancelar o vencer un pago pendiente restaura el cupón cuando siga vigente.

Los cupones de Administración conservan el ingreso pactado del comercio, calculado sobre el precio de rescate antes del cupón. Se registra el gasto promocional y el saldo pendiente al comercio. En Split, la promoción primero reduce la comisión de Administración; si no alcanza, el resto requiere una compensación externa, visible como pendiente. No es una transferencia automática ni se considera recibida antes de registrarla. Sin Split habilitado, el cupón financiado se usa al recoger.

## Deli comparte

Cada cliente tiene un código propio para compartir por WhatsApp. Un invitado debe registrarlo antes de cualquier pedido; no puede cambiarlo ni recomendarse a sí mismo. Al completarse el primer rescate recogido y pagado de tres clientes distintos, quien invita obtiene una sola recompensa de $50, válida diez días desde su emisión, con compra mínima de $50 y sin acumular otros cupones. No se otorga dinero por registrar cuentas o crear pedidos pendientes.

Las liquidaciones del panel administrativo son registros de pagos externos ya realizados. El sistema bloquea duplicados y sobrepagos; no envía dinero desde ese formulario.
