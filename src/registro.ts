/**
 * Leer un registro (log) con cabeza: de miles de líneas, quedarse con las que dicen QUÉ falló, y sacar una firma del
 * error que sea la misma aunque cambien los números, las rutas o las horas. No usa ninguna IA: son reglas fijas, así
 * dos agentes distintos obtienen la misma firma del mismo error.
 */
import { limpiar } from "./limpiador";

export const MAX_REGISTRO_ENTRADA = 400_000;
export const MAX_EXTRACTO = 6000;
const CONTEXTO = 3;
const MAX_FALLOS = 12;

const SENAL = /\b(error|errores|exception|traceback|fatal|panic|failed|failure|fall[oó]|denied|refused|timeout|timed out|not found|cannot|can't|unable|undefined|unhandled|segfault|killed|oom|exit code [1-9]|exited with [1-9]|✘|✗)\b|^\s*(E\s{2,}|ERR!|FAIL\b)/i;
const RUIDO = /\b(0 errors?|no errors?|errors?: 0|sin errores|warning|warn|deprecat)/i;

export type Origen = "" | "github" | "cloudflare" | "odoo" | "pruebas" | "otro";

/** De dónde parece venir el registro, por sus marcas. Es una pista, no una certeza. */
export function origenDe(texto: string): Origen {
  if (/##\[(error|group|endgroup)\]|Process completed with exit code|actions\/checkout|Run [a-z0-9_-]+\/[a-z0-9_-]+@/i.test(texto)) return "github";
  if (/wrangler|workerd|Cloudflare|\[ERROR\] .*\(code: \d+\)|Durable Object|D1_ERROR|Error 1\d{3}\b/i.test(texto)) return "cloudflare";
  if (/odoo\.|psycopg|ir\.model|openerp|werkzeug|ParseError|odoo-bin/i.test(texto)) return "odoo";
  if (/\b(vitest|pytest|unittest|AssertionError|FAILED \(|tests? failed|expected .* (to|but))\b/i.test(texto)) return "pruebas";
  return "";
}

/** Quita de una línea lo que cambia de una corrida a otra. */
function sinLoQueCambia(linea: string): string {
  return linea
    .replace(/\u001b\[[0-9;]*m/g, "")
    .replace(/^\s*\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d[.,\dZ+:-]*\s*/, "")
    .replace(/^\s*\[?\d\d:\d\d:\d\d[.,\d]*\]?\s*/, "")
    // El encabezado de una línea de Odoo (proceso, nivel, nombre de la base, quién lo escribe) y el de GitHub:
    // cambian de un sistema a otro y no son parte del error.
    .replace(/^\d+ (?:DEBUG|INFO|WARNING|ERROR|CRITICAL) \S+ /, "")
    .replace(/^(?:odoo|werkzeug|openerp)[\w.]*: /, "")
    .replace(/^##\[error\]/i, "")
    .replace(/0x[0-9a-f]+/gi, "#")
    .replace(/\b[0-9a-f]{7,40}\b/gi, "#")
    .replace(/(?:[A-Za-z]:)?(?:[\\/][\w.@~+-]+){2,}/g, (ruta) => ruta.split(/[\\/]/).pop() ?? "")
    .replace(/\b\d+(?:\.\d+)*\b/g, "#")
    .replace(/["'`«»]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** La firma de un error: sus líneas de fallo más características, sin lo que cambia. Mismo error, misma firma. */
export function firmaDeError(texto: string): string {
  const lineas = texto.split(/\r?\n/).filter((l) => SENAL.test(l) && !RUIDO.test(l)).map(sinLoQueCambia).filter((l) => l.length >= 8);
  const base = lineas.length ? lineas : texto.split(/\r?\n/).map(sinLoQueCambia).filter((l) => l.length >= 8);
  // La última línea de fallo suele ser la causa (un Traceback termina con el error); se toman las dos últimas distintas.
  const unicas = [...new Set(base)].slice(-2);
  return unicas.join(" | ").slice(0, 300);
}

export interface Lectura {
  /** Cuántas líneas tenía el registro. */
  lineas: number;
  /** Las líneas de fallo con un poco de lo que las rodea, en orden. */
  extracto: string;
  /** El primer fallo y el último: el primero suele ser la causa; el último, lo que se ve. */
  primer_fallo: string;
  ultimo_fallo: string;
  fallos: number;
  origen: Origen;
  firma: string;
  quitados: number;
}

/** Lee un registro largo y devuelve lo que importa, ya limpio de datos de personas y de llaves. */
export function leerRegistro(crudo: string): Lectura {
  const todo = crudo.slice(-MAX_REGISTRO_ENTRADA).replace(/\u001b\[[0-9;]*m/g, "");
  const lineas = todo.split(/\r?\n/);
  const marcadas: number[] = [];
  lineas.forEach((l, i) => {
    if (SENAL.test(l) && !RUIDO.test(l)) marcadas.push(i);
  });
  // Si hay demasiados fallos, los primeros (la causa) y los últimos (lo visible).
  const elegidas = marcadas.length > MAX_FALLOS ? [...marcadas.slice(0, MAX_FALLOS / 2), ...marcadas.slice(-MAX_FALLOS / 2)] : marcadas;
  const mostrar = new Set<number>();
  for (const i of elegidas) for (let j = Math.max(0, i - CONTEXTO); j <= Math.min(lineas.length - 1, i + CONTEXTO); j += 1) mostrar.add(j);
  // Sin ninguna señal de fallo: el final del registro, que es donde suele estar.
  if (!mostrar.size) for (let j = Math.max(0, lineas.length - 25); j < lineas.length; j += 1) mostrar.add(j);
  const partes: string[] = [];
  let anterior = -2;
  for (const i of [...mostrar].sort((a, b) => a - b)) {
    if (i !== anterior + 1 && partes.length) partes.push("  …");
    partes.push(`${i + 1}: ${lineas[i].slice(0, 400)}`);
    anterior = i;
  }
  const limpio = limpiar(partes.join("\n").slice(0, MAX_EXTRACTO));
  const linea = (i: number | undefined) => (i === undefined ? "" : limpiar(lineas[i].trim().slice(0, 400)).texto);
  return {
    lineas: lineas.length,
    extracto: limpio.texto,
    primer_fallo: linea(marcadas[0]),
    ultimo_fallo: linea(marcadas[marcadas.length - 1]),
    fallos: marcadas.length,
    origen: origenDe(todo),
    firma: firmaDeError(todo),
    quitados: limpio.quitados,
  };
}
