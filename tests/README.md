# Pruebas de diseño adaptable e impresión — David

La integración posterior del endpoint de avisos, sus pruebas HTTP con SQL real y las dependencias
para revisar la consola se documentan en [avisos-api.md](avisos-api.md).

## Resultado registrado

Base probada: `250409f2ea1ec385a2533222028dbde2b2a54db9` de `main`.
Ejecución del 2 de diciembre de 2026 por la noche (el JSON conserva la hora UTC).
Navegador: Google Chrome 158 en Windows. Aplicación con `MODO_MOCK = true`, servida por HTTP mediante Live Server.

| Comprobación | Resultado |
| --- | --- |
| Nueve páginas a 375, 768 y 1440 píxeles CSS, en claro y oscuro | 54/54 correctas |
| Editores de avisos y administración, diálogos de entrega y reclamación, mismos tamaños y temas | 24/24 correctas |
| CSS de impresión del cartel y catálogo, en ambos temas | 4/4 correctas |
| Vista previa real del catálogo en Chrome | 6 páginas; contenido legible, sin recortes visibles |
| Vista previa real del cartel normal en Chrome | 1 página |
| Vista previa real del cartel con foto y descripción de 1,000 caracteres | 1 página |

La tabla de administración mantiene desplazamiento horizontal dentro de su contenedor en los tamaños pequeños. No desborda la página.

Las comprobaciones de pantalla miden el ancho del documento y la posición de controles y títulos, esperan el contenido dinámico y detectan mensajes de error visibles. Se usan páginas reales cargadas en iframes; no se reemplaza su HTML ni sus peticiones de datos.

`chrome-inicial.json` es la evidencia original, sin reescribirla después de la ejecución. Su campo `viewport` registra 375, 768 y 1440 píxeles. En esta primera versión del registro, `ancho` representa el espacio disponible después de la barra vertical (por ejemplo, 360 para un viewport de 375). El ejecutor actual separa `ancho` y `anchoDisponible` para evitar esa confusión.

## Evidencias

- [Resultados originales de Chrome](chrome-inicial.json).
- [Catálogo impreso](catalogo-chrome.pdf).
- [Cartel normal](cartel-chrome.pdf).
- [Cartel con fotografía y texto extenso](cartel-extenso-chrome.pdf).

Los PDF se generaron desde la vista previa real de Chrome, con los márgenes de `@page`, destino Guardar como PDF, encabezados y pies del navegador desactivados y gráficos en segundo plano activados. No se envió nada a una impresora física.

## Repetir las pruebas

1. Iniciar un servidor HTTP en la raíz del repositorio. Por ejemplo, abrir `index.html` con Live Server de VS Code o ejecutar `python -m http.server 8000 --bind 127.0.0.1` desde una terminal propia.
2. Abrir `/tests/visual.html` en Chrome, con zoom del navegador al 100 %.
3. Mantener `MODO_MOCK = true`. Usar una pestaña dedicada y no operar simultáneamente otras pestañas de este origen: el ensayo usa los datos y cuentas demo del proyecto.
4. Pulsar **Ejecutar pruebas** y esperar el resumen. Descargar el JSON para conservar el resultado nuevo.
5. Usar **Ver página** para la inspección visual de un caso concreto. El ancho elegido es el del iframe en píxeles CSS.
6. Elegir Catálogo, Cartel o Cartel con foto y texto máximo y pulsar **Abrir página para Ctrl+P**. Revisar su vista previa y cerrar las pestañas al terminar.

La matriz automática guarda y restaura sessionStorage y localStorage al finalizar. No confirma reclamaciones, entregas ni eliminaciones y no envía formularios. Los controles de revisión manual y de impresión sí dejan una sesión demo en la pestaña de pruebas para poder cargar las páginas protegidas; usar **Salir** al terminar. El ejecutor rechaza el modo de servidor real.

La transformación temporal de `@media print` sólo comprueba el CSS dentro del iframe; la paginación física se revisó por separado en los PDF anteriores. El botón de impresión permite regenerar esas evidencias.

## Alcance y pendientes de integración

- Firefox fue excluido por indicación del equipo para esta entrega, que se demostrará en Chrome.
- La revisión completa de consola quedó pendiente: el control del navegador se interrumpió al no poder verificar la URL activa con suficiente confianza. Los 78 resultados no significan que la consola esté certificada sin errores ni advertencias.
- La corrección del flujo reclamar → entregar/rechazar de Carlos y César todavía no forma parte de la base probada. Repetir resultados y administración cuando se integre; se prueban aquí sus interfaces actuales, sin validar la transición completa.
- El SQL de César todavía no está en esta base. Su revisión se realizará cuando esté disponible.
- Estas evidencias corresponden al frontend con datos simulados; no validan MySQL, sesiones del servidor, subida real de archivos ni la seguridad del backend.
- La matriz y las evidencias son material de desarrollo. Al preparar el ZIP de la aplicación para el profesor, excluir `tests/` salvo que se quiera entregar también la documentación de pruebas.

Este cambio incorpora el ejecutor y las evidencias. No modifica la lógica de reclamaciones, los datos JSON del producto ni las hojas de estilo de la aplicación.
