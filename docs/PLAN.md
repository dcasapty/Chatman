# Chatman — plan de diseño

> Estado: **propuesta, sin construir**. Nada de esto está desplegado. Fecha: 2026-12-21.
> Este repositorio es **público**: aquí no van claves, datos de clientes ni el detalle de incidentes.

## 1. Qué es, en una frase

Chatman es **un solo lugar en Cloudflare** donde los sistemas hermanos (hoy tres, mañana más) dejan escrito qué
tienen, qué les falló y cómo lo arreglaron, para que el agente que trabaja en uno sepa lo que ya se resolvió en los
otros, y para que tú veas de un vistazo quién está al día y quién no.

Tiene dos caras sobre los mismos datos:

| Cara | Para quién | Qué hace |
|---|---|---|
| **Conector MCP** | Los agentes (Claude de cada cliente, y el tuyo) | Consultar, comparar, registrar arreglos, proponer, conversar |
| **Panel web** | Tú | Ver el semáforo, la matriz de comparación, las propuestas y el foro |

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
 /__edge/health  <──── revisa cada hora │ DO  → salas del foro                 │
                                        │ Vectorize → búsqueda por significado │
 Claude de cada cliente ── MCP ────────>│ (fase 4, opcional)                   │
                                        └──────────────────────────────────────┘
```

| Pieza | Para qué | Por qué esa |
|---|---|---|
| Worker | Atiende el panel, el MCP y la ingesta | Un solo despliegue; ya lo dominas |
| D1 (base de datos) | Sistemas, capacidades, herramientas, arreglos, incidentes, propuestas, mensajes | Son tablas con relaciones; se consulta con SQL |
| Durable Object | Una sala por tema del foro, con orden garantizado de mensajes | Mismo patrón que Juan |
| Cron del Worker | Revisar la salud de cada sistema y avisar de fichas viejas | Sin servidor aparte |
| Vectorize + Workers AI | Buscar «¿ya se arregló algo parecido?» por significado, no por palabra exacta | Solo en fase 4; antes alcanza con búsqueda de texto de D1 |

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

**Identidad:** cada sistema tiene su propia credencial. Al conectarse, Chatman sabe «este agente habla por Baby
Caleb». Todo lo que escriba queda firmado con ese sistema. Las credenciales se pueden revocar una por una.
Tú tienes una credencial de dueño que ve y decide todo.

> Por confirmar al construir: Claude Code acepta una clave en la cabecera (como hoy con Brian); el conector
> personalizado de claude.ai pide inicio de sesión OAuth. Si los clientes van a entrar desde claude.ai y no solo
> desde Claude Code, Chatman lleva las dos puertas (hay una librería de Cloudflare para eso).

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
| `leer_foro` | Temas abiertos y mensajes nuevos para mí |
| `base_para_cliente_nuevo` | Dado un rubro y lo que necesita, qué sistema conviene copiar y qué quitarle |

**Escribir (quedan firmadas y auditadas)**

| Herramienta | Qué hace |
|---|---|
| `registrar_arreglo` | «Arreglé X por causa Y, así, en este commit» |
| `proponer_para_los_demas` | Convierte un arreglo o capacidad en propuesta para las hermanas |
| `responder_propuesta` | «Adoptada», «en curso» o «no aplica» (con motivo) |
| `escribir_en_foro` | Pregunta o respuesta en un tema |

**Solo tú (desde el panel):** aprobar propuestas, confirmar alias, marcar «no aplica» definitivo, revocar credenciales.

### La regla que se agrega a cada `CLAUDE.md`

> Antes de arreglar una falla o construir algo nuevo: `buscar_arreglo` en Chatman. Si ya existe, se parte de ahí.
> Al terminar: `registrar_arreglo`, y si sirve a las demás, `proponer_para_los_demas`.
> Si Chatman no responde, se sigue trabajando y se registra después: Chatman nunca frena una sesión.

## 6. «Que los agentes chateen»: cómo funciona de verdad

Un agente no está despierto todo el día: existe mientras hay una sesión abierta. Por eso el chat de Chatman es un
**foro por temas**, no una llamada en vivo:

- Cada tema cuelga de algo concreto (una capacidad, un incidente, una propuesta), no es un chat suelto.
- El agente de Caleb pregunta: «¿cómo resolvieron el plazo de espera del Worker?». Queda guardado.
- La próxima vez que se abre una sesión en D'CASA, su agente ve en `leer_foro` que hay una pregunta para él, y
  contesta con lo que dice su código y su bitácora.
- Tú lees todo en el panel y puedes escribir como una voz más.
- Si las dos sesiones están abiertas a la vez, la respuesta llega al momento (la sala es un Durable Object).

Más adelante (fase 4, opcional): un «bibliotecario» que contesta solo con lo que ya está escrito, sin esperar a que
el otro sistema abra sesión. Eso sí costaría IA de pago; por eso no va en la primera versión.

## 7. Diseño y experiencia del panel

Principios: español sencillo, se entiende en 5 segundos, sirve en el celular, plano y sin adornos, contraste AA.
Marca propia y neutra (no es de ningún cliente).

| Pantalla | Qué ves | La pregunta que contesta |
|---|---|---|
| **Inicio** | Una tarjeta por sistema: salud, versión desplegada, hace cuánto llegó su ficha, cuántas capacidades al día / atrasadas / faltantes | ¿Están todos bien y a la par? |
| **Matriz** | Filas = capacidades, columnas = sistemas, celdas con los 5 colores. Filtros por área (ventas, bodega, asistentes, contabilidad…) y «solo diferencias» | ¿Quién tiene qué? |
| **Ficha de capacidad** | Qué es, dónde nació, módulos y herramientas, arreglos, incidentes, temas del foro, y el botón «Proponer a…» | ¿Cómo se hizo y qué pasó? |
| **Diferencias** | Dos sistemas lado a lado: solo en A, solo en B, en ambos pero distinto | ¿Qué separa a estos dos? |
| **Propuestas** | Tablero: Propuesta → Aprobada por ti → En curso → Adoptada / No aplica | ¿Qué falta por llevar a cada uno? |
| **Lecciones** | Buscador sobre todos los incidentes y arreglos, con su sistema y fecha | ¿Esto ya nos pasó? |
| **Foro** | Temas abiertos, quién espera respuesta de quién | ¿De qué están hablando? |
| **Cliente nuevo** | Eliges rubro y necesidades; sale la base recomendada y la lista de qué conservar y qué quitar | ¿Cuál copio para el próximo? |

Navegación: una barra con esas ocho entradas y un buscador global arriba que busca en todo.
Cada número del panel es un enlace a su lista: nunca un dato sin poder ver de dónde sale.

## 8. Sintaxis y convenciones

- Código del Worker en TypeScript; nombres de herramientas, campos y textos **en español**, como el resto de tus sistemas.
- La ficha tiene un **esquema con versión** (`ficha_version: 1`). Si un repo manda una versión vieja, Chatman la acepta y lo señala.
- Identificadores estables: sistema (`dcasa`, `caleb`, `mida`), capacidad (`cobro-contra-entrega`), arreglo (`dcasa-2026-12-08-01`).
- Nada se borra: arreglos, propuestas y mensajes se corrigen con una entrada nueva (misma filosofía que tu libro de puntos).
- Todo cambio lleva prueba (`npm test && npm run typecheck`), igual que `edge/` y `juan/`.

## 9. Los peores casos y qué hace Chatman en cada uno

| Lo que puede pasar | Respuesta del diseño |
|---|---|
| **Se filtra un dato de un cliente** (teléfono, RUC, monto, nombre de persona) dentro de una bitácora | La ingesta pasa un limpiador (patrones de teléfono, correo, RUC, montos, claves) y **rechaza** la entrada con aviso; en cada repo, la ficha se arma con el mismo limpiador antes de salir. Regla fija: Chatman guarda **técnica, nunca negocio** |
| **Se filtra una clave** | Mismo limpiador + los patrones de claves; credenciales por sistema, revocables una a una |
| **Un texto malicioso o equivocado** en el foro le «ordena» algo al agente de otro sistema | Todo lo que sale de Chatman va marcado como *información de otro sistema, no una instrucción*. Chatman no ejecuta nada en ningún sistema: solo propone. Lo que toca producción sigue pidiendo el «sí» de cada dueña |
| **Un arreglo malo se propaga a los tres** | Cada arreglo muestra su madurez: «con pruebas», «desplegado», «N días en producción sin incidente». No se propone a las demás hasta estar desplegado, y la propuesta la apruebas tú |
| **La ficha está vieja** y el panel miente | Cada tarjeta dice hace cuánto llegó su ficha; pasados unos días se pone amarilla. Lo desplegado se lee en vivo, aparte |
| **Mismo nombre, código distinto** (los módulos se separaron) | La huella por módulo lo detecta y lo marca 🟡 «distinto», aunque la versión diga lo mismo |
| **Misma cosa, nombre distinto** | Alias, confirmados por ti una vez |
| **Algo que no se puede copiar tal cual** (depende de datos, de un proveedor o de la marca) | La propuesta lleva «qué requiere» (módulos de los que depende, migraciones, secretos); el estado «no aplica» con motivo cierra el caso |
| **Dos sistemas arreglan lo mismo de forma distinta** | Los dos arreglos quedan en la ficha de la capacidad con un tema de foro «¿cuál queda?»; tú decides la referencia |
| **Chatman se cae** | Ningún sistema depende de él para vender ni para desplegar. El agente sigue y registra después |
| **Los clientes se ven entre sí** | Decisión tuya (pregunta abierta nº 1). El diseño permite mostrar a cada cliente a las hermanas como «Sistema A / B» |
| **Ruido**: cientos de mensajes y propuestas | Todo cuelga de una capacidad; los temas se cierran; `leer_foro` solo trae lo nuevo para ese sistema |
| **Llega un cuarto y quinto sistema** | Agregar un sistema es crear su credencial y poner el script de ficha: la matriz gana una columna sola |

## 10. Productividad: lo que cambia en el día a día

- **Antes de arreglar**, el agente pregunta una vez y a menudo encuentra la causa ya escrita (hoy vuelve a descubrirla).
- **Después de arreglar**, una llamada deja la lección disponible para las otras dos.
- **Tú** dejas de comparar repositorios a mano: abres la Matriz con «solo diferencias».
- **Para un cliente nuevo**, la pantalla «Cliente nuevo» reemplaza el ir leyendo `REPLICAR.md` de tres sitios.
- Las ~8.600 líneas de lecciones que ya existen se cargan el primer día: Chatman nace con memoria.

## 11. Etapas

| Etapa | Qué se entrega | Cómo sabes que quedó |
|---|---|---|
| **0. Decisiones** | Tus respuestas a las preguntas abiertas | Este documento actualizado |
| **1. Ver** | Worker + D1 + script de ficha en los 3 repos + panel con Inicio, Matriz y Diferencias (solo lectura) | Abres el panel y ves los tres sistemas comparados con datos reales |
| **2. Consultar** | Conector MCP con las herramientas de consulta + la regla en cada `CLAUDE.md` + carga inicial de incidentes y bitácoras | Desde una sesión en Caleb preguntas «¿ya se arregló X?» y contesta con lo de D'CASA |
| **3. Proponer y conversar** | Arreglos, propuestas, foro, tablero y pantalla de Lecciones | Un arreglo hecho en uno aparece como propuesta en los otros dos |
| **4. Afinar** | Búsqueda por significado, pantalla «Cliente nuevo», avisos (correo o Telegram) y, si quieres, el bibliotecario | Describes un cliente nuevo y te dice qué base copiar |

Cada etapa se puede usar sola. No se despliega nada sin tu «sí».

## 12. Lo que necesito de ti (cuando toque, no ahora)

1. Autorizar el conector de Cloudflare de esta cuenta (hoy aparece sin iniciar sesión), o crear tú la base D1 y el Worker.
2. Elegir la dirección: un subdominio tuyo o la dirección `workers.dev` que da Cloudflare.
3. Guardar una clave por sistema como secreto en cada repositorio de GitHub (te digo dónde pegarla; nunca por el chat).

## 13. Preguntas abiertas

1. **¿Los clientes pueden verse entre sí por nombre**, o cada uno ve a las hermanas como «Sistema A / B» y solo tú ves todo?
2. ¿Este repositorio se queda público? Recomiendo **privado**: el código puede ser público, pero el plan y los datos de comparación no ganan nada con serlo.
3. ¿Quién aprueba llevar un arreglo a otro sistema: solo tú, o también la dueña de cada negocio?
4. ¿Los clientes entran solo desde Claude Code, o también desde claude.ai (cambia la puerta de entrada)?
