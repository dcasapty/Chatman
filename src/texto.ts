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
