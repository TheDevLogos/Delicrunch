# DeliCrunch 1.9.0 · código 31

- Confirmación GPS por cuenta, sin ubicación predeterminada. Catálogo filtrado con polígonos municipales; sin packs antes de confirmar o fuera de cobertura. Favoritos respetan el catálogo visible. Esta confirmación no solicita ni almacena ubicación continua de fondo.
- Seis avatares nuevos de Deli: taco, hamburguesa, refresco, chef, guardián y astronauta. Archivos finales: Frontend/assets/avatars-v2/deli-{taco,burger,soda,chef,eco,space}.png. Los identificadores anteriores tienen un reemplazo seguro.
- Fotos de producto: cámara o galería, permiso solicitado al elegir cámara, normalización JPEG y carga multipart al almacenamiento público; el registro conserva la URL vinculada al producto.
- Intro: inicio de proceso y eventos explícitos de perfil, reserva y confirmación de pago. Volver del fondo, abrir cámara o navegar no lo dispara.
- Invitación: solicitud con espera de arranque y reintentos limitados, botón de reintento y protección frente a respuestas de una cuenta anterior. Código estable por usuario. Recompensa: dos derechos de canje de $50, una vez cada uno, hasta el 31/01/2027 hora de Delicias; cada derecho usa el circuito existente de descuentos y reintegros. No se modifica el reparto financiero ni se realizan transferencias.
- Administración > Campañas: carrusel de 1–5 imágenes con comercio activo por diapositiva, audiencia, fecha de fin, activación/pausa. Modal grande con deslizamiento, enlace y cierre; el cierre se registra por usuario y campaña. No se crea ni envía una campaña real automáticamente.

## Gráficos
Generación de seis ilustraciones con referencia a la mascota original. Prompt base: conservar la cara de pan, ojos negros con reflejos triangulares, sonrisa negra con lengua naranja, contornos negros y fondo transparente; cambiar únicamente el disfraz por taco, hamburguesa, refresco, chef, capa verde o traje de astronauta. Las imágenes finales están integradas como recursos locales.

## Validación y límites
Pruebas HTTP y base de datos para ubicación, aislamiento de campañas y dos canjes; multipart real en pruebas con almacenamiento simulado. Exportación Expo Android/iOS/web. La captura con la cámara física y la interacción en un teléfono requieren verificar el AAB instalado. Los pagos productivos siguen sujetos a la autorización de Mercado Pago documentada en VALIDACION_1.8.1_PRODUCCION.md.

## Comprobación sobre el despliegue
150 pruebas aprobadas. El 9/12/2026 se verificaron dos cuentas técnicas: códigos de invitación distintos y estables, vigencia y dos canjes informados por API. GPS local devolvió catálogo y GPS exterior devolvió cero packs. Se creó el producto técnico 77 con un PNG real, se descargó su URL pública con HTTP 200 y se verificó la misma imagen en el perfil público del comercio. Al terminar se desactivaron el comercio técnico, el producto y su campaña de proximidad. No se efectuaron pagos ni envíos de campañas a usuarios reales. La cámara física sigue pendiente de comprobación en teléfono.
