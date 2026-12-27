/**
 * El limpiador: Chatman guarda TÉCNICA, nunca NEGOCIO. Todo texto libre que entra pasa por aquí y lo que tenga
 * forma de dato de una persona, de un monto o de una llave se cambia por «[quitado]».
 *
 * Es una red de seguridad, no un permiso: quien escribe tampoco debe mandar esos datos.
 */

export const QUITADO = "[quitado]";

/** El orden importa: las llaves largas primero, para que un pedazo no quede reconocido como teléfono. */
const PATRONES: ReadonlyArray<[nombre: string, patron: RegExp]> = [
  ["llave", /\b(?:sk|pk|rk|ghp|gho|ghs|ghu|github_pat|xox[abp]|chm|AKIA|AIza|ya29|GOCSPX|LLM)[-_.]?[A-Za-z0-9_-]{16,}\b/g],
  ["llave", /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gi],
  // Un comprobante con sus tres partes (JWT).
  ["llave", /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g],
  // Una dirección con su llave pegada (?token=…, &key=…).
  ["llave", /([?&](?:token|key|apikey|api_key|secret|password|clave|access_token|sig|signature)=)[^\s&"'<>]{6,}/gi],
  // Letras y números largos en hexadecimal: casi siempre una llave. Se respeta el que viene presentado como commit o
  // huella, porque es la prueba de un arreglo.
  ["llave", /(?<!(?:commit|sha|sha1|sha256|huella|rev|digest|hash)[\s:=#]{1,3})\b[A-Fa-f0-9]{32,}\b/gi],
  ["llave", /\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[a-z])(?=[A-Za-z0-9+/_-]*[A-Z])[A-Za-z0-9+/_-]{40,}={0,2}/g],
  // Usuario y contraseña dentro de una dirección (postgres://usuario:clave@servidor): se quita la clave.
  ["llave", /(:\/\/[^\s:/@]+:)[^\s@/]{3,}(?=@)/g],
  // contraseña=valor, token=valor… en un archivo de configuración o en un registro.
  ["llave", /(\b(?:password|passwd|pwd|secret|secreto|contrasena|contraseña|clave|token|api[_-]?key|client[_-]?secret)\s*=\s*["']?)[^\s"',;&]{6,}/gi],
  // Correos. «git@github.com» y «paquete@1.2.3» no son correos de nadie.
  ["correo", /(?<![\w.+-])(?!git@)[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/g],
  ["tarjeta", /\b(?:\d{4}[\s-]){3}\d{4}\b/g],
  // RUC de Panamá con sus guiones (p. ej. 1234567-1-123456), con o sin DV. Una fecha (2026-12-21) no es un RUC.
  ["ruc", /\b(?!(?:19|20)\d\d-[01]\d-[0-3]\d\b)\d{1,9}-\d{1,4}-\d{2,9}(?:\s*DV\s*\d{1,2})?\b/gi],
  // Teléfonos: con +507 cualquiera; sin prefijo, los celulares (empiezan en 6) y los fijos con guion (212-3456).
  // Un rango de líneas (2300-2450), un puerto o un número largo no son teléfonos.
  ["telefono", /\+?\b507[\s-]?[2-9]\d{3}[\s-]?\d{4}\b|(?<![\d.:_/-])6\d{3}[\s-]?\d{4}\b(?![.:_/-]?\d)|(?<![\d.:_/-])[2-9]\d{2}-\d{4}\b(?![.:_/-]?\d)/g],
  // Montos. «$1» o «$2» sueltos son parámetros de un programa, no dinero.
  ["monto", /(?:US\$|B\/\.)\s?\d[\d,]*(?:\.\d+)?|\$\s?(?:\d[\d,]*\.\d+|\d{2,}[\d,]*|\d,\d[\d,]*)/g],
];

export interface Limpio {
  texto: string;
  quitados: number;
}

export function limpiar(texto: string): Limpio {
  let quitados = 0;
  let salida = texto;
  for (const [, patron] of PATRONES) {
    // Si el patrón tiene un primer grupo (el nombre del parámetro en una dirección), ese pedazo se conserva.
    salida = salida.replace(patron, (_todo: string, grupo: unknown) => {
      quitados += 1;
      return typeof grupo === "string" ? `${grupo}${QUITADO}` : QUITADO;
    });
  }
  return { texto: salida, quitados };
}
