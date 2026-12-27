/**
 * Un relato escrito en el documento de un sistema (títulos, listas, negritas y código con sus marcas), puesto para leerse.
 * Solo se dibuja lo que se reconoce; lo demás sale tal cual, y nada se pierde. Todo se escapa ANTES de poner una etiqueta.
 * Los enlaces quedan como texto: apuntan a archivos de otro repositorio, que desde aquí no abren.
 */
import { h } from "./paginas";

/** Negrita, código y enlaces de una línea. Lo que va entre comillas de código no se interpreta por dentro. */
export function enLinea(crudo: string): string {
  return crudo
    .split(/(`[^`\n]+`)/)
    .map((trozo, i) => (i % 2 ? `<code>${h(trozo.slice(1, -1))}</code>` : h(trozo.replace(/\[([^\]\n]+)\]\([^()\s]+\)/g, "$1")).replace(/\*\*(?=\S)([^*\n]*[^*\s])\*\*/g, "<strong>$1</strong>")))
    .join("");
}

/** Lo mismo sin etiquetas: para un título dentro de una lista. */
export const sinMarcas = (crudo: string): string => crudo.replace(/`([^`\n]+)`/g, "$1").replace(/\*\*(?=\S)([^*\n]*[^*\s])\*\*/g, "$1");

const PUNTO = /^(\s*)(?:[-*]|(\d{1,3})[.)])\s+(.*)$/;

export function relato(texto: string): string {
  const fuera: string[] = [];
  let parrafo: string[] = [];
  let lista: { tipo: "ul" | "ol"; desde: number; puntos: string[] } | null = null;
  const cerrar = (): void => {
    // La negrita puede empezar en un renglón y terminar en el siguiente: los renglones se juntan antes de interpretarlos.
    if (parrafo.length) fuera.push(`<p>${enLinea(parrafo.join(" "))}</p>`);
    if (lista) fuera.push(`<${lista.tipo}${lista.desde > 1 ? ` start="${lista.desde}"` : ""}>${lista.puntos.map((p) => `<li>${enLinea(p)}</li>`).join("")}</${lista.tipo}>`);
    parrafo = [];
    lista = null;
  };
  const literal = (lineas: readonly string[]): void => {
    cerrar();
    if (lineas.length) fuera.push(`<pre class="registro">${h(lineas.join("\n"))}</pre>`);
  };
  const lineas = texto.replace(/\r\n?/g, "\n").split("\n");
  for (let n = 0; n < lineas.length; n++) {
    const linea = lineas[n];
    const cerca = /^\s*(`{3,})(.*)$/.exec(linea);
    if (cerca) {
      const [comillas, detras] = [cerca[1], cerca[2].trim()];
      if (detras.length > comillas.length && detras.endsWith(comillas)) {
        literal([detras.slice(0, -comillas.length).trim()]);
        continue;
      }
      // Cierra un renglón con las mismas comillas o más: con cuatro se abre un bloque que lleva dentro otro de tres.
      const cierra = (l: string): boolean => /^\s*`{3,}\s*$/.test(l) && l.trim().length >= comillas.length;
      // Detrás de las comillas suele ir el nombre del lenguaje. Si hay algo más, es parte de lo escrito y se queda.
      const dentro: string[] = detras && !/^[\w+#.-]+$/.test(detras) ? [detras] : [];
      while (++n < lineas.length && !cierra(lineas[n])) dentro.push(lineas[n]);
      literal(dentro);
      continue;
    }
    if (/^\s*\|/.test(linea)) {
      // Una tabla: se deja como está escrita, con su letra de ancho fijo, para que las columnas calcen.
      const tabla = [linea];
      while (n + 1 < lineas.length && /^\s*\|/.test(lineas[n + 1])) tabla.push(lineas[++n]);
      literal(tabla);
      continue;
    }
    if (!linea.trim()) {
      cerrar();
      continue;
    }
    const titulo = /^#{1,6}\s+(.+)$/.exec(linea);
    if (titulo) {
      cerrar();
      fuera.push(`<h2 class="seccion">${enLinea(titulo[1])}</h2>`);
      continue;
    }
    const punto = PUNTO.exec(linea);
    // «1998. Fue el año» en medio de un párrafo no abre una lista: numerada, solo si no se está escribiendo un párrafo.
    if (punto && !(punto[2] && parrafo.length)) {
      const tipo = punto[2] ? "ol" : "ul";
      // Un punto metido dentro de otro queda en la misma lista: aquí importa leerlo, no su sangría.
      if (!lista || (lista.tipo !== tipo && !punto[1])) {
        cerrar();
        lista = { tipo, desde: Number(punto[2] ?? 1), puntos: [] };
      }
      lista.puntos.push(punto[3]);
      continue;
    }
    if (lista) lista.puntos[lista.puntos.length - 1] += ` ${linea.trim()}`;
    else parrafo.push(linea.trim());
  }
  cerrar();
  return `<div class="relato">${fuera.join("\n")}</div>`;
}
