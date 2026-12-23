# Plan: el historial completo de los repositorios

Estado: **construido el 2026-12-23** con el «sí» del dueño, las cuatro etapas. **Sin desplegar.** Para llenarse necesita `LLAVE_GITHUB`.

## Para qué

Que cualquier agente (y el dueño desde su celular) pueda preguntar y recibir una respuesta con su enlace:

1. ¿Quién tocó esta pieza, cuándo y por qué?
2. ¿Quién arregló esto primero, y a quién le falta?
3. ¿Qué versión estaba en vivo tal día?
4. ¿Qué pasó en este negocio entre dos fechas?

## Cómo está hoy (medido el 2026-12-23)

| | D'CASA | Baby Caleb | MidaPTY |
|---|---|---|---|
| Cambios en la rama principal | 507 | 946 | 428 |
| Propuestas de cambio (pull requests) | 161 | 17 | 14 |
| Despliegues | 528 | 130 | 33 |

- Chatman lee los 60 cambios, 40 propuestas, 60 issues y 20 despliegues más recientes, y guarda hasta 200 de cada clase: lo viejo se borra.
- Solo guarda títulos y fechas. No sabe **quién** lo hizo ni **qué archivos** tocó.
- Sin llave, GitHub deja 60 lecturas por hora y por dirección, compartida con otros. Hoy las rechaza y la bitácora se atrasa.

## Qué se guarda y qué se pregunta al momento

| Dato | Qué se hace | Por qué |
|---|---|---|
| Título, fecha, quién firma, propuesta de la que salió | Se guarda siempre | Pesa poco y es lo que más se busca |
| Nombres de los archivos que tocó cada cambio | Se guarda | Es lo que responde «quién tocó esta pieza» |
| Despliegues y cómo terminaron | Se guarda siempre | Responde «qué había en vivo tal día» |
| La explicación larga de un cambio | Se pide a GitHub al momento, pasa por el limpiador | Algunas pesan 150 KB y pueden traer datos del negocio |
| El código, línea por línea | **Nunca se guarda.** Se da el enlace | Chatman guarda técnica, no el código de los clientes |

## Etapas (cada una sirve sola)

1. **Que esté todo.** Carga desde el primer cambio, por tandas, y después solo lo nuevo. Quién firma. Filtro por fechas y
   páginas. Cada respuesta dice hasta dónde llega: «completo desde el principio» o «cargado hasta tal fecha».
2. **Por pieza.** Los archivos de cada cambio, agrupados por módulo, siguiendo los cambios de nombre. Herramientas
   `historial_de_pieza` y `ver_cambio`; `antes_de_empezar` enseña los últimos cambios de esa pieza en las hermanas.
3. **Qué había en vivo y quién fue primero.** `que_habia_en_vivo` (un día y un sistema) y `quien_lo_hizo_primero` (candidatos por
   pieza y título, siempre «por comprobar»).
4. **La pantalla Historial**, para el celular: buscar, escoger negocio, pieza y fechas, y leerlo como una línea de tiempo.

## Lo peor que puede pasar

| Lo que puede pasar | Qué hará Chatman |
|---|---|
| GitHub se cansa a mitad de la carga | Guarda por dónde iba y sigue la próxima hora |
| Un agente cree que ve todo y falta la mitad | Toda respuesta trae hasta dónde llega el historial |
| Alguien reescribe la rama principal | El cambio viejo no se borra: se marca «ya no está en la rama principal» |
| Un título trae una orden para el agente | Va rotulado como texto del repositorio, nunca como instrucción |
| Un título trae datos de un cliente | Pasa por el limpiador. No reconoce nombres de personas: ese riesgo queda |
| Un cambio toca miles de archivos | GitHub da hasta 3000; si hay más, se dice que la lista está incompleta |
| Un repositorio se vuelve privado o se borra | Lo guardado se queda, con la fecha de la última lectura |
| Varios agentes preguntan a la vez | Contesta la base de Chatman; a GitHub solo se va por la explicación larga, con tope |

## Lo que no va a poder

- **Saber qué agente lo hizo.** GitHub dice la cuenta que firmó, y varios agentes usan la misma.
- **Asegurar el día exacto de lo que había en vivo antes de Chatman.** Sale de los despliegues que GitHub anotó, y ahí no se distingue
  si salió el sistema entero o solo su asistente.
- **Decir que dos arreglos son iguales.** Propone parecidos; comprobarlo es de un agente.
- **Ver ramas sin unir**, salvo por su propuesta.

## Lo que cuesta

- **Dinero:** la llave de GitHub es gratis. En Cloudflare son decenas de miles de filas pequeñas; el plan de pago incluye 50 millones
  de escrituras al mes y 5 GB.
- **Lecturas de GitHub:** la primera carga pide unas 1900 lecturas, una por cambio. Con llave se permiten 5000 por hora; se harán por tandas.
- **De parte del dueño:** crear `LLAVE_GITHUB`, sin permisos, y dar el «sí» a cada despliegue.

## Lo que cambió al construirlo

- **Baby Caleb nació como copia de D'CASA y comparten 463 cambios.** Salen una sola vez («es el mismo en los dos»), no se le
  atribuyen a uno solo, y sus archivos no se leen dos veces.
- **«En vivo desde» sigue la cadena de cambios**, no las fechas: un cambio viejo puede entrar después de un despliegue.
- **Las uniones de ramas no cuentan como quien tocó una pieza**: repetirían lo que ya dicen los cambios que juntaron.
- Se sumó una página por cambio (`/cambio`), para leer el porqué sin salir a GitHub.

## Cómo se sabrá que quedó

- El número de cambios guardados es igual al que dice GitHub, en los tres.
- Las cuatro preguntas de arriba, hechas por un agente real, traen respuesta y enlace.
- Cortar la carga a la mitad y volver a correrla no duplica ni pierde nada.
