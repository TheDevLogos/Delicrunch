# DeliCrunch 1.4.0 — inicio y administración

## Inicio móvil e identidad
- Video suministrado integrado en el paquete de Android/iOS, sin descarga de red. Versión optimizada 720×1280 a 30 fps, H.264/AAC, 6.000 segundos de video y audio. Se verificó que la pista tiene sonido.
- Se reproduce con mute desactivado y volumen del reproductor a 1. El volumen físico y las restricciones del sistema operativo siguen aplicándose.
- Cada arranque y retorno desde segundo plano reproduce la introducción; una sesión guardada no la omite. La primera navegación comienza al terminar. Los retornos posteriores conservan la sesión y la navegación. Hay salida de emergencia ante error del reproductor para no bloquear la app.
- El logotipo adjunto se usa sin redibujarlo en las cabeceras compartidas. La barra inferior incorpora el inset real del sistema y separación adicional para evitar los controles Android.

## Administración
- Pedidos/comisiones: historial paginado, día/semana calendario desde lunes/mes/todo, comercio, estado y búsqueda. Zona America/Chihuahua. Resúmenes globales y por comercio.
- Comisión recibida: `checkout_sessions.platform_fee` de pagos Split verificados, en fecha de aprobación. Se distingue de retenciones brutas y ventas cobradas/entregadas. No se inventan comisiones sobre reservas pendientes o efectivo no retenido.
- Reseñas: se conserva la respuesta pública y se añade aviso privado al propietario del comercio de la reseña, con bandeja y push según preferencias. El cliente no puede elegir otro destinatario.
- Campañas: promociones para quienes aceptaron publicidad; avisos de servicio por separado. El historial lee los estados reales de la cola de notificaciones, incluido Firebase. Aceptación del proveedor no equivale a lectura en el teléfono.
- Packs sin reservas: revisión 20 minutos después de publicar; publicación activa, stock positivo y comercio activo; no existe reserva vigente desde su publicación. Un aviso por publicación, con precio y descuento, solo a compradores que aceptan promociones. Pausa global desde Administración. Una republicación inicia un ciclo nuevo. No se anuncian retroactivamente listados antiguos al instalar la función.
- Las alertas de productos abren su ficha desde la bandeja.

## Validación
- 76 pruebas automatizadas aprobadas: permisos, comisiones/fechas/filtros, destinatario de reseña, opt-in, publicaciones reclamadas/recientes, repetición, pausa/republicación y envío FCM/canales/tokens inválidos, además de los ciclos de pedidos e imágenes existentes.
- Exportaciones Android/iOS/web exitosas. MP4 de 6 segundos, audio y logotipo incluidos en los assets nativos.
- Falta confirmar reproducción, sonido, separación inferior y recepción de push en el dispositivo físico después de instalar el AAB.

## Condiciones operativas
Se mantiene Render Free, como indicó el usuario. Si se suspende, las promociones y recordatorios pueden procesarse tarde al reanudarse. No se contrató ejecución continua ni se hicieron campañas manuales de prueba a usuarios reales.
La autorización de vendedores, tarifa comprobada y pago de prueba de Split siguen pendientes; el reparto permanece desactivado. El formulario de pago sin guardar tarjeta sigue disponible y el permiso para almacenar tarjetas en Mercado Pago aún necesita validación.
