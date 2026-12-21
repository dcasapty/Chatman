/**
 * El limpiador: Chatman guarda TÉCNICA, nunca NEGOCIO. Todo texto libre que entra pasa por aquí y lo que tenga
 * forma de dato de una persona, de un monto o de una llave se cambia por «[quitado]».
 *
 * Es una red de seguridad, no un permiso: quien escribe tampoco debe mandar esos datos.
 */

export const QUITADO = "[quitado]";

/** El orden importa: las llaves largas primero, para que un pedazo no quede reconocido como teléfono. */
const PATRONES: ReadonlyArray<[nombre: string, patron: RegExp]> = [
  ["llave", /\b(?:sk|pk|rk|ghp|gho|ghs|xox[abp])[-_][A-Za-z0-9_-]{16,}\b/g],
  ["llave", /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gi],
  ["llave", /\b[A-Fa-f0-9]{32,}\b/g],
  ["llave", /\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[a-z])(?=[A-Za-z0-9+/_-]*[A-Z])[A-Za-z0-9+/_-]{40,}={0,2}/g],
  ["correo", /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g],
  // RUC de Panamá con sus guiones (p. ej. 1234567-1-123456), con o sin DV.
  ["ruc", /\b\d{1,9}-\d{1,4}-\d{2,9}(?:\s*DV\s*\d{1,2})?\b/gi],
  // Teléfonos: +507 6123-4567, 6123-4567, 61234567, 212-3456.
  ["telefono", /(?:\+?\b507[\s-]?)?\b[2-9]\d{3}[\s-]?\d{4}\b|\b[2-9]\d{2}-\d{4}\b/g],
  ["monto", /(?:US\$|B\/\.|\$)\s?\d[\d,]*(?:\.\d+)?/g],
];

export interface Limpio {
  texto: string;
  quitados: number;
}

export function limpiar(texto: string): Limpio {
  let quitados = 0;
  let salida = texto;
  for (const [, patron] of PATRONES) {
    salida = salida.replace(patron, () => {
      quitados += 1;
      return QUITADO;
    });
  }
  return { texto: salida, quitados };
}
