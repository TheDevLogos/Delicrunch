# DeliCrunch 1.8.0 · Comunidad, apariencia y GPS

- Tarjeta de referidos compacta: mantiene código, barra, botón y condiciones breves, sin el párrafo extenso.
- Insignias con fichas visuales por categoría y clase, disponibles también si están bloqueadas; muestran la misión, estado y progreso.
- Ranking de clientes registrados reales, incluidos quienes todavía no tienen XP o perfil extendido. Los puntos se consultan en el registro del servidor y los pedidos no pagados/recogidos no aportan al ranking. Empates resueltos por fecha de alta e ID, iguales en la lista y en la posición personal. Paginación de 20 permite acceder a todos.
- Limpieza: se excluyen cuentas reconocibles de QA; se guardan en auditoría los XP sin respaldo antes de restablecerlos. No se borran compras, cupones, cuentas ni puntos respaldados.
- El interruptor de tema oscuro aplica una paleta persistente en el dispositivo, navegación, superficies, textos y controles. Los componentes compartidos mantienen su layout y referencias; valores animados nativos conservan su instancia.
- Descubre permite actualizar GPS junto al saludo y en el bloque de ubicación. Si el cliente ya aceptó las ofertas cercanas y promociones, la misma muestra GPS, precisión y hora se sincronizan con el servicio de avisos. No se activa el consentimiento sin elección del usuario.
- 30 plantillas de avatar con la mascota original y distintivos: cinco para Comida, Bebidas, Cocina, Animales, Eco y Diversión. Se conservan los IDs anteriores. El selector tiene altura controlada, cuadrícula desplazable y confirmación fija dentro del área segura; se restaura la selección al abrir. El backend guarda y devuelve avatar_icon_id. Elegir una foto desactiva el avatar; elegir un avatar conserva la foto previa como respaldo.
- La consulta automática de bandeja sigue cada 15 segundos sin mostrar la animación de pull-to-refresh. La recarga manual y la carga de páginas conservan su indicador.

Verificación: pruebas del ranking, auditoría, permisos y persistencia del avatar; pruebas de tokens de tema y plantillas; suite de regresión y exportación Android/iOS/web. La recepción push y el aspecto en un dispositivo físico necesitan la instalación de la nueva versión.
