# Cómo se despliega Chatman

> **No se despliega sin el «sí» de quien administra.** Esto es la receta para cuando llegue.
> Las claves nunca se pegan en un chat ni en un archivo del repositorio: se escriben en la terminal cuando
> `wrangler` las pide, o en *Settings › Secrets* de GitHub.

## La forma normal: un botón

**Actions › «Desplegar Chatman» › Run workflow.** Los pasos, sin terminal, están en
[PASO_A_PASO.md](PASO_A_PASO.md). El flujo corre las pruebas, crea la base y el depósito si no existen, inventa el
secreto de las sesiones, aplica las migraciones, publica y comprueba que quedó bien y con las puertas cerradas.
Repetirlo es seguro: no duplica nada ni cambia lo que ya está.

**El sí vive en Chatman (desde el 2026-12-28).** Para publicar hay que escribir el **número de la propuesta** con el SÍ de
la persona dueña (el campo «propuesta» del botón). Antes de publicar, `scripts/comprobar_propuesta.mjs` entra al panel
con `CLAVE_PANEL`, lee `/propuestas/estado?id=N` y exige: estado «sí», negocio «chatman» y alcance «produccion». Sin eso no
publica. Un agente que pide el sí en su sesión lo apunta con `proponer_al_dueno` y `ya_me_lo_dijo: true`: queda SIN DECIDIR
y sin gastar cupo hasta que la persona dueña lo toque en el panel. Al terminar, `informar_resultado` con «bien» guarda el
**cambio** (el PR) y su **commit**: así se sabe qué se publicó y a qué volver.

**Emergencia: «volver».** La acción `volver` del mismo botón deja en vivo la versión ANTERIOR del programa
(`scripts/volver_atras.mjs`: `wrangler versions list` → `wrangler versions deploy <anterior>@100%`). No toca la base ni
los secretos, no pide propuesta ni espera el toque de nadie: lo decidió la persona dueña (etapa 3 de la auditoría).
Una migración ya aplicada no se deshace así: para eso está el punto de regreso de la base, abajo.
«Volver» tampoco espera a las pruebas del repositorio: si la principal está en rojo, igual corre (revisión de la etapa 3).

**Si Chatman está caído** la puerta del sí no puede leer la decisión y «desplegar» se frena a propósito: no hay un
atajo que publique sin el sí. El camino decidido es: primero «volver» (deja en vivo lo anterior, que sí contestaba);
con Chatman de pie otra vez, se pide el sí del arreglo en el panel y se publica como siempre. Un sí ya gastado
(informado «bien») no vuelve a abrir la puerta: cada publicación lleva su propuesta. La primera publicación después de
este cambio pasa con un aviso, porque la oficina en vivo todavía no tiene la ruta que lee la decisión; desde la
siguiente, la puerta ya está.

- `scripts/preparar_despliegue.mjs` decide qué falta y arma la configuración con el número real de la base. El de
  `wrangler.jsonc` se queda en ceros a propósito.
- `scripts/comprobar_en_vivo.mjs` mira la versión y que el panel, el conector y las fichas rechacen a quien no tiene llave.
- Si la publicación sale mal: el botón con la acción «volver», o en Cloudflare, *Workers & Pages › chatman › Deployments*, volver a la anterior.
- Si se dañó la base: la hora anterior al cambio queda en el resumen de la corrida. Se vuelve con
  `npx wrangler d1 time-travel restore chatman --timestamp=<esa hora>` (30 días de historia). **Eso borra lo escrito
  después de esa hora**: primero se pregunta.

Lo que sigue es la receta a mano, por si algún día hace falta.

## Lo que hay que tener

- La cuenta de Cloudflare con el plan de Workers de pago (el mismo que ya usan los sistemas).
- `npm ci` corrido en este repositorio.

## Pasos (una sola vez)

1. **Crear la base de datos.**

   ```bash
   npx wrangler d1 create chatman
   ```

   Copiar el `database_id` que devuelve a `wrangler.jsonc` (reemplaza el de ceros).

2. **Crear las tablas.**

   ```bash
   npx wrangler d1 migrations apply chatman --remote
   ```

3. **Cargar el secreto que firma las sesiones** (32 letras o más, al azar; no es algo que se teclee nunca). Sin él el
   panel no abre. Se puede generar con `openssl rand -base64 48`.

   ```bash
   npx wrangler secret put SECRETO_SESION
   ```

   **Y la clave de emergencia** (16 letras o más): sirve para entrar tecleándola cuando Google no responde. Es
   distinta del secreto de arriba a propósito: si fueran la misma, alguien podría probar claves en su casa.

   ```bash
   npx wrangler secret put CLAVE_PANEL
   ```

4. **Cargar una llave de ingesta por sistema** (24 letras o más, distinta para cada uno).

   ```bash
   npx wrangler secret put LLAVE_INGESTA_DCASA
   ```

   ```bash
   npx wrangler secret put LLAVE_INGESTA_CALEB
   ```

   ```bash
   npx wrangler secret put LLAVE_INGESTA_MIDA
   ```

5. **Desplegar.**

   ```bash
   npx wrangler deploy
   ```

6. **Comprobar.** `https://<la-dirección>/__salud` debe contestar `{"ok":true,…}`; luego abrir el panel y entrar.

## Que cada sistema mande su ficha

En cada repositorio hermano se guarda su llave como secreto `CHATMAN_LLAVE` y un flujo corre, al unir a `main`:

```bash
python3 ficha_chatman.py --sistema dcasa --repo . --enviar https://<la-dirección>/ingesta --contexto
```

Con `--contexto` manda también `docs/CONTEXTO_AGENTICO.md`, partido por incidentes. El flujo completo, listo para
copiar, está en `cliente/ejemplos/chatman-ficha.yml`, y la regla para el `CLAUDE.md` de cada sistema en
`cliente/ejemplos/REGLA_PARA_CLAUDE_MD.md`. Los dos están preparados en un
pull request de cada repositorio hermano. El flujo viene **apagado**: se enciende al crear la variable `CHATMAN_URL`.

El script es `cliente/ficha_chatman.py` de este repositorio, tomado **de un commit fijo** (no de `main`): así hay una
sola copia y un cambio aquí no altera el CI de un sistema sin que alguien lo decida. El paso lleva
`continue-on-error`: si Chatman no responde, el despliegue del sistema sigue igual.

Mientras no exista ese flujo, la ficha se puede mandar a mano desde una copia del repositorio con el mismo comando.

## Sumar un sistema nuevo

Se hace desde el panel, **sin desplegar**: Ajustes › Sistemas › «Sumar un sistema». El panel muestra una sola vez la
llave de fichas del sistema y los pasos que siguen con sus datos ya puestos (el secreto `CHATMAN_LLAVE` en su
repositorio y el comando del flujo). Con su primera ficha aparece solo en Inicio, en la Matriz y en el conector.

Los sistemas de la variable `SISTEMAS` son los «de fábrica»: se siembran en la base la primera vez y de ahí en adelante
manda la base (uno archivado no vuelve solo). Los secretos `LLAVE_INGESTA_<ID>` del paso 4 son opcionales: sirven para
los de fábrica, pero lo normal es crear la llave de cada uno en el panel.

## Probar en la propia máquina

```bash
npx wrangler d1 migrations apply chatman --local
```

```bash
npx wrangler dev
```

Las claves locales van en `.dev.vars` (que Git ignora): `SECRETO_SESION=…`, `CLAVE_PANEL=…` y `LLAVE_INGESTA_<ID>=…`.

## Lo que todavía NO hace

- La salud en vivo solo se lee de los sistemas que tengan `salud_url`.
- Los registros de GitHub o de Cloudflare no se traen solos: los pasa el agente.

## Migraciones

Son catorce, en orden (`migrations/0001` a `0014`). La 0013 guarda la foto de cada agente. La 0012 guarda quién decidió cada «no lo necesita» y «son la misma»; la 0011, los commits vistos, las consultas, los cambios y los respaldos. La 0010 guarda los incidentes de cada sistema y la 0009 los avisos al teléfono. La 0008 guarda los despliegues que Chatman va viendo. La 0007 crea la entrada con inicio de sesión (no pide secretos nuevos). La 0006 crea el registro de sistemas. La 0004 crea la memoria y la 0005 el buscador del chat; las dos usan
el buscador de texto de la base (FTS5), que D1 trae. Se aplican con el mismo comando del paso 2 cada vez que haya una
nueva: las ya aplicadas no se repiten.

## Chat y agentes

La migración `0002_chat.sql` se aplica con el mismo comando de las migraciones. No hay secretos nuevos: las llaves de
los agentes se crean en el panel (**Agentes**) y Chatman solo guarda su huella.

Para conectar un agente de Claude Code, en su máquina (la llave se pega ahí, nunca en un chat):

```bash
claude mcp add --transport http chatman https://<chatman>/mcp --header "Authorization: Bearer <la llave>"
```

## Entrar con Google y archivos (etapa 2)

Nada de esto se escribe en el chat ni en un archivo del repositorio: son secretos.

1. **Depósito de archivos:** `npx wrangler r2 bucket create chatman-media`.
2. **Google:** en Google Cloud › APIs y servicios › Credenciales, crear un «ID de cliente de OAuth» de tipo aplicación web, con la dirección de vuelta `https://<chatman>/entrar/google/vuelta`.
3. **Secretos** (cada comando pide el valor y no lo muestra):
   - `npx wrangler secret put GOOGLE_CLIENT_ID`
   - `npx wrangler secret put GOOGLE_CLIENT_SECRET`
   - `npx wrangler secret put DUENO_CORREO` (el correo de Google de la primera persona dueña)
4. **Base:** `npx wrangler d1 migrations apply chatman --remote`.

La primera vez, la persona dueña entra con Google usando ese correo y su cuenta se crea sola. A los demás los invita desde Ajustes. Ajustes › «Qué está conectado» dice qué falta.

## Conectar desde claude.ai (después de desplegar)

No hay nada que configurar en Cloudflare. En claude.ai: Ajustes › Conectores › agregar un conector personalizado y
pegar `https://<chatman>/mcp`. Lo demás pasa en pantalla (entrar, elegir el agente, aprobar). Se corta en
Agentes. Es lo primero que hay que probar con el claude.ai real: hasta ahora solo se probó con un cliente de prueba.

## Avisos al teléfono (opcional, después de desplegar)

**Lo normal: las notificaciones propias.** No hay que configurar nada: se abre *Ajustes › Avisos al teléfono* y se toca «Encender en
este aparato». En el iPhone tiene que ser desde la app guardada en la pantalla de inicio. Cada teléfono o computadora se enciende aparte.
La llave con la que Chatman firma nace sola y vive en la base (`ajustes.push_llave`); si se borra, hay que volver a encender cada aparato.

Lo que sigue es para quien además quiera recibirlos por Telegram.

Sin esto Chatman funciona igual; solo no manda avisos.

1. En Telegram, hablar con **@BotFather**, escribir `/newbot` y seguir los pasos. Entrega la clave del bot.
2. Escribirle cualquier mensaje al bot nuevo (un bot no puede escribirle a quien nunca le habló).
3. Guardar los dos secretos. Cada comando pide el valor en la terminal: **no se pega en ningún chat ni archivo**.

   ```bash
   npx wrangler secret put TELEGRAM_TOKEN
   ```

   ```bash
   npx wrangler secret put TELEGRAM_CHAT_ID
   ```

   El número del chat se ve abriendo en el navegador `https://api.telegram.org/bot<la-clave>/getUpdates` después del
   paso 2: es el `id` que aparece dentro de `chat`.
4. Poner en `wrangler.jsonc`, en `vars`, `URL_PUBLICA` con la dirección del panel (`https://…`, sin barra final): así
   los avisos de cada hora llevan su enlace. No es secreto.
5. En el panel: Ajustes › Avisos al teléfono › «Mandar un aviso de prueba».

## Respaldo y cómo volver atrás

El respaldo se hace solo, una vez al día, en la misma cubeta R2 (carpeta `respaldos/`). Se guardan 30 días. No incluye
las capturas ni los videos, que ya viven en R2, ni las conexiones de claude.ai, que se vuelven a aprobar. Lleva los
nombres y correos de las personas del panel: **no se sube a ningún repositorio**.

Para restaurar, en una base **nueva** (el SQL no pisa nada: sobre una base con datos, se niega):

1. Bajar el del día que se quiera: `node scripts/bajar_respaldo.mjs 2026-12-22 respaldo-2026-12-22`
2. Armar el SQL, que comprueba cada archivo: `node scripts/restaurar.mjs respaldo-2026-12-22 > restaurar.sql`
3. Crear la base nueva: `npx wrangler d1 create chatman-restaurada`, y poner su nombre y su número en `wrangler.jsonc`.
4. Ponerle las tablas: `npx wrangler d1 migrations apply chatman-restaurada --remote`
5. Cargar los datos: `npx wrangler d1 execute chatman-restaurada --remote --file restaurar.sql`
6. Desplegar, mirar el panel y pedir una ficha nueva a cada sistema. Al terminar, borrar la carpeta y `restaurar.sql`.

Los pasos 1, 2, 4 y 5 se probaron en local (2026-12-22). En Cloudflare real, todavía no.

El flujo de la ficha necesita `fetch-depth: 300` (está en `cliente/ejemplos/chatman-ficha.yml`): sin eso Chatman solo ve
el último commit y no puede comprobar los que citan los agentes.
