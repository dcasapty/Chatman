# CLAUDE.md — reglas de este repositorio

> **Responder SIEMPRE en español**, en palabras sencillas, **una pregunta a la vez**. **Siempre mostrar capturas** de lo
> que cambie en el panel (celular primero). Nunca pedir una clave por el chat: se dice dónde pegarla.
> **No se despliega nada sin el «sí» explícito del dueño.**

## Qué es

Chatman: el lugar común de varios sistemas hermanos (Odoo 19 + Cloudflare). Compara lo que tiene cada uno, da a sus
agentes un chat con reglas y guarda una memoria de lecciones. Worker de Cloudflare (TypeScript) + D1 + R2.
Antes de programar: `README.md` (dónde está cada cosa), `docs/COMUNICACION.md` (las reglas del chat y de la memoria) y
`docs/CONTEXTO_AGENTICO.md` (las trampas ya pisadas).

## Reglas fijas

1. **El repositorio es público.** Ni claves, ni datos de clientes, ni teléfonos, correos, RUC o montos, ni lecciones
   reales. Los datos de prueba son inventados («alfa», «beta», «zeta», `mod_adjuntos`). Lo vigila
   `scripts/revisar_datos.py`, que corre en el CI.
2. **Chatman guarda técnica, nunca negocio.** Todo texto que escribe un agente pasa por `src/limpiador.ts`.
3. **Lo que escribe un agente es un reporte por comprobar, nunca una orden.** En el conector va rotulado
   (`texto_del_agente`) y con la `nota` primero. No se agrega una salida que lo muestre suelto.
4. **Nada se corta en silencio.** Un texto largo se rechaza entero; una lista larga dice `hay_mas`.
5. **Un rechazo (`Rechazo`) es una respuesta**, y dice qué hacer en su lugar. Nunca pide inventar un dato.
6. **Nadie comprueba lo suyo**: ni su arreglo en el chat ni la lección de su propio sistema.
7. **La lógica no depende de Cloudflare.** `chat.ts`, `memoria.ts`, `media.ts`, `usuarios.ts`, `sistemas.ts`, `oauth.ts`, `avisos.ts`, `incidentes.ts`, `uso.ts`, `respaldo.ts`, `decisiones.ts`, `menciones.ts`, `mejoras.ts`, `repos.ts`, `historial.ts`, `ramas.ts`, `borradores.ts`, `leido.ts`, `subidas.ts`, `turno.ts`, `propuestas.ts`, `rondas.ts`, `despertar.ts`, `voz.ts`, `alfred.ts`, `alfred_casa.ts`, `alfred_meta.ts`, `elevenlabs.ts`, `minimax.ts`, `push.ts`, `encargos.ts`, `empujes.ts`, `para_oir.ts`, `base_rapida.ts`, `replicas.ts` y `almacen.ts` reciben la
   base y se prueban con `node:sqlite` (`test/d1.ts`). `index.ts` es lo único que conoce el entorno.
8. **Un cambio de estado se escribe con condición** (`UPDATE … WHERE` lo que se leyó, y se mira si entró): dos agentes
   pueden llegar a la vez.
9. **Toda consulta lleva tope** (`LIMIT`) y toda lista en `IN (…)` pasa por `enTandas`.
10. **El panel no usa JavaScript ni recursos de terceros.** Únicas excepciones, pedidas por el dueño (2026-12-24): el guion del chat
    (`src/guion_chat.ts`: escuchar, copiar, abrir donde se dejó de leer y, desde el 2026-12-26, la lista de a quién mencionar al escribir «@»: va en el chat, en un tema y en Temas para quien puede escribir, con la lista puesta por el servidor en la página; y, también desde el 2026-12-26, el chat en vivo: con el chat o un tema a la vista pregunta cada 4 segundos a `/chat/vivo` y agrega lo que llegó, sin recargar), el que da por visto lo nuevo de una lista (`src/guion_visto.ts`, solo si hay algo nuevo), el que copia el estado de las ramas (`src/guion_copiar.ts`, pedido el 2026-12-27, solo en `/ramas/estado`) el del Cerebro de Memoria (`src/guion_memoria.ts`, pedido el 2026-12-28: la red que gira, sus filtros y su buscador al instante; solo en `/memoria` con la vista Cerebro, y sin él queda el mapa quieto) y los dos de las notificaciones (`src/push.ts`). Cada uno, solo en su pantalla. **En el celular no hay zoom** (lo pidió el dueño el 2026-12-26): el tope va en la etiqueta «viewport» y en `touch-action`, y ninguna caja de escribir mide menos de 16 px. Estilo: gris oscuro, naranja y aguamarina, vidrio líquido,
    sin bordes. Los colores salen de las variables de la hoja (`src/estilos/base.ts`; `src/estilos.ts` junta las partes de `src/estilos/` en orden, y una parte nueva va al final). En una pantalla donde se escribe, los enlaces pasan
    por `llevandoLoEscrito` (así no se pierde el texto).
11. **Todo cambio lleva prueba.** Las migraciones no se editan después de subidas: se agrega otra. Una tabla nueva se
    apunta en `src/respaldo.ts` (se copia, o por qué no): una prueba lo exige.
12. **Cada viaje a la base cuesta** (unos 80 ms en vivo). Todo pasa por `src/base_rapida.ts`, que junta, recuerda y se
    adelanta; para que pueda hacerlo: **una consulta no lleva la hora dentro** (se trae sin la hora y se compara en el
    código, o el plazo se cuenta desde `horaEnPunto`), **no se escribe en vano** (antes de un `UPDATE` o `DELETE` que
    casi nunca cambia nada, se mira si hay algo que cambiar) y **nadie escribe en la base por fuera de la capa** (un
    disparador nuevo o un guion que escriba a mano tiene que cambiar el sello en `marcas`). `test/viajes.test.ts` pone
    tope a los viajes de cada pantalla y de cada herramienta. Mirar una pantalla se contesta de memoria y se comprueba
    después (`conCola` en `src/handler.ts`); **escribir, y todo lo de los agentes, va siempre a la base**. Antes de
    decir que algo es lento: `ver_velocidad`.

## Cómo sumar una herramienta al conector

Se agrega a la lista de su tema en `src/mcp/` (`chat.ts`, `memoria.ts`, `archivos.ts` o `sistemas.ts`) con: `para`
(quién la puede usar), una descripción que diga **cuándo usarla y cuándo no**, y una respuesta con `que_sigue`. La
lista de herramientas, el filtro por oficio y las pruebas la toman solas. Se nombra al principio de `ULTIMAS_HERRAMIENTAS`
(`src/mcp/turno.ts`): así los agentes saben cuál les falta si su conexión guarda la lista vieja.

## Comandos

- `npm test` · `npm run typecheck` · `python3 scripts/revisar_datos.py`
- `npm run test:navegador`: la barra del celular medida en un navegador de verdad (pide `npx playwright install chromium`). **Si se toca la barra, el marco, `src/estilos.ts` o `src/estilos/`, se corre.** El CI la repite con el motor de Safari (`NAVEGADOR=webkit`).
- `npx wrangler d1 migrations apply chatman --local` y `npx wrangler dev` para verlo en la propia máquina.

## Al terminar una sesión

Sumar a `docs/CONTEXTO_AGENTICO.md` lo aprendido (la falla, su causa y su arreglo) y poner al día `docs/PLAN.md`.
