# DeliCrunch · sitio público y PWA

Landing independiente de la aplicación Expo. Conserva la app en https://delicrunch.vercel.app y contiene acceso a clientes y comercios, explicación de DeliPacks, animación original de seis segundos, ilustración de la mascota, preguntas, condiciones y privacidad con solicitud de eliminación de cuenta.

## Vercel

Importar **TheDevLogos/Delicrunch**, rama `main`, en el equipo `thedevlogos-projects`.

- Nombre sugerido: `delicrunch-rescata`.
- Root Directory: **Landing** (no Frontend).
- Framework: Other.
- Build Command: `npm run build`.
- Output Directory: `dist`.
- No requiere variables privadas, tokens ni credenciales.
- `vercel.json` incluye cabeceras de seguridad, manifest y alias de páginas legales.
- Para lectura pública, comprobar que Production Deployment Protection permite acceso sin iniciar sesión en Vercel.

## Comprobaciones

`npm test` comprueba archivos y anclas, iconos PWA, alcance del service worker, canal de eliminación y movimiento reducido. `npm run build` copia los archivos a `dist`. Se usa JavaScript nativo y CSS adaptable; no hay dependencias externas ni descargas de fuentes.

La PWA instala **el sitio informativo**, no sustituye la aplicación de pedidos. El service worker no intercepta pagos, peticiones de otros dominios ni rangos de video. El formulario de eliminación prepara un correo; el visitante debe enviarlo y soporte debe verificar y tramitar la solicitud. No hay una eliminación automática ni un formulario que simule un envío.

Los ejemplos están identificados como ilustrativos. Las funciones de pago y Split se presentan sujetas a habilitación, sin afirmar que estén operativas en producción.

## Identidad y contenidos

Logotipo, mascota y video suministrados por el titular. Ilustración adicional creada para esta landing (mascota recogiendo una bolsa en una panadería local). Se conserva el original de marca. Las animaciones de la mascota, trazos y entradas se implementan con CSS/IntersectionObserver y respetan `prefers-reduced-motion`. El audio del clip requiere pulsar reproducir.

Responsable y domicilio publicados según autorización: Alonso Villalobos Lara / TheDevLogos, Calle Circuito Valle de Acatlán, Colinas del Valle, Delicias, Chihuahua, México. Contacto vigente: alonsovl.logos@gmail.com.

## Comunicación y contacto comercial

Productos del día, DeliPacks con contenido identificado (platillo concreto o conjunto) y ahorro de hasta 65% en packs seleccionados. Los ejemplos de tacos y pan son ilustrativos. La landing no muestra porcentajes de condiciones comerciales: las solicitudes se preparan para WhatsApp +52 639 177 3234 y el visitante decide enviarlas. El formulario no tiene backend ni guarda sus datos. El aviso de privacidad explica ese contacto voluntario.
