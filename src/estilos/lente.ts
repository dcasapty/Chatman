/**
 * El lente de la barra y la pregunta de quién sabe doblar el fondo. Va aparte de la hoja (src/estilos.ts) porque las
 * partes de la hoja lo necesitan y la hoja necesita las partes.
 */

/**
 * El lente de la barra, en el celular y en pantalla ancha: agua puesta encima de la página. En el centro no toca nada; hacia el
 * borde ENSANCHA lo que pasa por debajo, cada vez más, y lo deja pegado al filo. En los cuatro lados.
 *
 * Cada escalón es [hasta dónde llega desde el filo, cuántos puntos trae de más adentro]. Si de un escalón al siguiente baja MÁS de
 * lo que se avanza, la imagen se da la vuelta (el lente anterior lo hacía: en vez de letras se veían rayas azules, al revés).
 * Por eso solo el último pelo del filo refleja y el resto ensancha: lo comprueba una prueba.
 *
 * El mapa se arma con rellenos y un desenfoque: sin ruido ni imagen aparte, que es lo que costaba. El lado derecho se hace
 * corriendo rellenos a la izquierda porque el filtro no sabe cuánto mide la barra.
 */
export const ALTO_BARRA = 60;
type Escalon = readonly [hasta: number, trae: number];
export const ARRIBA_Y_ABAJO: readonly Escalon[] = [[2, 11], [6, 8.2], [11, 5], [17, 2]];
export const A_LOS_LADOS: readonly Escalon[] = [[3, 13], [9, 8.6], [16, 4.8], [24, 1.8]];
const SUAVE = 2.4;
/** Cuánto se separan los colores donde el lente dobla: el rojo se dobla este tanto más y el azul este tanto menos. Muy poco. */
export const CROMA = 0.03;
export const FUERZA = 2 * Math.max(...[...ARRIBA_Y_ABAJO, ...A_LOS_LADOS].map(([, trae]) => trae));

/** `k` lo encoge parejo (mismo dibujo con menos puntos): en Safari cuesta según cuántos procesa. */
const lente = (id: string, k: number): string => {
  const n = (x: number): string => String(Math.round(x * 1000) / 1000);
  const tono = (trae: number, signo: number): number => Math.round(128 + (signo * 127 * trae * 2) / FUERZA);
  const primitivas: string[] = [], capas: string[] = [];
  const relleno = (color: string, sitio: string): void => {
    primitivas.push(`<feFlood flood-color="rgb(${color})" ${sitio}result="p${capas.length}"/>`);
    capas.push(`p${capas.length}`);
  };
  // Derecha: el escalón del filo debajo, y encima cada uno corrido hacia la izquierda hasta donde acaba el anterior.
  relleno(`${tono(A_LOS_LADOS[0][1], -1)},128,128`, "");
  A_LOS_LADOS.forEach(([hasta], i) => {
    const sigue = A_LOS_LADOS[i + 1];
    primitivas.push(`<feFlood flood-color="rgb(${sigue ? tono(sigue[1], -1) : 128},128,128)" result="c${i}"/><feOffset in="c${i}" dx="${n(-hasta / k)}" result="p${capas.length}"/>`);
    capas.push(`p${capas.length}`);
  });
  for (const [hasta, trae] of [...A_LOS_LADOS].reverse()) relleno(`${tono(trae, 1)},128,128`, `x="0" width="${n(hasta / k)}" `);
  for (const [hasta, trae] of [...ARRIBA_Y_ABAJO].reverse()) {
    relleno(`128,${tono(trae, 1)},128`, `y="0" height="${n(hasta / k)}" `);
    relleno(`128,${tono(trae, -1)},128`, `y="${n((ALTO_BARRA - hasta) / k)}" height="${n(hasta / k)}" `);
  }
  // Un color: la imagen doblada con su propia fuerza, y de ella solo ese canal. Sumados dan la imagen entera donde nada se dobla.
  const color = (nombre: string, fuerza: number, canal: string): string =>
    `<feDisplacementMap in="SourceGraphic" in2="mapa" scale="${n(fuerza)}" xChannelSelector="R" yChannelSelector="G" result="d-${nombre}"/>` +
    `<feColorMatrix in="d-${nombre}" type="matrix" values="${canal}" result="${nombre}"/>`;
  return (
    `<filter id="${id}" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB">` +
    primitivas.join("") +
    `<feMerge result="escalones">${capas.map((c) => `<feMergeNode in="${c}"/>`).join("")}</feMerge>` +
    `<feGaussianBlur in="escalones" stdDeviation="${n(SUAVE / k)}" edgeMode="duplicate" result="mapa"/>` +
    color("rojo", (FUERZA * (1 + CROMA)) / k, "1 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0") +
    color("verde", FUERZA / k, "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0 0 0 0 1 0") +
    color("azul", (FUERZA * (1 - CROMA)) / k, "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0 0 1 0") +
    `<feBlend in="rojo" in2="verde" mode="screen" result="rv"/><feBlend in="rv" in2="azul" mode="screen"/></filter>`
  );
};

/** Los filtros del líquido. Van una vez en cada página, justo al abrir el cuerpo. */
export const LENTES =
  `<svg class="lentes" aria-hidden="true" focusable="false" width="0" height="0">` +
  lente("lente", 1) +
  lente("lente-tercio", 3) +
  `</svg>`;

/** Solo quien de verdad dobla el fondo (Chromium). `-apple-system-body` lo entiende Safari y nadie más; `-moz-…`, Firefox. */
export const SABE_DOBLAR = "(backdrop-filter:url(#a)) and (not (font:-apple-system-body)) and (not (-webkit-touch-callout:none)) and (not (-moz-appearance:none))";
