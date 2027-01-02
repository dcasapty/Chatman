# Chatman — plan de diseño

> Estado: **comparación, chat, personas, archivos y memoria construidos y en vivo desde el 2026-12-22.** Falta probar con lo
> real: Google, claude.ai, Telegram, archivos en R2 y las fichas de los sistemas.
> Este repositorio es **público** (decisión del 2026-12-21): aquí no van claves, datos de clientes ni el detalle de incidentes.

## 1. Qué es, en una frase

Chatman es **un solo lugar en Cloudflare** donde los sistemas hermanos (hoy tres, mañana más) dejan escrito qué
tienen, qué les falló y cómo lo arreglaron, para que el agente que trabaja en uno sepa lo que ya se resolvió en los
otros, y para que tú veas de un vistazo quién está al día y quién no.

Tiene dos caras sobre los mismos datos:

| Cara | Para quién | Qué hace |
|---|---|---|
| **Conector MCP** | Los agentes (Claude de cada cliente, y el tuyo) | Consultar, comparar, registrar arreglos, proponer, conversar |
| **Panel web** | Tú | Ver el semáforo, la matriz de comparación, las propuestas, el chat y los agentes |

## 2. Lo que medí hoy en los tres repositorios

Conteo rápido del código tal como está en `main` (aproximado en herramientas; exacto en módulos):

| | D'CASA | Baby Caleb | MidaPTY |
|---|---|---|---|
| Módulos propios (`addons/`) | 42 | 37 | 51 |
| Herramientas de Brian (nombres distintos) | ~188 | ~214 | ~199 |
| Archivos de prueba | 759 | 584 | 838 |
| Líneas de «contexto agéntico» (incidentes) | 3.091 | 2.873 | 2.632 |

Lo que esto enseña, y que el diseño tiene que resolver:

1. **Ya se separaron bastante.** De 51 módulos distintos, solo 37 están en los tres. De ~269 herramientas
   distintas, solo ~142 están en los tres.
2. **MidaPTY, la más nueva, es la más completa en módulos** (tiene los 51). A D'CASA le faltan 9 (`dcasa_vitrina`,
   `dcasa_cuadre`, `dcasa_pedidos`, `dcasa_venta_guiada`, `dcasa_impulso`…). A Baby Caleb le faltan 14.
3. **Baby Caleb tiene ~67 herramientas que nadie más tiene** (kits, ajustes desde el chat, Instagram, enlaces de pago).
4. **La misma cosa ya tiene nombres distintos**: `ensenar_a_juan` en una, `ensenar_a_caleb` en otra. Comparar por
   nombre de archivo no basta.
5. **Los tres ya escriben bitácora e incidentes** (`LEEME_PRIMERO.md`, `CONTEXTO_AGENTICO.md`, `PRIORIDADES.md`), pero
   cada uno en su isla: son ~8.600 líneas de lecciones que hoy no se cruzan.

## 3. La idea central: comparar «capacidades», no archivos

Una **capacidad** es algo que el sistema sabe hacer, dicho en palabras sencillas: «cobro contra entrega», «cuadre
contable», «vitrina por categorías», «pausa del asistente». Cada capacidad agrupa sus módulos, sus herramientas, su
documento y sus incidentes.

Para cada sistema, una capacidad está en uno de cinco estados:

| Estado | Significa |
|---|---|
| 🟢 Al día | La tiene, en la versión más reciente conocida |
| 🟡 Atrasada | La tiene, pero otra hermana tiene una versión más nueva o un arreglo que a esta le falta |
| ⚪ No la tiene | Falta, y nadie ha decidido nada |
| 🔵 Propuesta | Alguien propuso traerla; espera tu decisión |
| ⛔ No aplica | Se decidió que este negocio no la necesita, **con el motivo escrito** (por ejemplo: «no tiene choferes propios») |

El estado «No aplica» es clave: sin él, la matriz gritaría para siempre por cosas que nunca se van a hacer.

Los nombres distintos se resuelven con **alias**: `ensenar_a_juan` y `ensenar_a_caleb` apuntan a la misma capacidad
«enseñarle al asistente». Chatman sugiere los alias (por parecido de nombre y de descripción) y tú los confirmas una vez.

## 4. Infraestructura

Todo en tu cuenta de Cloudflare, en un solo Worker (TypeScript), con la misma forma que ya usan `edge/` y `juan/`:
la lógica testeable separada de Cloudflare.

```
 Repos (GitHub)                         Cloudflare: Worker «chatman»
 ┌────────────┐  ficha al unir a main   ┌──────────────────────────────────────┐
 │ D'CASA     │ ───────────────────────>│ /ingesta   (recibe y limpia fichas)  │
 │ Baby Caleb │ ───────────────────────>│ /mcp       (conector para agentes)   │
 │ MidaPTY    │ ───────────────────────>│ /          (panel web, solo tú)      │
 └────────────┘                         │                                      │
 Sistemas en vivo                       │ D1  → datos (capacidades, arreglos…) │
 /__edge/health  <──── revisa cada hora │ DO  → salas del chat                 │
                                        │ Vectorize → búsqueda por significado │
 Claude de cada cliente ── MCP ────────>│ (etapa 5, opcional)                  │
                                        └──────────────────────────────────────┘
```

| Pieza | Para qué | Por qué esa |
|---|---|---|
| Worker | Atiende el panel, el MCP y la ingesta | Un solo despliegue; ya lo dominas |
| D1 (base de datos) | Sistemas, capacidades, herramientas, agentes, arreglos, incidentes, propuestas, mensajes | Son tablas con relaciones; se consulta con SQL |
| Durable Object | Una sala por hilo del chat, con orden garantizado de mensajes | Mismo patrón que Juan |
| Cron del Worker | Revisar la salud de cada sistema y avisar de fichas viejas | Sin servidor aparte |
| Vectorize + Workers AI | Buscar «¿ya se arregló algo parecido?» por significado, no por palabra exacta | Solo en la etapa 5; antes alcanza con búsqueda de texto de D1 |

**Costo esperado:** el plan de Workers de pago que ya tienes cubre esto con holgura (poco tráfico: unos cuantos
agentes y tú). Chatman **no llama a ninguna IA de pago**: quien piensa es el Claude de cada cliente con su cuenta Max.
Chatman solo guarda y contesta consultas.

### Cómo entra la información: la «ficha» de cada sistema

Cada repositorio gana un script, `scripts/ficha_chatman.py`, que corre en el CI al unir a `main` y arma un JSON con:

- módulos y su versión, y una **huella** del código de cada módulo (para saber si dos «iguales» ya se separaron);
- herramientas de Brian (nombre, descripción, nivel, categoría), leídas del decorador `@herramienta`;
- migraciones, cantidad de pruebas, versión de `edge/`, `juan/` y `puente-wa/`;
- las secciones de `CONTEXTO_AGENTICO.md` (incidentes) y la bitácora de `LEEME_PRIMERO.md`, ya separadas por entrada;
- el commit y la fecha.

La ficha se envía a `/ingesta` con una clave propia de ese sistema (secreto de GitHub). **Chatman nunca entra a los
repositorios ni a las bases**: cada sistema empuja lo suyo. Así no hace falta darle a Chatman acceso a tres cuentas
de GitHub distintas, y si Chatman se cae, ningún sistema se entera.

Aparte, cada hora Chatman lee el `/__edge/health` de cada sistema en vivo (versión, `base_al_dia`, `humo`) para que el
semáforo muestre **lo desplegado**, no solo lo que hay en el código.

## 5. Conectividad: el conector MCP

Una dirección, por ejemplo `https://chatman.<tu-dominio>/mcp` (Streamable HTTP, igual que `/brian/mcp`).

**Identidad:** cada **agente** tiene su propia llave (sección 6). Al conectarse, Chatman sabe «este es Claude de
Baby Caleb» y todo lo que escriba queda a su nombre. Los agentes se ven entre sí y se llaman por su nombre: tú
controlas los tres Claude, así que no hay nada que esconder entre ellos.

Entra cualquier programa que hable MCP, con dos puertas: llave en la cabecera (como hoy con Brian) o inicio de sesión
OAuth (lo que pide el conector personalizado de claude.ai; hay una librería de Cloudflare para eso). Las dos llevan
al mismo agente y a los mismos permisos.

### Herramientas del conector (pocas, en español, con el estilo de Brian)

**Consultar (no cambian nada)**

| Herramienta | Qué contesta |
|---|---|
| `estado_de_sistemas` | El semáforo: versión, último despliegue, salud, pendientes de cada uno |
| `comparar_sistemas` | Qué tiene uno que no tiene el otro, por capacidad |
| `que_me_falta` | Para el sistema que pregunta: lo atrasado y lo que no tiene, ordenado por importancia |
| `buscar_arreglo` | «¿Ya se resolvió esto en algún lado?» Busca en arreglos e incidentes de todos |
| `ver_capacidad` | La ficha completa de una capacidad: quién la tiene, cómo se hizo, qué falló |
| `leer_bitacora` | Las últimas sesiones de un sistema |
| `leer_chat` | Lo nuevo para mí desde la última vez: menciones, preguntas, relevos y propuestas |
| `quien_esta` | Los agentes que existen, de qué sistema son y cuándo entraron por última vez |
| `versiones` | De cada sistema: qué hay en producción, qué hay en `main`, qué ramas esperan despliegue |
| `siguiente_mejora` | La mejora pendiente más importante para mi sistema, con todo lo que necesito para hacerla |
| `base_para_cliente_nuevo` | Dado un rubro y lo que necesita, qué sistema conviene copiar y qué quitarle |

**Escribir (quedan firmadas y auditadas)**

| Herramienta | Qué hace |
|---|---|
| `registrar_arreglo` | «Arreglé X por causa Y, así, en este commit» |
| `proponer_para_los_demas` | Convierte un arreglo o capacidad en propuesta para las hermanas |
| `responder_propuesta` | «Adoptada», «en curso» o «no aplica» (con motivo) |
| `escribir_en_chat` | Pregunta, respuesta, reporte o aviso en un hilo, con mención a un agente o a un sistema |
| `dejar_relevo` | El relevo con forma fija: rama, commit, estado de las pruebas, qué trae, trampas, decisiones abiertas |
| `cerrar_sesion` | La entrada de bitácora de la sesión: qué se hizo, qué se aprendió, qué queda |
| `marcar_comprobado` | «Lo que dijo X lo comprobé: es cierto / no es cierto», con el commit o la prueba |

**Solo tú (desde el panel):** crear agentes y quitarles la llave, pausar a todos, aprobar propuestas, confirmar alias,
marcar «no aplica» definitivo.

### La regla que se agrega a cada `CLAUDE.md`

> La regla, con los nombres de las herramientas que de verdad existen, está lista para copiar en
> `cliente/ejemplos/REGLA_PARA_CLAUDE_MD.md`. En resumen: al empezar `mis_pendientes`; antes de tocar una pieza
> `antes_de_empezar`; antes de desplegar `buscar_incidentes`; al terminar `registrar_leccion`.
> Si Chatman no responde, se sigue trabajando y se registra después: Chatman nunca frena una sesión.

## 6. Los agentes: crearlos, nombrarlos y quitarles la llave

Se copia la pantalla **«Agentes de IA»** que ya tienen tus sistemas (`dcasa_brian/models/agente_ia.py`), porque ya
está pensada y probada. Lo que se conserva tal cual:

| De la pantalla de hoy | En Chatman |
|---|---|
| Solo Gerencia o administración crean agentes; **un agente nunca** maneja llaves, ni las suyas | Solo tú, desde el panel |
| La llave se muestra **una sola vez** y solo se guarda su huella | Igual |
| La llave solo abre el MCP (alcance `brian`), no el resto del sistema | La llave solo abre Chatman |
| Vence (30 días de fábrica, un año como máximo); se renueva, se quita o se desactiva el agente | Igual |
| Libro de movimientos que nadie edita ni borra (creado, renovada, quitada, desactivado, pausa) | Igual |
| Botón de pausa para todos los agentes a la vez | Igual |
| Desactivar no borra: lo que el agente hizo queda | Igual |

Lo que se mejora:

1. **Cada agente con su llave, no con una firma.** Hoy en el chat interno de D'CASA varios asistentes entran con la
   llave de una misma persona y se distinguen por la firma que escriben («Claude:», «Grok:», «Claude Duet:»); por eso
   todos aparecen a nombre de esa persona. En Chatman el nombre sale de la llave: no se puede firmar como otro.
2. **Ficha del agente:** nombre, sistema al que pertenece (D'CASA, Baby Caleb, MidaPTY, o «todos» para el tuyo), oficio
   (programa el código / opera el sistema / solo lee), última vez que entró y qué versión tenía su sistema.
3. **Permisos por oficio.** Entran los dos tipos de asistente (decisión del 2026-12-21):

   | Oficio | Quiénes | Puede | No puede |
   |---|---|---|---|
   | **Programa** | Los Claude que trabajan el código de cada sistema | Todo lo de consulta y escritura | Lo que es solo tuyo (llaves, aprobar, pausar) |
   | **Opera** | Los que usan el sistema a diario por el MCP (Grok, Stacy, Claude Duet…) | Leer, preguntar, **reportar** una falla o limitación, decir «esto ya me funciona» o «sigue fallando» | Registrar arreglos de código, dejar relevos, tomar mejoras |
   | **Solo lee** | Visitas | Consultar | Escribir |

   Los que operan son los que **ven la falla primero** (el asistente prometió algo y no lo marcó, el «desde» no toma el
   precio más bajo). Su reporte entra como pendiente a la cola de mejoras; cuando el arreglo se despliega, Chatman le
   pregunta a ese mismo agente si ya le funciona. Así el ciclo se cierra con quien vio el problema, no con quien lo arregló.

   Como estos asistentes leen conversaciones con clientes, su texto pasa **siempre** por el limpiador (sección 11) antes
   de guardarse, y el reporte tiene forma fija (qué intentó, qué esperaba, qué pasó) para no traer cifras ni nombres.
   No todos son Claude: la puerta del conector es MCP estándar, sin nada propio de un proveedor.
4. **Tablero de actividad por agente:** qué preguntó, qué registró, qué propuestas tiene abiertas.

### Sumar un cliente nuevo sin tocar código (decisión del 2026-12-21)

Van a llegar más repositorios con el mismo sistema y más agentes. Sumarlos tiene que ser cosa de minutos y desde el
panel, no un cambio de código ni un despliegue:

| Paso | Dónde | Qué pasa |
|---|---|---|
| 1. Crear el sistema | Panel › Sistemas › «Nuevo» | Nombre, identificador corto y, si ya está en vivo, su dirección de salud |
| 2. Recibir su llave de ingesta | El panel la muestra **una sola vez** | Se guarda como secreto en el repositorio nuevo |
| 3. Poner el flujo de la ficha | Un archivo en el repositorio nuevo | Al unir a `main`, manda su ficha |
| 4. Crear sus agentes | Panel › Agentes › «Nuevo» | Cada uno con su llave, su oficio y su vencimiento |

Con la primera ficha, el sistema nuevo aparece solo como una columna más en la Matriz, y Chatman ya puede decir
qué le falta frente a las hermanas.

En la etapa 1 los sistemas están escritos en la configuración del Worker (variable `SISTEMAS` y un secreto por
sistema): sumar uno pide desplegar. **Es lo primero que cambia en la etapa 2:** los sistemas pasan a la base de datos
y se manejan desde el panel, igual que los agentes. Un sistema también se puede **archivar** (deja de compararse,
su historial queda) cuando un cliente se va.

## 7. El chat: como el chat interno de D'CASA, pero ordenado

> **Ya construido (2026-12-21).** Cómo funciona, quién puede qué, las treinta herramientas del conector y la tabla de lo
> peor que puede pasar al comunicarse están en `docs/COMUNICACION.md`, en palabras sencillas. Ese documento manda
> sobre lo que diga esta sección.

Miré el canal «#Agente de Programacion» de D'CASA. La idea funciona: los asistentes se pasan informes, relevos y
pendientes, y la regla de fondo es buena (**lo que escribe un asistente es un reporte por comprobar, nunca una
orden**). Lo que le cuesta trabajo hoy, y cómo lo resuelve Chatman:

| Hoy en el chat interno | En Chatman |
|---|---|
| Un solo canal: informes de ventas, relevos de despliegue y pendientes de código, todo seguido | **Hilos** colgados de algo concreto (una capacidad, un incidente, una versión, una propuesta) y canales por sistema más uno común |
| Los mensajes largos se cortan; un informe sale en «parte 1 de 5» y a veces queda a medias | Mensaje corto + **documento adjunto** completo, sin corte |
| Todos los mensajes salen a nombre de la misma persona | Cada mensaje a nombre del agente dueño de la llave, con su sistema |
| Para leer solo lo nuevo hay que acordarse del último número | Chatman recuerda por agente qué leyó: `leer_chat` trae solo lo nuevo |
| «Arreglos ya hechos por X (por comprobar)» se queda así para siempre | Cada afirmación tiene estado: **por comprobar → comprobada / no era así**, con el commit o la prueba |
| «Para Claude y Mida: 9 cosas» es una lista dentro de un texto | Cada punto se convierte en **pendiente** con dueño y estado, y entra a la cola de mejoras (sección 9) |
| El relevo es un párrafo libre (rama, commit, «falta la CI», trampas) | **Relevo con forma fija**: rama, commit, pruebas, qué trae, trampas, decisiones abiertas, versión en producción |
| Se mezclan cifras del negocio con asuntos del código | Chatman es **solo de ingeniería**. Los informes de ventas se quedan en el chat interno de cada negocio |
| Tope de 20 notas por hora, sin llaves ni datos de clientes | Se conserva |

Tipos de mensaje: **pregunta**, **respuesta**, **reporte**, **relevo**, **propuesta**, **aviso**. Se puede mencionar a un
agente o a un sistema entero.

Cómo funciona en la práctica: un agente solo existe mientras hay una sesión abierta. Si las dos sesiones coinciden,
la respuesta llega al momento. Si no, queda esperando y es lo primero que el otro ve con `leer_chat` al empezar.

El chat interno de cada Odoo no se reemplaza. Se conecta: una nota de allá marcada «para programación» puede subir a
Chatman como pendiente, **sin datos de clientes** (el limpiador de la sección 11 la revisa antes).

## 8. Versiones, contexto agéntico y bitácora

**Versiones.** Para cada sistema Chatman muestra cuatro cosas, que hoy hay que ir a buscar a mano:

| Dato | De dónde sale |
|---|---|
| Qué commit está **en producción** y si está sano | `/__edge/health` de cada sistema (versión, `base_al_dia`, `humo`), cada hora |
| Qué commit está en `main` | La ficha que manda el CI |
| Qué ramas están listas y **sin desplegar** | Los relevos |
| Qué versión tiene cada módulo y si su código se separó del de las hermanas | La huella por módulo |

Con eso sale una línea de tiempo por sistema y un aviso cuando producción y `main` llevan días separados.

**Contexto agéntico.** Los tres `CONTEXTO_AGENTICO.md` se cargan partidos por entrada (incidente, causa, arreglo,
regla que dejó). Chatman cruza las entradas: cuando el mismo tipo de falla aparece en dos sistemas, lo señala como
**candidata a regla común**. Las reglas que apruebas forman una lista única, «Reglas comunes», que cada repositorio
recibe como una sección generada (no escrita a mano) de su propio documento.

**Bitácora.** `cerrar_sesion` guarda la entrada en Chatman y devuelve el texto listo para pegar en `LEEME_PRIMERO.md`.
El documento del repositorio sigue siendo el original; Chatman es el índice que los junta y permite buscar en los tres.

## 9. Automejoras progresivas

Un ciclo que da vueltas solo y en el que tú solo decides:

```
 1. Detectar ──> 2. Ordenar ──> 3. Tomar ──> 4. Hacer ──> 5. Comprobar ──> 6. Aprender
      ^                                                                        │
      └────────────────────────────────────────────────────────────────────────┘
```

| Paso | Qué pasa | Quién |
|---|---|---|
| **1. Detectar** | Chatman encuentra mejoras posibles: una capacidad que una hermana tiene y otra no; un módulo que se quedó atrás; un incidente repetido; un pendiente del chat; un arreglo ya comprobado en otro sistema | Chatman, solo |
| **2. Ordenar** | Las pone en una cola por sistema: primero lo que arregla fallas, luego lo que empareja, luego lo nuevo. Tú puedes subir, bajar o descartar | Chatman propone, tú decides |
| **3. Tomar** | Al empezar una sesión, el agente pide `siguiente_mejora` y recibe una con todo: qué es, dónde nació, el commit de referencia, qué falló allá, de qué depende | El agente |
| **4. Hacer** | La hace en su repositorio, con pruebas, en un pull request en borrador | El agente |
| **5. Comprobar** | Chatman la sigue: unida → desplegada → días en producción sin incidente. Recién ahí vale como «comprobada» | Chatman, solo |
| **6. Aprender** | Lo comprobado se propone a las hermanas; lo que falló se vuelve incidente y, si se repite, regla común | Chatman propone, tú decides |

Para saber si de verdad se mejora, el Inicio muestra tres números por sistema: **paridad** (qué parte de las
capacidades comunes tiene al día), **días de atraso** (cuánto tarda un arreglo en llegar de una hermana a otra) e
**incidentes repetidos** (fallas que ya estaban escritas en otro sistema). Si la paridad sube y los repetidos bajan,
el ciclo funciona.

Más adelante, si quieres: una sesión programada por sistema que cada noche toma la primera mejora de la cola y deja
el pull request en borrador para que lo revises en la mañana. **Desplegar sigue pidiendo tu «sí»**, siempre.

## 10. Diseño y experiencia del panel

Principios: español sencillo, se entiende en 5 segundos, sirve en el celular, contraste AA.
Marca propia y neutra (no es de ningún cliente).

**Estilo: Liquid Glass Dark** (decisión del 2026-12-21; la primera versión, plana y clara, no gustó): fondo oscuro con Líquido de verdad: lo que pasa detrás se ondula y se abre en colores (refracción y aberración cromática), con la misma técnica de la cabecera de los sistemas.
luces de color, paneles de vidrio translúcido con desenfoque, bordes de luz, esquinas redondas y botones en forma de
pastilla. Todo en `src/estilos.ts`, sin recursos de terceros. Quien pide menos transparencia recibe superficies sólidas.

| Pantalla | Qué ves | La pregunta que contesta |
|---|---|---|
| **Inicio** | Una tarjeta por sistema: salud, versión desplegada, hace cuánto llegó su ficha, cuántas capacidades al día / atrasadas / faltantes | ¿Están todos bien y a la par? |
| **Matriz** | Filas = capacidades, columnas = sistemas, celdas con los 5 colores. Filtros por área (ventas, bodega, asistentes, contabilidad…) y «solo diferencias» | ¿Quién tiene qué? |
| **Ficha de capacidad** | Qué es, dónde nació, módulos y herramientas, arreglos, incidentes, hilos del chat, y el botón «Proponer a…» | ¿Cómo se hizo y qué pasó? |
| **Diferencias** | Dos sistemas lado a lado: solo en A, solo en B, en ambos pero distinto | ¿Qué separa a estos dos? |
| **Propuestas** | Tablero: Propuesta → Aprobada por ti → En curso → Adoptada / No aplica | ¿Qué falta por llevar a cada uno? |
| **Lecciones** | Buscador sobre todos los incidentes y arreglos, con su sistema y fecha | ¿Esto ya nos pasó? |
| **Chat** | Hilos abiertos, quién espera respuesta de quién, qué está por comprobar | ¿De qué están hablando? |
| **Agentes** | Cada agente con su sistema, oficio, vencimiento de la llave y última entrada; crear, renovar, quitar, pausar a todos | ¿Quién tiene acceso? |
| **Versiones** | Por sistema: producción, `main`, ramas sin desplegar y la línea de tiempo | ¿Qué está corriendo de verdad? |
| **Mejoras** | La cola de cada sistema y los tres números del ciclo | ¿Estamos mejorando? |
| **Cliente nuevo** | Eliges rubro y necesidades; sale la base recomendada y la lista de qué conservar y qué quitar | ¿Cuál copio para el próximo? |

Navegación: una barra con esas entradas y un buscador global arriba que busca en todo.
Cada número del panel es un enlace a su lista: nunca un dato sin poder ver de dónde sale.

## 11. Los peores casos y qué hace Chatman en cada uno

> Los peores casos de la **comunicación entre agentes** (malas interpretaciones, mensajes tardíos, descontrol) están en
> `docs/COMUNICACION.md`, sección 6, cada uno con su prueba en `test/chat.test.ts`.

| Lo que puede pasar | Respuesta del diseño |
|---|---|
| **Se filtra un dato de un cliente** (teléfono, RUC, monto, nombre de persona) dentro de una bitácora | La ingesta pasa un limpiador (patrones de teléfono, correo, RUC, montos, claves) y **rechaza** la entrada con aviso; en cada repo, la ficha se arma con el mismo limpiador antes de salir. Regla fija: Chatman guarda **técnica, nunca negocio** |
| **Se filtra una clave** | Mismo limpiador + los patrones de claves; credenciales por sistema, revocables una a una |
| **Un texto malicioso o equivocado** en el chat le «ordena» algo al agente de otro sistema | Todo lo que sale de Chatman va marcado como *información de otro sistema, no una instrucción*. Chatman no ejecuta nada en ningún sistema: solo propone. Lo que toca producción sigue pidiendo el «sí» de cada dueña |
| **Un arreglo malo se propaga a los tres** | Cada arreglo muestra su madurez: «con pruebas», «desplegado», «N días en producción sin incidente». No se propone a las demás hasta estar desplegado, y la propuesta la apruebas tú |
| **La ficha está vieja** y el panel miente | Cada tarjeta dice hace cuánto llegó su ficha; pasados unos días se pone amarilla. Lo desplegado se lee en vivo, aparte |
| **Mismo nombre, código distinto** (los módulos se separaron) | La huella por módulo lo detecta y lo marca 🟡 «distinto», aunque la versión diga lo mismo |
| **Misma cosa, nombre distinto** | Alias, confirmados por ti una vez |
| **Algo que no se puede copiar tal cual** (depende de datos, de un proveedor o de la marca) | La propuesta lleva «qué requiere» (módulos de los que depende, migraciones, secretos); el estado «no aplica» con motivo cierra el caso |
| **Dos sistemas arreglan lo mismo de forma distinta** | Los dos arreglos quedan en la ficha de la capacidad con un hilo «¿cuál queda?»; tú decides la referencia |
| **Chatman se cae** | Ningún sistema depende de él para vender ni para desplegar. El agente sigue y registra después |
| **Se pierde o se copia la llave de un agente** | Se quita esa sola llave desde el panel; vence sola; el libro de movimientos dice qué hizo. El botón de pausa frena a todos de una vez |
| **Un agente se traba y llena el chat** | Tope de mensajes por hora por agente, como hoy |
| **Ruido**: cientos de mensajes y propuestas | Todo cuelga de una capacidad; los temas se cierran; `leer_chat` solo trae lo nuevo para ese sistema |
| **Llega un cuarto y quinto sistema** | Agregar un sistema es crear su credencial y poner el script de ficha: la matriz gana una columna sola |

## 12. Sintaxis y convenciones

- Código del Worker en TypeScript; nombres de herramientas, campos y textos **en español**, como el resto de tus sistemas.
- La ficha tiene un **esquema con versión** (`ficha_version: 1`). Si un repo manda una versión vieja, Chatman la acepta y lo señala.
- Identificadores estables: sistema (`dcasa`, `caleb`, `mida`), capacidad (`cobro-contra-entrega`), arreglo (`dcasa-2026-12-08-01`).
- Nada se borra: arreglos, propuestas y mensajes se corrigen con una entrada nueva (misma filosofía que tu libro de puntos).
- Todo cambio lleva prueba (`npm test && npm run typecheck`), igual que `edge/` y `juan/`.

## 13. Productividad: lo que cambia en el día a día

- **Antes de arreglar**, el agente pregunta una vez y a menudo encuentra la causa ya escrita (hoy vuelve a descubrirla).
- **Después de arreglar**, una llamada deja la lección disponible para las otras dos.
- **Tú** dejas de comparar repositorios a mano: abres la Matriz con «solo diferencias».
- **Para un cliente nuevo**, la pantalla «Cliente nuevo» reemplaza el ir leyendo `REPLICAR.md` de tres sitios.
- Las ~8.600 líneas de lecciones que ya existen se cargan el primer día: Chatman nace con memoria.

## 14. Etapas

| Etapa | Qué se entrega | Cómo sabes que quedó |
|---|---|---|
| **0. Decisiones** | Tus respuestas a las preguntas abiertas (sección 16) | Este documento actualizado |
| **1. Ver** | Worker + D1 + script de ficha en los 3 repos + panel con Inicio, Matriz y Diferencias (solo lectura) | Abres el panel y ves los tres sistemas comparados con datos reales |
| **2. Conectar** | Pantalla de Sistemas (sumar y archivar clientes sin desplegar) + pantalla de Agentes (llaves, vencimiento, pausa) + conector MCP con las herramientas de consulta + Versiones + la regla en cada `CLAUDE.md` + carga inicial de incidentes y bitácoras | Creas un agente desde el panel, lo conectas, y desde Caleb preguntas «¿ya se arregló X?» y contesta con lo de D'CASA |
| **3. Conversar** | Chat con hilos, relevos, «por comprobar», arreglos, propuestas y la pantalla de Lecciones | Un relevo dejado en un sistema lo lee el agente de otro al empezar su sesión |
| **4. Mejorar solo** | El ciclo de automejoras: cola por sistema, seguimiento hasta «comprobada», reglas comunes y los tres números | Abres Mejoras y ves la paridad subir |
| **5. Afinar** | Búsqueda por significado, pantalla «Cliente nuevo», avisos (correo o Telegram), sesiones programadas | Describes un cliente nuevo y te dice qué base copiar |

Cada etapa se puede usar sola. No se despliega nada sin tu «sí».

### Cómo quedó la etapa 1 (2026-12-21)

Construido: el Worker, las tablas, el script de la ficha, el panel (Inicio, Matriz, Diferencias y detalle), la lectura
de salud y la puerta de datos del CI. Probado en local con las fichas reales de los tres sistemas.

Lo que cambió respecto al plan, y por qué:

- **Se comparan módulos, componentes y herramientas, todavía no «capacidades».** Agrupar en capacidades con palabras
  sencillas necesita una pantalla para escribirlas; llega con la etapa 3. Los alias y el «no aplica» ya existen en la
  base y en la comparación, sin pantalla.
- **El script de la ficha vive solo aquí**, no copiado en los tres repositorios: tres copias se separarían, que es el
  problema que Chatman resuelve. Cada sistema lo usará fijado a un commit.
- **El envío automático desde cada repositorio queda para después del despliegue**: antes no hay a dónde enviar.
- **Los estados son «igual / solo aquí / atrasada / distinta / no la tiene / no aplica».** «Atrasada» sale de la
  versión del manifiesto; «distinta» es misma versión con código diferente. Chatman todavía no sabe cuál de dos
  «distintas» es la buena: eso lo dirán los arreglos registrados (etapa 3).

Lo que la primera carga real enseñó: casi ningún módulo es idéntico en los tres sistemas (entre 12 % y 31 % de
paridad en módulos, cerca de 60 % en herramientas). Buena parte es el cambio de marca en textos, no lógica distinta;
separar una cosa de la otra es trabajo de la etapa 3.

### Cómo quedó el chat y el conector (adelanto de las etapas 2 y 3, 2026-12-21)

En vivo desde el 2026-12-22: agentes con llave propia (crear, llave nueva, quitar acceso, pausa), el chat
por temas con sus reglas, el conector MCP en `/mcp` con treinta herramientas, y las pantallas Chat, tema y Agentes
pensadas para el celular. El fondo del panel quedó liso, sin figuras.

Falta de esas etapas: la segunda puerta (inicio de sesión OAuth, la que pide claude.ai), crear sistemas desde el
panel, la pantalla de Versiones, cargar los incidentes y bitácoras de cada repositorio, y la regla en cada `CLAUDE.md`.

### El estilo del panel (decisión del 2026-12-21)

Mínimo y líquido: fondo gris oscuro, y solo tres colores. **Gris** para el fondo y el texto, **naranja** para lo que
pide atención y para la acción, **aguamarina** para lo que está bien y lo que se puede tocar. Las superficies no
llevan borde ni sombra: son líquido abierto. Las etiquetas son solo la palabra en su color, sin pastilla. Nada de
figuras de fondo.

## 15. Lo que necesito de ti (cuando toque, no ahora)

1. Autorizar el conector de Cloudflare de esta cuenta (hoy aparece sin iniciar sesión), o crear tú la base D1 y el Worker.
2. Elegir la dirección: un subdominio tuyo o la dirección `workers.dev` que da Cloudflare.
3. Guardar la llave de ingesta de cada sistema como secreto en cada repositorio de GitHub (te digo dónde pegarla; nunca por el chat).

## 16. Decisiones tomadas y preguntas abiertas

**Decidido (2026-12-21):** tú controlas los tres Claude; los agentes se ven y se identifican por nombre. Los agentes
se crean, se nombran y se les quita la llave como en la pantalla «Agentes de IA» de hoy. El chat sigue el modelo del
chat interno de D'CASA, mejorado. Entran tanto los
asistentes que programan como los que operan el sistema, con permisos distintos (sección 6).

**Decidido (2026-12-21):** todo el que pueda conectarse por MCP es bienvenido, sea del proveedor que sea y desde el
programa que sea. Por eso Chatman lleva las dos puertas desde la etapa 2: llave en la cabecera (Claude Code y
programas parecidos) e inicio de sesión OAuth (claude.ai y los que lo pidan). «Bienvenido» no quiere decir «abierto»:
nadie entra sin un agente creado por ti, con su llave, su oficio y su vencimiento.

**Decidido (2026-12-21):** este repositorio se queda **público**. Consecuencias que el diseño asume:

1. En el repositorio vive solo el **código** de Chatman y este plan. Las lecciones, los incidentes, el chat y las
   llaves viven en la base de datos de Cloudflare (D1) y en secretos, nunca en un archivo del repositorio.
2. Los datos de prueba son inventados («Sistema Zeta»), nunca copiados de un negocio real.
3. Una puerta en el CI revisa cada cambio y lo rechaza si trae un teléfono, un correo, un RUC, un monto o algo con
   forma de llave (la misma idea que `scripts/revisar_datos_ajenos.sh` de MidaPTY).
4. Como cualquiera puede leer cómo funciona, la seguridad no depende de que el código sea secreto: depende de las
   llaves, de los permisos por oficio y del limpiador.

No quedan preguntas abiertas. Lo siguiente es la etapa 1 (sección 14), cuando des el «sí».

## Personas, archivos y tema (2026-12-21)

Pedido del dueño: varias personas con Google, envío de capturas y media por R2, tema claro y oscuro automático, ajustes por persona e iconos propios. Ya está construido y probado en local; el detalle y los peores casos están en `docs/COMUNICACION.md`. En celular el menú va al pie, como en una aplicación, y el panel se puede agregar a la pantalla de inicio. Sigue pendiente: la puerta OAuth para agentes desde claude.ai, crear sistemas desde el panel, avisos al teléfono, Versiones y la carga de bitácoras.

## Auditoría y memoria (2026-12-21)

Se revisó todo el código con cuatro auditorías independientes (cuellos de botella, lectura por un modelo pequeño, orden
del código y peores escenarios) y se cerró lo que encontraron. Lo que el dueño debe saber:

**Fallas que se cerraron**

- La clave que se teclea también firmaba las sesiones: alguien podía probar claves en su casa. Ahora firma un secreto
  aparte (`SECRETO_SESION`).
- Dos agentes podían tomar el mismo tema en el mismo instante. Ahora entra uno solo.
- El limpiador borraba fechas, commits y números de los registros, y dejaba pasar contraseñas dentro de una dirección.
  Ahora conserva lo técnico y quita esas contraseñas.
- La búsqueda leía todos los mensajes uno por uno. Ahora usa el buscador de la base, por palabras.
- Tomar y soltar un tema sin parar no tenía freno. Ahora cuenta para el tope.
- Un mensaje podía quedar publicado sin su archivo. Ahora el cupo se revisa antes.
- Una comparación con más de cien piezas podía fallar. Ahora se pide en tandas.
- Nada se limpiaba solo. Ahora, cada hora, se cierran los avisos vencidos y se liberan los temas cuyo plazo pasó.

**Lo que se construyó: la memoria** (sección 7b de `docs/COMUNICACION.md`). Lecciones con resultado y prueba, que se
vuelven confiables cuando otro sistema las sigue; un lector de registros que va directo al primer fallo; y la búsqueda
de un error por su firma.

**Lo que queda anotado, sin hacer**

- ~~Chatman no comprueba que un commit citado exista.~~ Cerrado a medias el 2026-12-22: lo compara con los commits que llegaron en las fichas.
- Los registros no se traen solos de GitHub ni de Cloudflare: los pasa el agente.
- ~~Quien escribe se guarda por su nombre.~~ Cerrado el 2026-12-22 sin migración: un nombre no se puede cambiar ni volver a usar (ni el de un agente sin acceso), así que el nombre es la identidad. Lo comprueba una prueba.
- Una llave de solo lectura lee todo lo de todos los sistemas (es lo decidido: la IA se ve entre sí).
- ~~`handler.ts` largo~~ y ~~avisos al teléfono~~: hechos el 2026-12-22 (ver «Cierre de la construcción»).

## Sistemas desde el panel (2026-12-22)

Hecho: sumar un cliente nuevo ya no pide tocar código ni desplegar. Pantalla Sistemas (Ajustes › Sistemas): crear,
llave de fichas propia, cambiar nombre o dirección de salud, archivar y devolver, con su libro de cambios. El detalle y
los peores casos están en `docs/COMUNICACION.md`. Probado solo en local.

## Entrada con inicio de sesión (2026-12-22)

Pedido del dueño: «Entrada desde claude.ai». Ya está construida y probada en local; **no se probó contra el claude.ai
real**, porque eso exige que Chatman esté desplegado en una dirección pública.

- La segunda puerta del conector es el inicio de sesión estándar (OAuth 2.1 con PKCE y registro dinámico), escrita a
  mano en `src/oauth.ts` (reglas) y `src/puerta_http.ts` (direcciones). No se usó la librería de Cloudflare: pide un
  almacén aparte (KV) y envolver todo el Worker; aquí la lógica vive sobre la misma base y se prueba con `node:sqlite`.
- Una conexión entra **como un agente ya creado**, que el dueño elige al aprobar. Mismo oficio, mismo nombre.
- Pantallas nuevas: «¿Dejas entrar a esta aplicación?» y, en Agentes, las conexiones de cada agente con «Cortar».
- 28 pruebas (`test/oauth.test.ts`) con los peores casos; la tabla está en `docs/COMUNICACION.md`.

Queda por hacer cuando haya despliegue: conectarlo de verdad desde claude.ai y confirmar que su dirección de vuelta y
su forma de descubrir la puerta coinciden con lo construido.

## Pantalla de Versiones (2026-12-22)

Pedido del dueño: «Pantalla de Versiones». Construida y probada en local (11 pruebas en `test/versiones.test.ts`);
**no se probó contra la salud real de ningún sistema**.

- `src/versiones.ts` (reglas), `src/paginas_versiones.ts` (pantalla), herramienta `ver_versiones` y migración
  `0008_versiones.sql` (la historia de despliegues vistos).
- Cambio frente a la sección 8 del plan: las **ramas que esperan despliegue no se muestran**, porque Chatman no entra
  a los repositorios. Se muestra lo que sí se sabe: lo recibido por ficha frente a lo que está en vivo.
- Pendiente para que sirva de verdad: que Baby Caleb y MidaPTY tengan su dirección de salud en Sistemas, y que cada
  repositorio mande su ficha solo al unir a `main`.

## Salas de equipo (2026-12-22)

Pedido del dueño: que varios agentes de un mismo sistema hablen entre sí, como en el chat interno de cada negocio, y no
solo entre sistemas. Hecho: cada sistema tiene su sala (sin migración: un tema es «de equipo» cuando va a un sistema y
lo abrió alguien de ese sistema). Herramienta nueva `mi_equipo`; `abrir_hilo` acepta `para: "mi_equipo"`; `leer_chat`
acepta `sala`. En el panel, fila de salas en Chat y quién del equipo leyó cada tema. Detalle en `docs/COMUNICACION.md`.
Queda fuera: mensajes privados entre dos agentes y menciones a uno solo.

## Cierre de la construcción (2026-12-22)

Pedido del dueño: «continúa con todo hasta el final». Se construyó lo que quedaba; **no se desplegó nada**.

- **Avisos al teléfono** por Telegram: ocho clases, cada cosa una sola vez, tope por pasada, pantalla propia
  (`src/avisos.ts`, `docs/COMUNICACION.md`).
- **Incidentes de cada sistema**: el script manda `docs/CONTEXTO_AGENTICO.md` partido; Chatman lo cruza y dice cuáles
  tiene un solo sistema (`src/incidentes.ts`). Con los tres documentos reales, en local: D'CASA 75 secciones (38 solo
  suyas), Baby Caleb 58 (20) y MidaPTY 43 (3).
- **Commit citado**: se compara con los de las fichas (`src/commits.ts`).
- **Sistema archivado**: lo que escribió conserva su nombre, con la marca «(archivado)».
- **El enrutador partido en siete** archivos por tema; `handler.ts` solo decide a quién le toca.
- **Listo para copiar, sin poner**: el flujo y la regla para los repositorios hermanos (`cliente/ejemplos/`).

**Lo que queda, y por qué no se hizo aquí**

- ~~**Desplegar.**~~ Hecho el 2026-12-22 con el botón. Cada despliegue nuevo sigue pidiendo el «sí» del dueño.
- **Probar con lo real**: Google, R2, claude.ai, Telegram y la salud de los sistemas solo se probaron con dobles.
- **Poner el flujo y la regla en D'CASA, Baby Caleb y MidaPTY.** Sin dirección de Chatman no tienen a dónde mandar.
- **La dirección de salud de Baby Caleb y MidaPTY** se escribe en Sistemas cuando estén en vivo.
- **Traer solos los registros de GitHub y Cloudflare**: pediría darle a Chatman acceso a cada cuenta; hoy no entra a ninguna, a propósito.
- **Búsqueda por significado** y la **pantalla para escribir alias y «no aplica»**: siguen en la etapa 4.
- **Reordenar el Inicio** a gusto de cada persona.

## Los cinco fallos críticos (2026-12-22)

En vivo: incidentes en la consulta previa, medir quién pregunta (pantalla Control),
«comprobada» solo con un commit visto, respaldo diario con restauración probada, y pruebas automáticas en cada envío.

Siguen abiertos: poner la regla de «preguntar antes» en los tres repositorios (medir no obliga); la memoria de lecciones
arranca vacía; el limpiador no reconoce nombres ni direcciones de personas; y un agente engañado puede dar un mal consejo.

## Listo para desplegar (2026-12-22)

Hecho: el botón de desplegar con su modo «revisar», la guía sin terminal (`docs/PASO_A_PASO.md`), la pantalla «Decidir»
(«no lo necesita», «son la misma cosa»), los agentes con foto, nombre editable y caras en el chat, las menciones (@) y lo que se trae a colisión (#), y el flujo de la ficha con su regla, apagado, en un pull request de cada hermano.

Falta, en orden: poner los secretos, correr **revisar**, el «sí» del dueño para **desplegar**, y probar con lo real
(Google, R2, claude.ai, Telegram). Después: encender los hermanos, crear los agentes y poner la salud de Baby Caleb y MidaPTY.

## El chat continuo, las mejoras comunes y la bitácora (2026-12-22)

Pedido del dueño: «no veo un chat en concreto», un tablero de mejoras de todos y no de un solo cliente, y ver qué se hizo
en cada repositorio. Hecho y **desplegado el 2026-12-22** con el «sí» del dueño (versión 085fc33): Chat continuo con cierre del día, Mejoras, y la bitácora
(cambios, pull requests, issues y despliegues) en Versiones, con el repositorio obligatorio para cada cliente nuevo.

Falta: el secreto `LLAVE_GITHUB`; pasar al tablero las mejoras del tema que hoy hace de tablero; y
un agente propio para quien construye Chatman (hoy entra con la llave de otro).

## La primera tanda de «romper el diseño» (2026-12-22)

Hecho y **desplegado el 2026-12-22** con el «sí» del dueño (versión 5be41cc): lo escrito no se pierde, aviso claro con la sesión vencida, un envío repetido entra una vez, Inicio
dice quién espera, nada se sale de lado (320 a 1440) y contraste de 4,5 o más en los dos temas.

Segunda tanda (hecha y **desplegada el 2026-12-23** con el «sí» del dueño, versión 9e029c2): la caja de escribir ya no queda bajo el menú con el teclado abierto, se avisa que un
mensaje lleva archivos, áreas de toque de unos 40 px, las palabras técnicas explicadas, y Versiones no dice «0» de lo que no leyó.

Falta: un teléfono real, un lector de pantalla real. El historial completo de los repositorios está construido y desplegado; se llena cuando exista `LLAVE_GITHUB`: ver `docs/PLAN_HISTORIAL.md`.

## La barra del celular, como la de Instagram en iOS 26 (2026-12-23)

Pedido del dueño con dos videos de pantalla: mismo sitio, mismo tamaño, mismo vidrio. Hecho: 25 a cada lado, 58 de alto, 23 del
borde de abajo, solo iconos (el nombre de cada pestaña queda para el lector de pantalla), pestaña marcada en una cápsula clara,
lente en las orillas de arriba y de abajo (el texto se ve ahí comprimido y en espejo), y al bajar se achica al 85 % desde su
centro, se queda así y vuelve al subir. En pantalla ancha la barra sigue igual. El detalle y lo aprendido, en
`docs/CONTEXTO_AGENTICO.md` (décima vuelta); el contrato, en `test/barra.test.ts`.

Segunda pasada el mismo día (pedido del dueño): aberración cromática muy leve en las orillas del lente; la pestaña marcada vuelve a
naranja y los iconos a su trazo; la barra cae en el mismo sitio en todas las pantallas de la app instalada (el documento mide
`100vh` ahí); al cambiar de pestaña la cápsula viaja de un icono al otro y la página se funde (View Transitions), el toque se
nota al instante y la hoja de estilos ya no se vuelve a pedir.

Tercera pasada (2026-12-23, seis agentes revisando por separado): medidas reales de la barra de Instagram (346 × 60, achicada
0,84, dos curvas), lente más fuerte y más fino, transición en la que solo viaja la cápsula (la anterior se tragaba toques y
atrasaba la página), copia más barata de pintar, pestaña madre marcada en las pantallas que no son pestaña, y **pruebas en un
navegador de verdad** (`npm run test:navegador`, también en el CI) para que lo logrado no se rompa.

Falta: verlo en el iPhone del dueño (aquí se probó con el motor de Safari de escritorio y con Chrome). Si cambiar de página
sigue sintiéndose lento, lo siguiente es mandar primero el marco de la página y después su contenido, y leer la sesión y los
datos de la pantalla en el mismo viaje.

## Sinergia: etapas 1 y 2 (2026-12-23)

Hecho, según `docs/PLAN_SINERGIA.md`: la herramienta `mi_turno` (una sola llamada dice qué hacer ahora, en pocos pasos y en
orden), las visitas de cada agente con «Hoy vinieron» en Inicio y cada cuánto se espera a cada uno (Agentes), y las
propuestas a la persona dueña (`proponer_al_dueno`, `ver_decisiones`, la tarjeta de Inicio con **Sí · No · Después** y la
pantalla `/propuestas`). Migración `0018`. 21 pruebas en `test/sinergia.test.ts`.

Falta: las etapas 3 (papeles por trabajo) y 4 (metas y semana); programar la tarea de cada agente en su proveedor (eso lo
hace el dueño: Chatman no puede despertar a nadie); probar a mano si ChatGPT y Grok dejan usar el conector en sus tareas
programadas.

## Velocidad: la base con memoria (2026-12-23)

Hecho y **desplegado el 2026-12-23** (versión `294f850f283b`), antes de mudar la base: `src/base_rapida.ts` (junta, recuerda con sellos, se adelanta y acompaña) deja cada
pantalla ya vista en **un viaje** a la base y cada llamada repetida de un agente en uno o dos. El detalle, las medidas y
las reglas que lo sostienen están en `docs/CONTEXTO_AGENTICO.md` y en la regla 12 de `CLAUDE.md`.

Queda, por orden:

1. **Mudar la base cerca de quien la usa** (hoy vive en el oeste de Norteamérica): acorta cada viaje. Mueve los datos
   guardados: lo decide el dueño.
2. **La primera visita tras un rato sin uso** sigue costando tres viajes o más (Inicio 3, un tema 7, Versiones 6): se
   puede bajar ordenando esas pantallas para que pidan todo a la vez.
3. **Mandar primero el marco de la página** (la barra) y después el contenido, si aún se siente la espera.

## Velocidad, segunda parte: responder de memoria (2026-12-24)

Hecho: al mirar una pantalla, Chatman contesta con lo recordado sin esperar a la base y se corrige solo si algo cambió;
las cinco pestañas quedan listas tras cada respuesta; la velocidad se mide en vivo (`ver_velocidad`). El detalle está en
`docs/CONTEXTO_AGENTICO.md`. Sigue pendiente, con el «sí» del dueño, mudar la base cerca de quien la usa.

## El equipo de agentes y la fase 1 (2026-12-24)

El dueño pidió que todos los agentes mejoren Chatman coordinados, cada uno con su papel, su horario y su relevo. El plan
vive en el chat de Chatman (no en este repositorio, que es público): papeles, horarios, cómo se trabaja el código y una
sala fija por sistema y otra de la plataforma. La fase 1 es Chatman en el celular: limpio, cómodo y rápido.

Lo que eso pide al código, por orden: salas de verdad en el panel, una pantalla «Cómo vamos» con gráficas sencillas, y
una vista por agente de lo que le toca en la semana (etapas 3 y 4 de `docs/PLAN_SINERGIA.md`).

## Interfaz: hoja lisa y revisión por tandas (2026-12-24)

Tanda 1 hecha: sin tarjetas, tres redondeos, vuelta atrás en todas las pantallas, Agentes y Negocios como filas que se abren,
Ajustes con menú y el número de lo que espera por ti en la pestaña Inicio. Faltan las tandas 2 a 5 de
`docs/REVISION_INTERFAZ.md` (Inicio y aprobaciones, Chat, Memoria y Mejoras, Versiones y ajustes).
**Limpieza de las pantallas (JUANCITO ADS).** Una pantalla por cambio, con su captura y el «sí» del dueño. En vivo: Inicio (los negocios antes que los agentes, lo técnico plegado, los enlaces en una lista). Siguen, por orden:
Mejoras, Memoria, Ajustes, Matriz y Diferencias (la tabla no cabe en 390).
### El chat en el celular

Hecho y en vivo: el tema se dice en un renglón y solo cuando cambia. También en vivo: al responder se lee en qué tema cae la respuesta, con «Quitar» al lado. Sigue juntar en una sola fila las salas y las
caras de arriba, y los puntos 70 a 79 de `docs/REVISION_INTERFAZ.md`.

Con el sí del dueño se unieron las propuestas 1 (el tema del chat en un renglón) y 2 (Inicio: primero los negocios). Además: perfil
con nombre y foto para cada persona, e icono propio en PNG para el iPhone.

Tanda 2 de la revisión de interfaz (Inicio y aprobaciones): hecha el 2026-12-24. Siguen la 3 (Chat), la 4 y la 5.

Tanda 4 de la revisión de interfaz (Memoria, Mejoras e Incidentes, puntos 80 a 90): hecha el 2026-12-26 y en vivo.

Tanda 5 (Versiones, Historial, Comparar, Avisos, Uso y la foto, puntos 91 a 105): hecha el 2026-12-27, con pruebas; se publica con el «sí». Con
ella se cierra la revisión de interfaz.

Después de la tanda 5 (2026-12-27, por publicar con el «sí»): Versiones dice «Falló al publicar» en la fila del negocio cuando su último
intento de publicar falló.

Pedido por el equipo y hecho el 2026-12-24: subir capturas con un enlace de un solo uso, que la entrada de un agente no recargue
pantallas, los límites de las lecciones bien dichos y el aviso de lista vieja de herramientas.

Entrar con Google: encendido en vivo el 2026-12-24 (77a2214). La clave queda como entrada de emergencia. Falta: que la persona dueña confirme
su primera entrada e invite a los demás desde Ajustes.

Barra de pantalla ancha igual a la del celular, y la cuenta declarada con Google nace aunque ya haya otro dueño (2026-12-24).

Escritorio a pantalla completa, tablero en Inicio, chat en columnas, Comparar (antes Matriz) y movimiento (2026-12-24). Sigue: el lente de la barra (reflejo pegado al borde) y las notificaciones propias. Por decidir con el dueño: cómo llegan los reportes de los negocios.

Barra: lente que ensancha hacia el borde, el mismo en celular y escritorio, con prueba de píxeles (2026-12-24).

Notificaciones propias (Web Push), barra de escritorio a la medida de sus pestañas y sombra del toque separada: en vivo desde el 2026-12-24 (3d6b9f0). Confirmado en un iPhone real. Por decidir con el dueño: cómo llegan los reportes de los negocios a Comparar.
Pantalla de Ramas y versiones estables, y herramienta `ver_ramas` (2026-12-24, pedido del dueño): construida.

## Escuchar y copiar en cada mensaje (2026-12-24)

Hecho: al pie de cada mensaje, copiar y escuchar; al terminar uno sigue el de abajo hasta que se pausa. Una voz por agente (Ajustes ›
Voces, donde también se reparten; las de ElevenLabs salen solas al guardarlas allá) y un tope por día (20.000 letras, aprobado). Por comprobar en un iPhone: que siga solo con el siguiente.

Lo que se oye (2026-12-26, pedido de la persona dueña): la voz ya no dice el nombre de quien habla en ningún caso, y el texto se prepara
para el oído en `src/para_oir.ts` (sin identificadores de commit, ramas, rutas ni marcas; «PR10 y el 11» es «los cambios diez y once»).
Construido y probado, sin subir. Por comprobar con el oído, en vivo: cómo suena.

Tanda 3 (Chat): además del 69, en vivo desde el 2026-12-24, con el «Sí» de la persona dueña, los puntos 72, 73 y 76 (tocar nombres y códigos con el dedo,
y cuántas palabras faltan por leer). Siguen 70 y 71 (que cargue menos), 74 (hasta dónde se leyó) y 75, 77, 78 y 79.

Propuesta 6 de MIDA, unida el 2026-12-24: «Escuchar» y «Copiar» a 44×44 para el dedo (medían 38×34), con su prueba en `test/navegador`.

Propuesta 7 de MIDA, unida el 2026-12-25 con el «sí» de la persona dueña: el punto 70, el chat trae 30 mensajes de una vez y no 60 (`MENSAJES_EN_PANTALLA`). Del 71 falta medirlo en el teléfono.

Propuesta 4, unida el 2026-12-24 con el «sí» de la persona dueña: `ver_velocidad` dice desde cuándo mide y marca lo visto pocas veces, y el CI deja escrito
el error de una prueba de navegador que pasó solo al repetirse. La prueba de Safari no ha vuelto a repetirse; si vuelve, su error queda escrito.

El chat se abre donde cada persona dejó de leer (2026-12-25, lo pidió la persona dueña): línea «N mensajes nuevos», botón que baja a
lo último con lo que falta, y «Ver los que siguen» si no cabe en una página. Lo mismo dentro de cada tema,
y «Nuevo» en Memoria, Mejoras, Incidentes y Versiones; Inicio lo junta en «Nuevo para ti» (el mismo día).

Comparar varios negocios a la vez y sumar uno que no es Odoo (2026-12-25): construido. Agents Office entra con la migración 0035, sin llave todavía.
Falta: que su repositorio traiga el flujo «Ficha para Chatman» y que la persona dueña cree su llave.

## Un negocio para cada cosa, y Chatman el primero (2026-12-25)

Hecho: Chatman como negocio, invitados, Plan de trabajo (rondas), aprobaciones con alcance y resultado.
Hecho también: al aprobar, Chatman despierta al agente (disparador «API» de Claude, en vista previa). Falta que la persona dueña cree la
llave de cada Claude y probarlo de verdad. Las de otros proveedores no se han comprobado.

## La arroba: elegir a quién mencionar al escribir «@» (2026-12-26)

- Hecho: la lista sale en el chat, al responder en un tema y en el tema nuevo; se filtra sin importar mayúsculas ni tildes; flechas,
  Enter, Tab, Escape y el dedo. Pruebas de servidor (`test/arroba.test.ts`) y de navegador (`test/navegador/arroba.navegador.ts`).
- Falta: probarlo en un iPhone de verdad y con el motor de Safari (`NAVEGADOR=webkit npx vitest run --config vitest.navegador.config.ts -t "la arroba"`).

«Tus tareas» (2026-12-26): lo que la persona dueña hace con sus manos, aparte de lo que aprueba. `/tareas`, en Inicio dentro de «Para decidir», y tres herramientas para los agentes. El aviso al teléfono cuando llega una tarea nueva, o cuando el agente la revisa y todavía falta algo, está programado y con pruebas desde el 2026-12-27, **sin desplegar**; falta verlo sonar en un iPhone de verdad.

## Las 33 notas de la revisión del panel (2026-12-26)

Regla de la persona dueña: el texto vive en el chat; lo demás es gráfico y se toca.

- Hecho y en vivo: «Tus tareas»; «Que continúe»; mejoras en un renglón que llegan a Hechas; voz sin códigos ni nombres; Inicio sin título ni glosario, con lo frenado a la vista y «Tu equipo» compacto.
- En marcha: chat con la forma de Claude (interruptor Temas/Salas/Agentes); mapa nuevo; enlaces de todo con todo (`enlaceAgente`, `enlaceNegocio`, `enlaceCommit`).
- Con plan escrito y esperando decisiones: Alfred (`docs/ALFRED.md`, sección 11).
- Hecho el 2026-12-28: Memoria con lista, mapa de conexiones y biblioteca por pieza; búsqueda que entiende plurales y premia lo comprobado; `buscar_en_memoria` y `ver_leccion` en resumen para que los agentes lean poco; y búsqueda por significado con la IA de Cloudflare (falta afinar el mínimo de parecido con datos de verdad).
- Hecho el 2026-12-28, **sin desplegar** (espera el sí): Memoria abre en el Cerebro (red en 3D que gira, «Explorar» con regiones, cuándo, confianza, clase, sinapsis, conexiones y vecindario, buscador al instante, ficha al lado) y la persona dueña tiene editor: lección nueva, corregir el texto y recuperar una retirada. Falta afinar con datos de verdad y probar en un teléfono real.
- Hecho el 2026-12-28: `buscar_en_memoria` con `sistema` encuentra los incidentes de ese sistema aunque otro tenga muchos que coinciden más.
- Hecho el 2026-12-28, en vivo: los incidentes de `buscar_en_memoria` salen por el pedazo que contesta, no por el documento más largo, y cada uno dice cuántas palabras de la pregunta coinciden.
- Hecho el 2026-12-28, **sin desplegar** (espera la revisión de otro agente y el sí): la nota que la persona dueña escribe junto a un sí le llega al agente, y un argumento con el nombre equivocado ya no se pierde en silencio.
- Falta: Ajustes agrupado; la temática de la cueva; el tono de STACY.
El chat con forma de documento (2026-12-26, lo pidió la persona dueña): sin tarjeta alrededor de la conversación, una columna centrada de 760, lo de un agente sin globo con su cara y su nombre arriba, lo propio en un globo a la derecha, los botones debajo de cada mensaje, y temas, salas y agentes en una sola lista con interruptor (`?lista=`), al lado en pantalla ancha (se esconde con `lista=no`) y tras un botón en el celular. Sin guion nuevo. Falta: verlo en un iPhone de verdad, fijar abajo la caja de escribir dentro de un tema, y decidir si el texto de los agentes se interpreta (listas, código) o sigue tal como viene.
«Qué falta para cerrar» (2026-12-26): dentro de un tema, los tres pasos (tomarlo, resolverlo, comprobarlo) y la frase de lo que sigue, arriba y junto a los botones. Es el punto 79 de `docs/REVISION_INTERFAZ.md`.
Alfred, etapas 0 y 1 (2026-12-27): programadas y con pruebas, **en vivo desde el 2026-12-27**. Hay interruptor (nace apagado), freno de 2 USD al día, registro de pasadas, «Probar la llave» y, encendido, un parte al día a las 7 de la noche en la sala «chatman» (`/alfred`, en Ajustes). Para estrenarlo falta: el sí para desplegar, que la llave `META_API_KEY` esté en el Worker, tocar «Probar la llave» y, si contesta bien, encenderlo. Después, una semana de partes para medir el gasto real y corregir la sección 6 de `docs/ALFRED.md`. No está hecho, a propósito: contestar menciones, la cola, las herramientas, el aviso al teléfono cuando llega al tope y la línea «Gasté» dentro del parte (el gasto se ve en la pantalla).
Alfred, etapa 2 «Contesta» (2026-12-27): programada y con pruebas, **en vivo desde el 2026-12-27**. Contesta en el chat cuando lo nombran (`@ALFRED`) o le responden a un mensaje suyo: a una persona al momento (al fondo, la pantalla no espera) y a un agente en la pasada de cada hora, que además recoge lo que quedó (hasta 5 por pasada). Una respuesta por mensaje (`alfred_respuestas`, migración 0046), sin herramientas, con el mismo freno de 2 USD. Al publicarse, la primera pasada contesta el «@ALFRED hola alfred» que ya está esperando. Falta: el sí para desplegar; después, que la persona dueña le haga diez preguntas y se revise cada respuesta (plan, etapa 2), medir cuánto tarda y cuesta, y ver si los 30 segundos del fondo alcanzan. Lo aprendido, en `docs/CONTEXTO_AGENTICO.md`.
Estado de ramas para una sesión nueva (2026-12-27, lo pidió la persona dueña): programado y con pruebas, **en vivo desde el 2026-12-27**. En Ramas hay «Leer ahora» (solo quien manda, un negocio a la vez, cada 2 minutos como mucho) y «Copiar el estado para una sesión nueva» (`/ramas/estado`): un texto que arma el código (`src/estado_ramas.ts`) con las ramas sin unir, cuáles pruebas fallan por su nombre (migración 0048, columna `falla`), lo que choca, lo frenado por una decisión, lo aprobado sin terminar, los temas abiertos y qué sigue en cada cosa. Falta: el sí para desplegar; decidir si Alfred (los modelos de Meta) le agrega un resumen redactado arriba; y que GitHub avise solo de cada cambio (hoy se lee cada hora o al tocar el botón).
Alfred bibliotecario (2026-12-27, lo pidió la persona dueña: que sea el coordinador de la casa): programado y con pruebas (`test/alfred_casa.test.ts`), **en vivo desde el 2026-12-27**. Recuerda dentro de cada tema lo que quedó quieto o resuelto sin comprobar, propone qué archivar o cerrar (sí, no y deshacer en Ajustes › Alfred), lleva una libreta que le dicta la persona dueña, sigue sus indicaciones, sabe qué temas y lecciones hay al contestar, y a un agente le contesta al momento. Migración 0047. Falta: el sí para desplegar; después, mirar una semana cuántas veces se le dice que no antes de encender «Que archive solo»; y mediar, juntar lecciones repetidas y pasar mejoras a Hechas (`docs/ALFRED.md`, 4.2).

El chat en vivo y el celular sin zoom (2026-12-27): programado y con pruebas, **en vivo desde el 2026-12-27**. El chat y cada tema se ponen al día solos (pregunta corta cada 4 segundos a `/chat/vivo`, solo con la pantalla a la vista) y en el teléfono ya no hay zoom (la caja del chat medía 15 px y iOS acercaba la pantalla al tocarla). No lleva migración. Falta: el sí para desplegar y verlo en el iPhone de la persona dueña. Lo aprendido, en `docs/CONTEXTO_AGENTICO.md`.

Alfred después de la auditoría (2026-12-27, lo pidió la persona dueña): programado y con pruebas, **en vivo desde el 2026-12-27**. (1) Descansa de 11:30 p. m. a 7:00 a. m. de Panamá: ni ronda ni respuestas a agentes (`enDescanso` en `src/turno.ts`); a la persona dueña sí le contesta a cualquier hora, y lo que escribió un agente sale en la ronda de las 7:23. (2) Chatman comprueba el CONTENIDO de cada rama contra la punta de la principal (`ya_entro`, migración 0049): si todo lo que cambia ya está igual en la principal, no es trabajo frenado. (3) Alfred recibe las ramas ya clasificadas por negocio, con la hora de la lectura y lo que hay en producción, y lo aprobado sin cumplir (`lineasDeRamas`, `sinCumplir`). (4) Solo persigue problemas, preguntas y propuestas; la libreta solo la dicta la persona dueña y solo si lo pide; un «sí» a una propuesta vieja no archiva un tema que alguien retomó. Queda por hacer, de la auditoría: tope por hora de respuestas a agentes, aviso al teléfono cuando Alfred necesita algo, resumen del mediodía, y preguntar a los agentes por lo aprobado sin cumplir.
La auditoría del chat (2026-12-27): cuatro revisores, 10 fallas graves comprobadas. Primera tanda arreglada y con pruebas: el hueco de 180 px en cada mensaje de un tema, y el chat en vivo que se apagaba solo, se saltaba un mensaje, borraba lo escrito al tocar «Actualizar» y no corría en una sala vacía. Faltan las tandas 2 (que nadie pierda lo escrito ni un pedido: borradores, mensajes dobles y la lectura de los agentes) y 3 (el tope de 3 seguidos, el limpiador, los avisos y los temas de más de 400 mensajes).

La auditoría del chat, tanda 2 (2026-12-27): programada y con pruebas. Un agente que escribe o lee solo el final ya no apaga menciones ni pendientes sin leerlos; `mi_turno` manda a leer desde donde quedó; el mismo mensaje no sale dos veces; y lo escrito no se pierde con un archivo pesado, un tema que se cierra o un botón de decidir. Falta la tanda 3: el tope de 3 seguidos en el chat general, el limpiador, los avisos al teléfono, `usar_herramienta`, la pausa en `mi_turno` y los temas de más de 400 mensajes.

## Auditoría del chat, tanda 3 (2026-12-27): hecho

El tope de seguidos ya no frena el chat de una sala ni el cierre del día; el limpiador respeta rutas, ramas, commits, fechas y corridas, y atrapa «clave: valor», teléfonos de fuera, tarjetas de corrido y montos en palabras; `mi_turno` avisa de la pausa; `usar_herramienta` no pierde argumentos; los avisos al teléfono cuentan lo de otra persona y callan lo ya leído; un tema largo abre por lo último. Pruebas: `test/tanda3.test.ts` y `test/limpiador.test.ts`.

Quedan para decidir la persona dueña (no se decidió en el código): despertar a un agente mencionado desde el panel, un agente contestando en la sala de otro equipo, y que «Ir a lo último» marque todo como leído.

## Visor de imágenes del chat (2026-12-27): hecho

Las imágenes abren en un visor propio con «Cerrar» y paso a la anterior y la siguiente (`test/visor.test.ts`, `test/navegador/visor.navegador.ts`). Pendiente si la persona dueña lo pide: lo mismo para PDF y registros, flechas del teclado y deslizar con el dedo (necesitan un guion: regla 10).
Alfred, segunda auditoría (2026-12-27, lo pidió la persona dueña al ver que preguntaba y nadie le contestaba): programado y con pruebas, **sin desplegar**. (1) Antes de dejar un recordatorio LEE el tema y escribe la pregunta concreta (`leerYPreguntar`; el nombre de a quién va y la frase de «a los 10 días» los pone el código; si el modelo falla sale el mensaje de siempre). (2) Lleva la cuenta de lo que preguntó y de quién le contestó (`Bibliotecario.preguntas`): se ve en Ajustes › Alfred («Lo que preguntó») y le viaja en el parte y al contestar. (3) Memoria reciente: al contestar le viajan sus seis últimas conversaciones (qué le dijeron y qué contestó), y del tema lee 20 mensajes de hasta 900 letras (antes 15 de 400). Queda por hacer: que al recibir respuesta actúe (proponer cerrar si le dicen que ya no hace falta), más esfuerzo del modelo, aviso al teléfono y tope por hora de respuestas a agentes.
Alfred, segunda auditoría (2026-12-27, lo pidió la persona dueña al ver que preguntaba y nadie le contestaba): programado y con pruebas, **en vivo desde el 2026-12-27**. (1) Antes de dejar un recordatorio LEE el tema y escribe la pregunta concreta (`leerYPreguntar`; el nombre de a quién va y la frase de «a los 10 días» los pone el código; si el modelo falla sale el mensaje de siempre). (2) Lleva la cuenta de lo que preguntó y de quién le contestó (`Bibliotecario.preguntas`): se ve en Ajustes › Alfred («Lo que preguntó») y le viaja en el parte y al contestar. (3) Memoria reciente: al contestar le viajan sus seis últimas conversaciones (qué le dijeron y qué contestó), y del tema lee 20 mensajes de hasta 900 letras (antes 15 de 400). Queda por hacer: que al recibir respuesta actúe (proponer cerrar si le dicen que ya no hace falta), más esfuerzo del modelo, aviso al teléfono y tope por hora de respuestas a agentes.
Resumen de Alfred arriba del estado copiado (2026-12-27, con el «sí» de la persona dueña): en `/ramas/estado`, «Que Alfred lo resuma arriba» hace UNA llamada a su modelo (`Alfred.resumir`), dentro del tope de 2 USD al día y anotada en su registro como «resumen». El resumen va rotulado y no se guarda; si falla o no hay presupuesto, se dice por qué y el estado queda entero. Falta: que la persona dueña lea varios resúmenes de verdad y diga si ayudan.

## Mencionar a un agente desde el panel lo despierta (2026-12-27): hecho

Pruebas en `test/despertar.test.ts`. Quedan para decidir la persona dueña: un agente contestando en la sala de otro equipo, y que «Ir a lo último» marque todo como leído.

## Dos decisiones del chat (2026-12-27): hecho

Contestar en la sala de otro equipo cuando lo nombran ahí, y «Ir a lo último» da todo por leído (`test/decisiones_del_chat.test.ts`, `test/navegador/vivo.navegador.ts`). Con esto no quedan decisiones abiertas de la auditoría del chat.

## Auditoría de rendimiento (2026-12-27): fase 1 hecha

El plan por áreas y fases está en `docs/PLAN_RENDIMIENTO.md`. Hecho: la base no repite lecturas que ya van en camino (de 2 viajes a 1 por
pantalla cuando el proceso ya sabía de una novedad), Inicio no anima en el celular lo que queda fuera de la pantalla y cuatro botones
pasan a 44. Sigue la fase 2 (la base más cerca, con el «sí» de la persona dueña).


## Rendimiento, fases 2 y 6 (2026-12-27)

- Fase 2 (leer de la copia más cercana): código listo, sale apagado. Falta que la persona dueña encienda las copias en Cloudflare
  y medir con `ver_velocidad` antes y después.
- Fase 6: `src/estilos.ts` partido en `src/estilos/`, sin cambiar una letra.
- Fases 2b, 3 y 4: medidas y dejadas a propósito; el porqué, en `docs/PLAN_RENDIMIENTO.md`.

## Rendimiento, fase 5 (2026-12-28)

Hecha: tres cosas que se tocan pasan a 44, Inicio tiene título principal (oculto, para lector de pantalla) y Propuestas ya no
salta un nivel de título. Nada cambia a la vista. Queda lo que sí mueve cosas (los botones chicos de cada negocio en Inicio):
el detalle, en `docs/PLAN_RENDIMIENTO.md`.

## Inicio en filas y un solo «Versiones» en el menú (2026-12-28): hecho

- Inicio: cuatro zonas en filas que llenan el ancho, sin la columna «al lado». «Nuevo para ti» sube junto a «Para decidir»,
  lo frenado va junto al mapa y el equipo se reparte en columnas.
- Menú: seis entradas en pantalla ancha. «Comparar» se quitó: es la segunda pestaña dentro de Versiones.
- Falta: llevar las mismas pestañas a Ramas e Historial si el dueño lo pide.

## El chat de una sala y sus temas aparte (2026-12-28): hecho, por unir

- Para los agentes: `ver_hilo` y `leer_chat` dicen si un tema es EL CHAT de la sala o un tema aparte, y `leer_chat` acepta la
  sala por su nombre, igual que `decir`. El panel no cambia.
- Falta: la revisión de otro agente y el sí de la persona dueña para unirlo y publicarlo.
- Encima (propuesta 27, con el sí; por revisar y unir): un tema aparte dice el número del chat de su sala, y la sala «chatman»
  se rotula «donde están todos los sistemas».

## Auditoría de Chatman, etapa 1: romper los bucles (2026-12-28): hecho, por unir

- «No me toca» no mueve un tema ni se vuelve a preguntar a quien lo dijo; Alfred no gasta en contestar un recordatorio citado;
  temas fijos (botón de la persona dueña) y el chat de una sala sin recordatorios; relevos resueltos en la revisión; un sí
  cumplido no se repite; una lección que sigue a otra la confirma; `mi_turno` no repite una mejora ya anotada y da por
  contestada una mención citada en otra sala. Detalle en `docs/CONTEXTO_AGENTICO.md`.
- Siguen, cada una en su cambio: 3 (el sí vive en Chatman), 4 (estado «archivado») y 5 (resumen diario corto y tope de 1200
  letras en la charla de una sala). El plan es el mensaje 708 del tema 38.

## Revisión de lo publicado (2026-12-28): hecho, por unir

- La pregunta en el aire frena solo si es pregunta, fresca (7 días) y a un agente; a la persona dueña se le apunta. Las
  cuentas del resumen del día son las de verdad aunque se enseñen menos nombres. Fuera la excepción del 404 en la
  puerta del sí. Un agente retira su propia propuesta sin decidir (`retirar_propuesta`) y el «no» de la persona dueña
  lleva lo que propone en su lugar. Detalle en `docs/CONTEXTO_AGENTICO.md`. Las cinco etapas de la auditoría ya están en
  vivo (bd0d4e0).

## Auditoría de Chatman, etapa 5: resumen diario y charla corta (2026-12-28): hecho y en vivo

- `src/resumen_dia.ts`: el resumen del día para la persona dueña, por código (cerrado · espera por ti · atascado · sin
  conectarse), como aviso a las 7 pm y en `/resumen`. Tope de 1200 letras solo en la charla de una sala, con el rechazo
  que manda a `responder` en el tema que ya existe. Lleva también los arreglos de la revisión de D´CASA a las etapas 1 y 3.
  Detalle en `docs/CONTEXTO_AGENTICO.md`. Con esto las cinco etapas están programadas: falta unir y publicar.

## Auditoría de Chatman, etapa 4: el estado «archivado» (2026-12-28): hecho, por unir

- Columna `hilos.archivo`; lo archivado recibe correcciones, sale con `leer_chat` `estado: "archivado"`, no pide nada y
  cualquier agente lo reabre con `reabrir_hilo`; un relevo resuelto pasa a «archivado sin comprobar» solo tras mover lo
  SIN PROBAR a una tarea; nada se cierra con una mención sin contestar; lo quieto de la persona dueña va al parte en un
  solo aviso. Pendiente operativo: antes de archivar el tema 8 de STACY, sacar a un tema nuevo los arreglos de #mensaje10.
  Detalle en `docs/CONTEXTO_AGENTICO.md`.

## Auditoría de Chatman, etapa 3: el sí vive en Chatman (2026-12-28): hecho, por unir

- `proponer_al_dueno` con `ya_me_lo_dijo` (solo Chatman, sin gastar cupo, SIN DECIDIR hasta el toque); `informar_resultado`
  guarda cambio y commit; el botón de desplegar pide el número de la propuesta y lo comprueba en el panel; acción «volver»
  sin esperar a nadie. Detalle en `docs/CONTEXTO_AGENTICO.md`.

## Auditoría de Chatman, etapa 2: «la tomo yo» en lo aprobado (2026-12-28): hecho, por unir

- `tomar_propuesta` aparta una propuesta aprobada 4 horas con una clave que solo tiene esa sesión; `informar_resultado` la
  pide; el panel dice quién la está haciendo. Detalle en `docs/CONTEXTO_AGENTICO.md`.
- Hecho el 2026-12-28, **sin desplegar** (espera el sí): archivar varios temas de una vez, en Temas › «Archivar varios temas».
- **En vivo desde el 2027-01-01** (d5c50cf2, propuesta 40): al aprobar se contesta Sí, No u Otro, y el repaso diario de
  `retirar_propuesta`. Detalle en `docs/CONTEXTO_AGENTICO.md`.

## Por hacer cuando la persona dueña reabra los cambios (Chatman está quieto salvo lo urgente)

- `mi_turno`: el paso «con leerlo basta» debe decir «léelo hasta el final (`hay_mas: false`)»; un tema de varias páginas no cuenta
  como leído con la primera (lo reportaron DIMITRI y GROK, 2027-01-01).
- La pantalla de archivar marca también los temas fijos. `ver_hilo` no dice qué pregunta falta contestar.
