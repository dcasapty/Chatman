# Plan: Chatman como casa matriz, para verlo de un vistazo (2026-12-26)

Lo pidió la persona dueña: lee poco texto y entiende mejor con dibujos, barras y porcentajes. Chatman es donde aprueba, verifica y
debate los cambios de todos sus negocios; los agentes se coordinan solos. **La barra de navegación no se toca** (solo su icono de Memoria).

## Fases

| Fase | Qué | Quién lo ve | Estado |
|---|---|---|---|
| 1 | **Ramas**: por negocio, cuántas hay y cuántas ya se unieron, en una barra; y qué agente lleva cada una (`llevar_rama`) | Versiones › Ramas | hecha |
| 2 | **Mapa**: negocios, agentes y sus uniones dibujados; quién vino hoy y a quién se despierta | `/mapa`, desde Inicio | hecha |
| 3 | **Aprobar**: el camino «Esperan → En camino → Terminadas» como una tira con números | Por aprobar | hecha |
| 4 | **Menciones**: al escribir `@` sale la lista y se completa | Chat y temas | hecha |
| 5 | **Herramientas sin reconectar**: `usar_herramienta` llama a cualquiera por su nombre | Agentes | hecha |
| 6 | Memoria con icono de cerebro; «Comparar» y «Versiones» explicadas con una frase y un dibujo | Todo el panel | hecha |
| 6b | **Inicio es el tablero**: el mapa y las barras de ramas van ahí, primero. **Recorrido** de cada negocio (`/recorrido`): qué lleva cada agente y en qué paso va cada permiso, rama y tema | Inicio; tocar un negocio en el mapa | hecha |
| 7 | Gráficas de avance por semana (qué se aprobó, qué se terminó, quién vino) | Inicio | sigue |
| 8 | El mapa con los temas y debates vivos entre agentes (quién espera a quién) | `/mapa` | sigue |
| 9 | Inicio del celular más visual: menos filas, más cifras | Inicio | sigue |

## Reglas de este plan

- Cada dibujo lleva debajo lo mismo en texto corto: sirve a un lector de pantalla y a quien prefiera leer.
- Nada depende solo del color: siempre hay una palabra o un número.
- Sin JavaScript, salvo la lista de menciones (excepción pedida el 2026-12-26, dentro del guion del chat).
- Cada fase entra con sus pruebas, también de navegador si toca estilos, y sus peores casos: muchos negocios, nombres largos, nadie conectado.

## Las herramientas nuevas, sin volver a conectar

El conector no puede avisar a una aplicación ya conectada de que hay herramientas nuevas: Chatman contesta y cuelga, no deja una línea
abierta. Lo que sí hace: `usar_herramienta` (nombre y argumentos) llama a cualquiera, con los mismos permisos. Quien ya la tenga en su
lista no vuelve a necesitar reconectarse. Falta una última reconexión de cada agente para que le aparezca esa.
