/**
 * El limpiador: Chatman guarda TÉCNICA, nunca NEGOCIO. Todo texto libre que entra pasa por aquí y lo que tenga
 * forma de dato de una persona, de un monto o de una llave se cambia por «[quitado]».
 *
 * Es una red de seguridad, no un permiso: quien escribe tampoco debe mandar esos datos.
 */

export const QUITADO = "[quitado]";

/** Suma de Luhn: la cumplen los números de tarjeta, y casi ningún otro número largo (una corrida, una marca de tiempo). */
function luhn(digitos: string): boolean {
  let suma = 0;
  for (let i = digitos.length - 1, doble = false; i >= 0; i--, doble = !doble) {
    const n = Number(digitos[i]) * (doble ? 2 : 1);
    suma += n > 9 ? n - 9 : n;
  }
  return suma % 10 === 0;
}

/** Lo que va pegado antes del hallazgo, sin espacios: si empieza con «http», el hallazgo es un pedazo de una dirección. */
const pegadoAntes = (todo: string, donde: number): string => /\S*$/.exec(todo.slice(Math.max(0, donde - 200), donde))?.[0] ?? "";

/**
 * Una ruta, una rama o una dirección NO son una llave aunque sean largas y mezclen mayúsculas, minúsculas y números
 * (auditoría del 2026-12-27: se borraban `addons/…/CajaDeTexto2/caja_de_texto`, una rama larga y la dirección de una corrida,
 * que es justo lo que necesita una sesión nueva para continuar). Una llave en base64 no lleva «/» junto con «_» o «-»: el
 * base64 de siempre usa «+» y «/», y el de direcciones usa «-» y «_», nunca los dos juegos a la vez.
 */
const pareceLlave = (m: string, donde: number, todo: string): boolean => !(m.includes("/") && /[_-]/.test(m)) && !/^https?:\/\//i.test(pegadoAntes(todo, donde));

type Patron = [nombre: string, patron: RegExp, soloSi?: (hallado: string, donde: number, todo: string) => boolean];

/** El orden importa: las llaves largas primero, para que un pedazo no quede reconocido como teléfono. */
const PATRONES: ReadonlyArray<Patron> = [
  ["llave", /\b(?:sk|pk|rk|ghp|gho|ghs|ghu|github_pat|xox[abp]|chm|AKIA|AIza|ya29|GOCSPX|LLM)[-_.]?[A-Za-z0-9_-]{16,}\b/g],
  ["llave", /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gi],
  // Un comprobante con sus tres partes (JWT).
  ["llave", /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g],
  // Una dirección con su llave pegada (?token=…, &key=…).
  ["llave", /([?&](?:token|key|apikey|api_key|secret|password|clave|access_token|sig|signature)=)[^\s&"'<>]{6,}/gi],
  // Letras y números largos en hexadecimal: casi siempre una llave. Se respeta el que viene presentado como commit o
  // huella, porque es la prueba de un arreglo: con la palabra justo antes, o en el mismo renglón un poco antes
  // («el commit que arregló el arranque es 0123…», «…/commit/0123…», «la rama quedó en 0123…»).
  ["llave", /(?<!\b(?:commit|commits|sha|sha1|sha256|huella|rev|digest|hash|head|merge|rama|branch|tag|cambio)\b[^\n]{0,40})\b[A-Fa-f0-9]{32,}\b/gi],
  ["llave", /\b(?=[A-Za-z0-9+/_-]*\d)(?=[A-Za-z0-9+/_-]*[a-z])(?=[A-Za-z0-9+/_-]*[A-Z])[A-Za-z0-9+/_-]{40,}={0,2}/g, pareceLlave],
  // Usuario y contraseña dentro de una dirección (postgres://usuario:clave@servidor): se quita la clave.
  ["llave", /(:\/\/[^\s:/@]+:)[^\s@/]{3,}(?=@)/g],
  // contraseña=valor, token=valor… en un archivo de configuración o en un registro.
  ["llave", /(\b(?:password|passwd|pwd|secret|secreto|contrasena|contraseña|clave|token|api[_-]?key|client[_-]?secret)\s*=\s*["']?)[^\s"',;&]{6,}/gi],
  // Lo mismo con dos puntos («clave: valor», como en un YAML o un registro). En una frase («la clave: reiniciar») lo que sigue es
  // una palabra; un valor de verdad es largo y lleva algún número.
  ["llave", /(\b(?:password|passwd|pwd|secret|secreto|contrasena|contraseña|clave|token|api[_-]?key|client[_-]?secret)\s*:\s*["']?)(?=[^\s"',;&]*\d)[^\s"',;&]{8,}/gi],
  // Correos. «git@github.com» y «paquete@1.2.3» no son correos de nadie.
  ["correo", /(?<![\w.+-])(?!git@)[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/g],
  ["tarjeta", /\b(?:\d{4}[\s-]){3}\d{4}\b/g],
  // La tarjeta escrita de corrido. Un número largo cualquiera (una corrida, una marca de tiempo) casi nunca cumple la suma de Luhn.
  ["tarjeta", /(?<![\d.])\d{15,16}(?![\d.])/g, luhn],
  // RUC de Panamá con sus guiones (p. ej. 1234567-1-123456), con o sin DV. Una fecha (2026-12-21 o 21-12-2026) y un pedazo de
  // versión (19.0-1-23) no son un RUC.
  ["ruc", /(?<![\d.])\b(?!(?:19|20)\d\d-[01]\d-[0-3]\d\b)(?![0-3]?\d-[01]?\d-(?:19|20)\d\d\b)\d{1,9}-\d{1,4}-\d{2,9}(?:\s*DV\s*\d{1,2})?\b/gi],
  // Teléfonos de fuera de Panamá: con «+» y el código del país delante.
  ["telefono", /\+(?!507)\d{1,3}(?:[\s.-]?\(?\d{2,4}\)?){2,4}\b/g, (m) => m.replace(/\D/g, "").length >= 9],
  // Teléfonos: con +507 cualquiera; sin prefijo, los celulares (empiezan en 6) y los fijos con guion (212-3456).
  // Un rango de líneas (2300-2450 o «líneas 230-2450»), un puerto, un código de error o una medida (61234567 ms) no son teléfonos.
  [
    "telefono",
    /\+?\b507[\s-]?[2-9]\d{3}[\s-]?\d{4}\b|(?<![\d.:_/-])6\d{3}[\s-]?\d{4}\b(?![.:_/-]?\d)(?!\s?(?:ms|ns|us|seg|bytes|kb|mb|px)\b)|(?<![\d.:_/-])(?<!\b(?:l[ií]neas?|rango|puertos?|error|c[oó]digo|code|filas?)\s{0,2})[2-9]\d{2}-\d{4}\b(?![.:_/-]?\d)/gi,
  ],
  // Montos. «$1» o «$2» sueltos son parámetros de un programa, no dinero.
  ["monto", /(?:US\$|B\/\.)\s?\d[\d,]*(?:\.\d+)?|\$\s?(?:\d[\d,]*\.\d+|\d{2,}[\d,]*|\d,\d[\d,]*)/g],
  // El monto con la moneda en palabras («1500 USD», «45 dólares»).
  ["monto", /(?<![\w.-])\d[\d,]*(?:\.\d+)?\s?(?:USD|d[oó]lares|balboas)\b/gi],
];

export interface Limpio {
  texto: string;
  quitados: number;
}

export function limpiar(texto: string): Limpio {
  let quitados = 0;
  let salida = texto;
  for (const [, patron, soloSi] of PATRONES) {
    // Si el patrón tiene un primer grupo (el nombre del parámetro en una dirección), ese pedazo se conserva.
    salida = salida.replace(patron, (hallado: string, ...resto: unknown[]) => {
      const grupo = resto[0];
      // Los dos últimos argumentos son siempre dónde cayó y el texto entero (antes de ellos van los grupos, si hay).
      const donde = resto.find((x) => typeof x === "number") as number;
      if (soloSi && !soloSi(hallado, donde, salida)) return hallado;
      quitados += 1;
      return typeof grupo === "string" ? `${grupo}${QUITADO}` : QUITADO;
    });
  }
  return { texto: salida, quitados };
}
