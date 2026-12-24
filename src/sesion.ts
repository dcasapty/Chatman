/** La sesión del panel: una galleta firmada (HMAC). Dice quién es; si sigue teniendo acceso se mira en la base cada vez. */

export const GALLETA = "__Host-chatman";
export const DURACION_MS = 12 * 60 * 60 * 1000;
/** El navegador guarda la galleta más de lo que vale la sesión. Vencida no abre nada: solo dice de quién era, para
 * guardarle a esa persona el mensaje que mandó justo después de vencerse. */
const GUARDADA_SEGUNDOS = 30 * 24 * 60 * 60;

const codificador = new TextEncoder();

function aBase64Url(bytes: ArrayBuffer): string {
  let binario = "";
  for (const b of new Uint8Array(bytes)) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function firmar(clave: string, texto: string): Promise<string> {
  const llave = await crypto.subtle.importKey("raw", codificador.encode(clave), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return aBase64Url(await crypto.subtle.sign("HMAC", llave, codificador.encode(texto)));
}

/**
 * Compara dos textos sin revelar por el tiempo cuánto se parecen: se comparan sus resúmenes SHA-256 (mismo largo
 * siempre) recorriéndolos enteros.
 */
export async function iguales(a: string, b: string): Promise<boolean> {
  const [ra, rb] = await Promise.all([
    crypto.subtle.digest("SHA-256", codificador.encode(a)),
    crypto.subtle.digest("SHA-256", codificador.encode(b)),
  ]);
  const xa = new Uint8Array(ra);
  const xb = new Uint8Array(rb);
  let diferencia = 0;
  for (let i = 0; i < xa.length; i += 1) diferencia |= xa[i] ^ xb[i];
  return diferencia === 0;
}

/** Quién es el dueño de la sesión: el número de la persona (0 = entró con la clave de emergencia) y su vuelta de sesiones. */
export interface Sesion {
  uid: number;
  ver: number;
}

export async function crearSesion(clavePanel: string, sesion: Sesion, ahoraMs: number): Promise<string> {
  const cuerpo = `${sesion.uid}.${sesion.ver}.${ahoraMs + DURACION_MS}`;
  return `${cuerpo}.${await firmar(clavePanel, `sesion-chatman:${cuerpo}`)}`;
}

export async function leerSesion(clavePanel: string, valor: string | undefined, ahoraMs: number, aunqueVencida = false): Promise<Sesion | null> {
  if (!valor) return null;
  const partes = valor.split(".");
  if (partes.length !== 4) return null;
  const [uid, ver, vence, firma] = partes;
  if (![uid, ver, vence].every((n) => /^\d{1,16}$/.test(n)) || !firma) return null;
  if (Number(vence) <= ahoraMs && !aunqueVencida) return null;
  if (!(await iguales(firma, await firmar(clavePanel, `sesion-chatman:${uid}.${ver}.${vence}`)))) return null;
  return { uid: Number(uid), ver: Number(ver) };
}

export function leerGalleta(cabecera: string | null, nombre: string): string | undefined {
  for (const parte of (cabecera ?? "").split(";")) {
    const [clave, ...valor] = parte.trim().split("=");
    if (clave === nombre) return valor.join("=");
  }
  return undefined;
}

/** Barra lisa o con agua: es de cada aparato (la computadora puede ir lisa y el teléfono no), así que vive en él y no en la base. */
const GALLETA_BARRA = "barra_chatman";
export const quiereBarraLisa = (cabecera: string | null): boolean => leerGalleta(cabecera, GALLETA_BARRA) === "lisa";
export const galletaDeBarra = (lisa: boolean): string => `${GALLETA_BARRA}=${lisa ? "lisa" : ""}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${lisa ? 31_536_000 : 0}`;

export function galletaDeSesion(valor: string): string {
  return `${GALLETA}=${valor}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${GUARDADA_SEGUNDOS}`;
}

export const GALLETA_BORRADA = `${GALLETA}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
