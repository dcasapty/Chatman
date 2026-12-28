/** Utilidades de texto que usan varias partes: comparar títulos y armar búsquedas por palabras. */

/** Un texto sin mayúsculas, acentos ni signos: para comparar si dos títulos o nombres son el mismo. */
export function tituloLlano(titulo: string): string {
  return titulo.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Convierte un texto libre en una consulta del buscador: cada palabra de 3 letras o más (o su comienzo).
 * `todas` = deben estar todas; si no, basta cualquiera y gana la que más coincide.
 */
export function consultaDePalabras(texto: string, todas = false): string {
  const palabras = [...new Set(tituloLlano(texto).split(" ").filter((p) => p.length >= 3))].slice(0, 16);
  return palabras.map((p) => `"${p}"*`).join(todas ? " AND " : " OR ");
}

/** Palabras que están en casi todo texto y no ayudan a encontrar nada. */
const VACIAS = new Set(
  "que los las del con por para una uno unos unas como mas pero sin sobre este esta esto estos estas ese esa eso esos esas cuando donde hay fue son ser muy tras desde hasta entre cada todo toda todos todas otro otra otros otras tambien solo algo the and for not with from was has that this".split(" "),
);

/** La raíz de una palabra, sin su plural: «migraciones» y «migración» se buscan igual. Corta de menos antes que de más. */
export function raiz(palabra: string): string {
  if (palabra.length > 5 && palabra.endsWith("es") && !"aeiou".includes(palabra.at(-3)!)) return palabra.slice(0, -2);
  if (palabra.length > 4 && palabra.endsWith("s")) return palabra.slice(0, -1);
  return palabra;
}

/** Las palabras que cuentan de una pregunta: sin acentos, sin las vacías, sin plural y sin repetir. Hasta 12. */
export function palabrasDeBusqueda(texto: string): string[] {
  return [...new Set(tituloLlano(texto).split(" ").filter((p) => p.length >= 3 && !VACIAS.has(p)).map(raiz))].slice(0, 12);
}

/** La consulta de la memoria: basta cualquiera de las palabras que cuentan (o su comienzo); gana lo que más coincide. */
export function consultaDeBusqueda(texto: string): string {
  return palabrasDeBusqueda(texto).map((p) => `"${p}"*`).join(" OR ");
}

/** ¿Esta palabra del texto es una de las buscadas? «mod_adjuntos» cuenta por «adjunto». */
export function esBuscada(palabra: string, raices: readonly string[]): boolean {
  return tituloLlano(palabra).split(" ").some((parte) => parte.length >= 3 && raices.some((r) => parte.startsWith(r)));
}
