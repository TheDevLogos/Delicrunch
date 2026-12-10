# Auditoría de publicación de Stripe Connect

Revisión local: 10 de diciembre de 2026.

## Hallazgos concretos y correcciones

1. Documentación histórica y script de diagnóstico contenían claves/tokens del procesador anterior. Se sustituyeron por marcadores sin valor operativo. La eliminación del contenido actual no revoca claves ni elimina copias del historial Git: revisar y revocar credenciales antiguas en el proveedor antes de considerar cerrado ese riesgo.
2. Había diez archivos de logs versionados. Se retiraron del árbol propuesto y se añadieron exclusiones para registros, PID, certificados privados, almacenes de claves y volcados.
3. El perfil mostraba el correo directamente. Ahora abre el contacto del aviso legal usando la URL legal existente.
4. La documentación de landing repetía un domicilio particular. Se retiró. Las pruebas de privacidad verifican la presencia de un responsable y canal de contacto sin duplicar datos personales en fixtures.
5. El JavaScript de solicitudes de eliminación repetía el destinatario. Ahora obtiene el enlace de correo del aviso mostrado, manteniendo al aviso como fuente del contacto.
6. Las copias raíz, frontend y landing de los avisos estaban desincronizadas. Se actualizaron a Stripe; las rutas de recursos se adaptaron a cada destino. El correo y teléfono autorizados permanecen en documentos legales.

## Verificación realizada

- scripts/audit-publication.py: 594 archivos comprobados, cero hallazgos con los patrones implementados.
- Se revisaron cadenas de conexión detectadas; las restantes son ejemplos con contraseñas de marcador.
- Landing: 6/6 pruebas aprobadas tras la actualización.
- git diff --check: sin errores.
- Backend: la última ejecución de la integración fue 112/112; la limpieza de esta revisión afecta documentación, landing, perfil y registros, no el procesamiento de pagos.

El escáner es un control acotado por patrones, no una garantía de ausencia de toda información sensible. No se imprime el valor de las credenciales encontradas. No se reescribe el historial ni se revocan credenciales automáticamente.

## Publicación y siguientes etapas

Publicar primero en la rama de integración para revisar el diff. No sobrescribir main ni desplegar sobre una base antigua sin comparar con el main vigente. El despliegue de Stripe y su validación siguen pendientes; consultar PLAN_CIERRE_STRIPE_CONNECT.md. El destino TEST existe, pero no se ha confirmado una entrega firmada contra el receptor nuevo. Mantener cobros desactivados hasta cerrar esas condiciones.

## Resultado de publicación

La revisión automática aceptó el árbol saneado y la rama de integración está publicada en el PR #17. Se retiraron también las instrucciones operativas antiguas y el diagnóstico del procesador retirado. Se verificaron los hashes de los archivos de dependencias y se corrigieron las diferencias detectadas durante la transferencia. El PR permanece en borrador; no se ha desplegado ni activado el cobro en producción.
