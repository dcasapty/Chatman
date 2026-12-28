# Plan de rendimiento: auditoría por áreas y fases (2026-12-27)

Lo pidió la persona dueña: velocidad, que aguante crecer, código más cómodo de mantener y navegar sin fricción. Aquí va lo
medido, la nota de cada área y el orden de trabajo. **Nada de esta lista es opinión: cada renglón tiene su medida.**

## Cómo se midió

- **En vivo** (`ver_velocidad`, del 2026-12-24 al 27, unas 11.000 visitas): lo que tardó el servidor en cada pantalla y, con el faro de cada
  página, cuánto pasó hasta que el teléfono la tuvo acomodada.
- **En un navegador de verdad**, celular de 390 con el procesador frenado cuatro veces (un teléfono de gama media), por
  los dos caminos de la hoja (Chromium y el del iPhone), 25 pantallas con los datos de prueba. La regla quedó guardada:
  `MEDIR=1 npx vitest run --config vitest.navegador.config.ts test/navegador/medir.navegador.ts`.
- **Viajes a la base**, contados como en `test/viajes.test.ts`.

## La nota de cada área

| Área | Cómo está | Lo peor que se midió | Fase |
|---|---|---|---|
| **Velocidad del servidor** | Buena en las pestañas: Inicio y Chat salen en ~150 ms de memoria y ~225 ms de la base | Un tema por dentro 445 a 466 ms; Versiones 387 a 405 ms; enviar un mensaje 762 ms (pocas muestras) | 2 |
| **Lo que ve el teléfono** | ~400 ms del toque a la página acomodada (Inicio y Chat) | Un tema por dentro, 452 ms | 2 y 3 |
| **Escalabilidad** | La capa de la base junta, recuerda y se adelanta | Cada pantalla pedía DOS veces las mismas lecturas cuando el proceso ya sabía de una novedad. **Arreglado** | 1 |
| **Animaciones** | Solo `transform` y `opacity`; quien pide menos movimiento no recibe ninguna (comprobado) | Inicio corría 46 animaciones al abrir; 42 eran barras que quedan tres pantallas y media abajo. **Arreglado** | 1 |
| **Deslizar** | 60 cuadros por segundo en todas las pantallas | La barra que se achica cuesta 4 a 7 ms de cada cuadro de 16 (con el procesador frenado) en Inicio y Comparar | 4 |
| **Botones** | 21 de 25 pantallas sin nada por debajo de 44 | El título del tema en el chat (37), «Citar» (38), las cifras de Inicio (39), «Pedírselo a alguien» (36). **Arreglado**. Quedan las filas del mapa (32) | 1 y 5 |
| **Peso** | La hoja pesa 116 KB (30 comprimida) y se guarda para siempre en el teléfono | Inicio: 1.221 piezas y 5,3 pantallas; en el iPhone 2.282, por la copia que dibuja el agua de la barra | 4 |
| **Navegar entre páginas** | La cápsula viaja de una pestaña a otra; las cinco pestañas quedan listas en memoria | Cada toque sigue siendo una página entera; volver atrás la pide de nuevo | 3 |
| **Accesibilidad** | 0 campos sin rótulo, 0 imágenes sin texto, 0 pantallas más anchas que el teléfono (a 390 y a 320), contraste sin fallas | Inicio no tiene título principal; Propuestas salta un nivel de título | 5 |
| **Mantenimiento** | La lógica se prueba sin Cloudflare; 913 pruebas y 101 de navegador | `src/estilos.ts` es un solo texto de 1.158 renglones donde una regla pisa a otra (`.de-tema` está escrita tres veces) | 6 |

**La causa de fondo de la velocidad** no está en el código: la base vive en el oeste de Norteamérica, el programa corre casi
siempre en el este y quien mira está en Panamá. Cada viaje a la base son unas 80 milésimas, y eso ya está exprimido (una
pantalla hace uno). Lo que queda es acercar la base (fase 2).

## Fase 1 · hecha en esta tanda

1. **La base ya no repite lecturas** (`src/base_rapida.ts`). Cuando el proceso ya sabía que algo cambió (pasa con el chat
   abierto, que pregunta cada 4 segundos), lo que la pantalla se adelantaba a pedir y lo que su código pedía un instante
   después salían en dos viajes con las mismas consultas. Ahora quien pide una lectura que ya va en camino espera a esa.
   **De 2 viajes a 1 en las 23 pantallas** (Temas, de 3 a 2), y la mitad de consultas a la base en esas visitas.
2. **Inicio no anima lo que no se ve.** En el celular las barras quedan fuera de la pantalla al abrir. El trabajo del
   teléfono en el primer segundo bajó **de 230 a 61 ms** (Chromium) y **de 456 a 148 ms** (camino del iPhone), con el
   procesador frenado. En pantalla ancha, donde sí se ven, siguen creciendo.
3. **Cuatro botones a 44**, sin mover nada de lugar (relleno con margen negativo).
4. **La regla de medir**, para que la próxima mejora empiece con números.

## Fases que siguen, por lo que rinden

| Fase | Qué | Qué se gana | Qué pide |
|---|---|---|---|
| **2. La base, cerca** (código listo, ver abajo) | Réplicas de lectura de D1 (Cloudflare pone una copia en el este; se lee con «sesiones») | Cada viaje de lectura bajaría de ~80 ms a una fracción; es lo único que mueve todas las pantallas a la vez | **El «sí» de la persona dueña**: se enciende en Cloudflare y cambia cómo lee la capa de la base. Con ensayo antes |
| 2b | Un tema por dentro y Versiones, a un viaje; enviar un mensaje sin esperas en fila | Las tres pantallas más lentas de hoy | Solo código y pruebas |
| **3. Navegar sin espera** | Pedir la página al apoyar el dedo, sin JavaScript (reglas de especulación; hoy solo Chrome y Android). Volver atrás al instante | El toque se siente inmediato | Volver atrás al instante pide dejar de mandar `no-store`: es una decisión de seguridad, se pregunta antes |
| **4. Inicio liviano** | Menos piezas en Inicio; que la copia del iPhone no doble la página entera; abaratar la barra que se achica | La pantalla más pesada y la más vista | Toca la barra: lleva `npm run test:navegador` y capturas en iPhone |
| **5. Dedo y lector de pantalla** (hecha, ver abajo) | Las filas del mapa a 44, título principal en Inicio, el salto de título de Propuestas | Lo que queda de botones y accesibilidad | Solo código y pruebas |
| **6. Código cómodo** (hecha, ver abajo) | Partir `src/estilos.ts` por pantalla (se sigue sirviendo una sola hoja) y quitar las reglas que se pisan | Cambiar una pantalla sin miedo a romper otra | Ni un píxel distinto: se comprueba con capturas antes y después |

## Reglas de este plan

- Antes de acelerar algo se mide; después se vuelve a medir con la misma regla y se anota aquí.
- Lo que toca la barra, el marco o la hoja corre `npm run test:navegador`.
- Lo que cambia producción (la base, las cabeceras de seguridad) no se hace sin el «sí» de la persona dueña.

## Fase 2 · el código está listo; falta encender las copias (2026-12-27)

- **Qué quedó hecho** (`src/replicas.ts`, `src/index.ts`): MIRAR una pantalla del panel lee dentro de una «sesión» de D1, que
  puede atenderse en la copia de la base más cercana. El navegador guarda la marca de lo último que leyó (galleta `marca`) y
  el proceso la suya: nadie lee algo más viejo que lo que ya vio. **Escribir, los agentes (`/mcp`), las fichas, las subidas,
  entrar y las tareas de cada hora siguen yendo a la base principal, sin sesión, igual que antes.** Quien acaba de escribir
  (galleta `recien`) también lee de la principal.
- **Mientras las copias no estén encendidas, nada cambia**: una sesión sin copias lee de la principal.
- **Cómo se enciende** (lo hace la persona dueña, un toque): Cloudflare › D1 › `chatman` › Settings › **Enable Read
  Replication**. No cuesta más (se cobra igual, por filas leídas) y se apaga en el mismo lugar; al apagar, las copias
  pueden tardar hasta un día en dejar de atender.
- **Cómo se comprueba**: `ver_velocidad` antes y después, mirando los milisegundos de `GET /`, `GET /chat` y `GET /chat/hilo`
  en modo «base». Si algo sale raro, el freno de mano es el valor `SIN_COPIAS` (con cualquier texto) en el programa.
- **Lo que hay que saber**: una copia puede ir unas milésimas detrás de la principal. Lo que escribió un agente hace un
  instante puede tardar ese poco en verse en el panel; el chat abierto vuelve a preguntar cada 4 segundos.

## Fase 6 · hecha: la hoja, en partes (2026-12-27)

`src/estilos.ts` ya no es un texto de 1.168 renglones: junta, en orden, las nueve partes de `src/estilos/` (`base`, `movil`,
`barra`, `compacto`, `pantallas`, `escritorio`, `mapa`, `chat` y `ultimas`); el lente y `SABE_DOBLAR` van en
`src/estilos/lente.ts`. La hoja que llega al teléfono quedó **idéntica letra por letra** (se guardó la de antes y se comparó con la
de después; la dirección con su sello no cambió). Regla: en CSS, a igual peso gana lo de después, así que **el orden no se cambia
y lo nuevo va al final de `ultimas.ts`**. Una prueba exige que ningún archivo de la carpeta se quede sin juntar. Quitar las reglas
que se pisan NO se hizo: eso sí cambia letras y pide capturas pantalla por pantalla.

## Fases 2b, 3 y 4 · medidas y dejadas a propósito (2026-12-27)

Se midieron antes de programarlas, y no rinden lo que arriesgan. Para que nadie las repita a ciegas:

- **2b, enviar un mensaje (762 ms en vivo).** El código ya está en su tope: 3 viajes al enviar y 1 al volver
  (`test/viajes.test.ts`). Lo que queda es la distancia a la base principal, y eso no lo arregla el código: lo arregla dónde vive
  la base (decisión de la persona dueña, con riesgo). Las copias de la fase 2 no ayudan aquí: escribir va siempre a la principal.
- **3, navegar sin espera.** Las reglas de especulación piden la página antes del toque. Dos frenos: no se pudo confirmar que el
  Safari del iPhone las tenga encendidas (el teléfono de la persona dueña es un iPhone), y abrir una pantalla tiene efectos (da por
  visto lo nuevo): pedirla sin que nadie la abra los dispararía. «Volver atrás al instante» pide quitar `no-store`, que es una
  decisión de seguridad. Queda como pregunta, no como tarea.
- **4, Inicio liviano.** Con `content-visibility:auto` en las tarjetas, abrir Inicio baja de ~59 a ~27 ms (Chromium) y de ~140 a
  ~65 ms (camino del iPhone), con el procesador frenado 4 veces: en un teléfono de verdad son unas 20 ms. A cambio, la copia del
  iPhone y la página dejan de medir lo mismo cuando se llega por un ancla (la página calcula 400 px por tarjeta que no dibujó y la
  copia no), y el reflejo de la barra se correría. Aquí no hay motor de Safari para comprobarlo. No se hizo.

Lo que SÍ mueve la aguja desde aquí es encender las copias de la fase 2 y medir con `ver_velocidad` antes y después.

## Fase 2 · el hueco de la revisión, cerrado (2026-12-28)

La revisión de otro agente encontró que la memoria del proceso también se llena sin sesión (agentes, formularios, tareas de
cada hora) y que de eso no quedaba marca. Ahora el proceso lo cuenta, y la siguiente visita que mira empieza en la principal;
quien acaba de escribir lee con sesión desde la principal y su marca incluye lo suyo (`src/replicas.ts`, `Proceso`). Sigue
saliendo apagado. Lo que falta para encender: el toque de la persona dueña en Cloudflare, y medir antes y después.

## Fase 5 · hecha: dedo y lector de pantalla (2026-12-28)

Medido antes y después en un navegador de verdad, a 390 y a 1280 de ancho: el alto de Inicio y de Propuestas no cambió ni
un píxel, y de las 239 cajas de Inicio solo cambiaron las 16 que tenían que crecer.

- **«Tu equipo» en Inicio**: la fila medía 48, pero el enlace de adentro (lo que recibe el toque) 32. Ahora 44.
- **«Trabajo terminado y por unir»** (el título que lleva a las ramas): de 19 de alto a 46, con relleno y margen negativo.
- **La lista escrita del mapa**: un nombre corto dejaba el enlace en 42 de ancho; ahora 44 como mínimo.
- **Inicio tiene título principal** («Inicio»), que no se ve ni ocupa lugar: es para quien usa lector de pantalla.
- **Propuestas ya no salta un nivel de título**: la pregunta es de nivel 2 en su pantalla (cuelga del título de la página) y de
  nivel 3 en Inicio (va dentro de su tarjeta). Se ve igual: todas las propiedades de estilo calculadas de la pregunta salieron idénticas antes y después.
- **La trampa**: en la copia que dibuja el agua de la barra del iPhone nada va suelto (`position:static`), así que un título
  oculto ocupaba ahí un renglón y la copia dejaba de calzar con la página. En la copia no se dibuja
  (`.reflejo-hoja h1.oculto`). Lo atrapó `test/navegador/barra.navegador.ts`.
- **Pruebas**: `test/navegador/rendimiento.navegador.ts` (los tres tamaños, el orden de los títulos y que el título de Inicio
  mida 1 por 1) y `test/sinergia.test.ts`.

**Lo que sigue midiendo menos de 44 en Inicio, medido y dejado** porque agrandarlo sí mueve cosas y pide capturas: los botones
chicos de cada negocio («puertas», 36 de alto, 10 botones), el nombre de cada negocio bajo su dibujo (40) y los enlaces dentro
del renglón «todo en calma» (16, son texto corrido). No se probó con el motor de Safari ni en un iPhone: aquí no hay.
