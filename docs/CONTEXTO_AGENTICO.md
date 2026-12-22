# Contexto agéntico de Chatman

Las trampas ya pisadas en este repositorio, con su causa y su arreglo. Se agrega al final; no se borra.

| Qué pasó | Por qué | Cómo quedó |
|---|---|---|
| Los formularios del panel daban 403 en un navegador real y las pruebas no lo veían | Con `Referrer-Policy: no-referrer` el navegador manda `Origin: null`; las pruebas mandaban el origen a mano | `Referrer-Policy: same-origin` y `vieneDelPanel()`. Los formularios se prueban enviándolos desde el navegador |
| La clave tecleada servía para fabricar una sesión | La misma clave firmaba las galletas, y una galleta se le entrega a cualquiera que visite la entrada con Google | Secreto aparte para firmar (`SECRETO_SESION`, 32+); la clave solo se compara |
| Dos agentes tomaban el mismo tema | Se leía el estado y después se escribía sin condición | El cambio lleva en su `WHERE` lo que se leyó, y se mira si entró |
| `UPDATE` sin `meta.changes` en las pruebas | La base de prueba (`node:sqlite`) no devuelve `meta` igual que D1 | Se usa `RETURNING id` y se mira si volvió una fila: vale en las dos |
| El limpiador borraba fechas y commits | Una fecha tiene forma de RUC; un commit, de llave; `20261221`, de teléfono | Se exentan fechas, hex presentado como commit o huella, y números sin forma de celular |
| El mismo error no se encontraba en otro sistema | La firma incluía el nombre de la base y el proceso (encabezado de Odoo) | La firma quita el encabezado de la línea antes de comparar |
| La búsqueda no hallaba un tema si una palabra estaba en el título y otra en un mensaje | Se exigían todas las palabras en el mismo texto | Cada palabra se busca en el título o en cualquier mensaje del tema |
| Un nombre con el signo `$` rompía la página de esa persona | `.replace()` con texto interpreta `$` | El reemplazo se hace con una función |
| El registro de un error se salía de la pantalla del celular | Un `<pre>` sin ajuste de línea ensancha toda la página | `.registro` ajusta la línea y la burbuja no puede crecer más que la pantalla |
| Una captura de página completa muestra la barra del celular a media página | La barra es fija; la captura la dibuja donde cae | Las capturas del celular se toman del tamaño de la pantalla, no de la página completa |
| Sumar un cliente pedía desplegar | Los sistemas vivían en una variable del Worker | Registro en la base (`src/sistemas.ts`); la variable solo siembra los de fábrica. `atender` lo lee una vez por petición (`alDia`) |
| Una dirección de salud escrita a mano puede apuntar a una red interna | Chatman la visita cada hora desde Cloudflare | `saludValida`: solo https, dominio público, sin puerto ni usuario; y la visita no sigue redirecciones |
| Tras aprobar una conexión, el navegador no volvía a la aplicación | La regla `form-action 'self'` también frena una redirección que sigue a un formulario y sale del sitio | Se responde con una página que avanza sola (`paginaDeVuelta`), no con un 303 |
| La pantalla de permiso no veía la sesión al llegar desde la aplicación | La galleta del panel es estricta: no viaja en una visita que empezó en otro sitio | Un paso propio (`paso=2`) y, si de verdad no hay sesión, el pedido se guarda diez minutos en `__Host-chatman_pedido` |
| Las opciones de agente salieron deformes | La clase `.opciones` ya existía para otro selector | Clases propias (`.elegir`, `.eleccion`). Antes de nombrar una clase, buscarla en `estilos.ts` |
| Un error del pedido no debe volver a una aplicación desconocida | Redirigir a una dirección sin comprobar es una puerta para engaños | En `autorizar` primero se comprueban la aplicación y su dirección; antes de eso solo se muestra una página |
