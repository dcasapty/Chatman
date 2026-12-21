/** La sesión del panel: una galleta firmada (HMAC), sin guardar nada en la base. */

export const GALLETA = "__Host-chatman";
export const DURACION_MS = 12 * 60 * 60 * 1000;

const codificador = new TextEncoder();

function aBase64Url(bytes: ArrayBuffer): string {
  let binario = "";
  for (const b of new Uint8Array(bytes)) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function firmar(clave: string, texto: string): Promise<string> {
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

export async function crearSesion(clavePanel: string, ahoraMs: number): Promise<string> {
  const vence = String(ahoraMs + DURACION_MS);
  return `${vence}.${await firmar(clavePanel, `sesion-chatman:${vence}`)}`;
}

export async function sesionValida(clavePanel: string, valor: string | undefined, ahoraMs: number): Promise<boolean> {
  if (!valor) return false;
  const [vence, firma, ...resto] = valor.split(".");
  if (resto.length || !/^\d{1,16}$/.test(vence ?? "") || !firma) return false;
  if (Number(vence) <= ahoraMs) return false;
  return iguales(firma, await firmar(clavePanel, `sesion-chatman:${vence}`));
}

export function leerGalleta(cabecera: string | null, nombre: string): string | undefined {
  for (const parte of (cabecera ?? "").split(";")) {
    const [clave, ...valor] = parte.trim().split("=");
    if (clave === nombre) return valor.join("=");
  }
  return undefined;
}

export function galletaDeSesion(valor: string): string {
  return `${GALLETA}=${valor}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${Math.floor(DURACION_MS / 1000)}`;
}

export const GALLETA_BORRADA = `${GALLETA}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;
