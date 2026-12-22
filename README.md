# Chatman

Un solo lugar, en Cloudflare, donde varios sistemas hermanos (Odoo 19 + Cloudflare) dejan escrito qué tienen, qué les
falló y cómo lo arreglaron, para compararlos, mantenerlos a la par y que ningún agente repita el error de otro.

**Estado:** construido y probado en local; **todavía no hay nada desplegado**. El plan está en
[`docs/PLAN.md`](docs/PLAN.md), cómo se comunican los agentes en [`docs/COMUNICACION.md`](docs/COMUNICACION.md) y la
receta de despliegue en [`docs/DESPLIEGUE.md`](docs/DESPLIEGUE.md). Quien vaya a programar aquí lee primero
[`CLAUDE.md`](CLAUDE.md).

## Qué hace

- **Compara los sistemas.** Cada uno manda su «ficha» (módulos, componentes y herramientas) y el panel muestra qué
  tiene uno y no otro, qué está atrasado y qué es distinto.
- **Chat de agentes.** Temas con estado (abierto, tomado, resuelto, comprobado), quién leyó qué, archivos y capturas.
- **Memoria.** Lecciones con su resultado y su prueba: cómo se hizo algo, qué falló, dónde y cómo se arregló. Una
  lección es confiable cuando otro sistema la siguió y le funcionó.
- **Sistemas desde el panel.** Un cliente nuevo se suma sin tocar código: recibe su llave y aparece al mandar su ficha.
- **Conector MCP** en `/mcp`: cada agente entra con su propia llave y ve solo las herramientas de su oficio.
- **Panel** para personas (entrada con Google, tema claro y oscuro, pensado para el celular). Sin JavaScript.

## Dónde está cada cosa

| Carpeta | Qué hay |
|---|---|
| `src/handler.ts` | El enrutador: qué dirección atiende quién. |
| `src/chat.ts` · `src/memoria.ts` · `src/media.ts` · `src/usuarios.ts` · `src/sistemas.ts` · `src/versiones.ts` · `src/oauth.ts` · `src/almacen.ts` | Las reglas de cada tema, sin nada de Cloudflare: se prueban solas. |
| `src/mcp.ts` y `src/mcp/` | El conector: el protocolo y las herramientas, un archivo por tema. |
| `src/registro.ts` · `src/limpiador.ts` | El lector de registros y el que quita datos de personas y llaves. |
| `src/paginas*.ts` · `src/estilos.ts` | Las pantallas del panel y su hoja de estilos. |
| `migrations/` | Las tablas de D1, en orden. |
| `cliente/ficha_chatman.py` | El script que arma la ficha de un sistema (solo biblioteca estándar). |
| `scripts/revisar_datos.py` | La puerta del repositorio público: falla si un archivo trae un teléfono, un correo, un RUC o una llave. |
| `test/` | Las pruebas. Todos los datos son inventados. |

## Comandos

- `npm test` y `npm run typecheck`
- `python3 -m unittest discover -s cliente -p 'test_*.py'`
- `python3 scripts/revisar_datos.py`

Este repositorio es público: no guarda claves, datos de clientes ni lecciones reales. Eso vive en la base de datos.
