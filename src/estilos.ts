/**
 * La hoja de estilos del panel: líquido, oscuro y mínimo (decisiones del 2026-12-21). Fondo gris oscuro y solo tres
 * colores: gris, naranja (atención y acción) y aguamarina (lo que está bien y lo que se toca). Superficies sin borde.
 * Líquido, no solo vidrio: lo que pasa detrás de la barra se dobla (refracción), en Chromium con `backdrop-filter: url(#…)`.
 * En pantalla ancha, con el filtro de la cabecera de D'CASA; en el celular, con un lente que solo dobla las orillas de arriba y
 * de abajo, como la barra de iOS 26. Los filtros viven en el HTML (LENTES); no hace falta JavaScript.
 * Safari (todo iPhone) y Firefox CONTESTAN que sí a `@supports (backdrop-filter:url(#a))` pero no lo dibujan: por eso no
 * basta con preguntar, hay que apartarlos (SABE_DOBLAR). Ahí el líquido se hace sin doblar: una copia
 * de la página dentro de la píldora (`.reflejo`), a la que sí se le puede poner el lente. Quien
 * pide menos transparencia recibe superficies sólidas, y quien pide menos movimiento, el líquido quieto.
 */
import { BASE } from "./estilos/base";
import { MOVIL } from "./estilos/movil";
import { BARRA } from "./estilos/barra";
import { COMPACTO } from "./estilos/compacto";
import { PANTALLAS } from "./estilos/pantallas";
import { ESCRITORIO } from "./estilos/escritorio";
import { MAPA } from "./estilos/mapa";
import { CHAT } from "./estilos/chat";
import { ULTIMAS } from "./estilos/ultimas";
import { INICIO } from "./estilos/inicio";
import { MEMORIA } from "./estilos/memoria";

export { A_LOS_LADOS, ALTO_BARRA, ARRIBA_Y_ABAJO, CROMA, FUERZA, LENTES, SABE_DOBLAR } from "./estilos/lente";

/**
 * Las partes de la hoja, EN ORDEN: en CSS, a igual peso gana lo que va después, así que una parte nueva va al final
 * y el orden no se cambia. Cada parte vive en src/estilos/ (docs/PLAN_RENDIMIENTO.md, fase 6).
 */
export const PARTES: readonly string[] = [BASE, MOVIL, BARRA, COMPACTO, PANTALLAS, ESCRITORIO, MAPA, CHAT, ULTIMAS, INICIO, MEMORIA];

export const ESTILOS = `\n${PARTES.join("\n")}\n`;

/**
 * La dirección de la hoja cambia cuando cambia su contenido: así, tras un despliegue, nadie ve la página nueva con el diseño
 * viejo que guardó su navegador.
 */
export const RUTA_ESTILOS = `/estilos.css?v=${[...ESTILOS].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) >>> 0, 7).toString(36)}`;
