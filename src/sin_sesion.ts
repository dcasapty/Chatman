/** Alguien llega al panel sin sesión (casi siempre, porque se le venció). Nunca se pierde en silencio lo que mandó. */
import { campos, guardarBorrador } from "./acciones";
import { rutaPropia } from "./borradores";
import { personaDe, vieneDelPanel } from "./entrada";
import { MAX_BYTES_ENVIO, type Deps, html, redirigir } from "./http";
import { paginaEntrar } from "./paginas";
import { puedeEscribir } from "./pantallas";
import { leerGalleta } from "./sesion";

const GALLETA_VOLVER = "__Host-chatman_volver";
const galleta = (valor: string, segundos: number): string => `${GALLETA_VOLVER}=${valor}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${segundos}`;
export const GALLETA_VOLVER_BORRADA = galleta("", 0);
const volverA = (a: string): Record<string, string> => ({ "Set-Cookie": galleta(encodeURIComponent(a), 900) });
/** Sin saber quién es, solo se lee un envío chico: lo justo para devolverle su texto. */
const MAX_BYTES_DESCONOCIDO = 64 * 1024;
const CON_BORRADOR = new Set(["/chat/decir", "/chat/responder", "/chat/ir"]);

/** Dónde estaba antes de que se le pidiera entrar. */
export function dondeEstaba(peticion: Request): string | null {
  try {
    return rutaPropia(decodeURIComponent(leerGalleta(peticion.headers.get("Cookie"), GALLETA_VOLVER) ?? ""));
  } catch {
    return null;
  }
}

function lugarDelFormulario(ruta: string, c: Record<string, string>): string {
  if (ruta === "/chat/ir") return rutaPropia(c.a) ?? "/chat";
  if (/^\d{1,9}$/.test(c.hilo ?? "")) return `/chat/hilo?${new URLSearchParams({ id: c.hilo, ...(c.cita ? { traer: c.cita } : {}) })}#responder`;
  const p = new URLSearchParams({ ...(c.sala ? { sala: c.sala } : {}), ...(c.responde ? { traer: `mensaje:${c.responde}` } : {}) }).toString();
  return `/chat${p ? `?${p}` : ""}#escribir`;
}

export async function sinSesion(peticion: Request, url: URL, deps: Deps, clave: string): Promise<Response> {
  const conGoogle = deps.google !== undefined;
  if (peticion.method !== "POST") {
    // Una imagen suelta también llega aquí: solo se recuerda una página.
    const pagina = (peticion.headers.get("Sec-Fetch-Dest") ?? "document") === "document" && !/^\/(media\/|agentes\/foto|personas\/foto|salir)/.test(url.pathname);
    const a = pagina && url.pathname !== "/" ? rutaPropia(url.pathname + url.search) : null;
    return redirigir("/entrar", a ? volverA(a) : {});
  }
  if (!vieneDelPanel(peticion, url)) return redirigir("/entrar");
  // La galleta vencida sigue firmada: no da acceso, pero dice a quién guardarle el mensaje.
  const era = await personaDe(peticion, deps, clave, true);
  const peso = Number(peticion.headers.get("Content-Length") ?? Infinity);
  if (peso > (era ? MAX_BYTES_ENVIO : MAX_BYTES_DESCONOCIDO)) return html(paginaEntrar("Tu sesión venció y lo último que hiciste no se guardó. Entra y vuelve a intentarlo.", conGoogle), 401);
  const { c, archivos } = await campos(peticion);
  const conArchivos = archivos.length > 0 || !!c.archivos;
  if (era && puedeEscribir(era) && CON_BORRADOR.has(url.pathname) && (await guardarBorrador(deps, era.id, c, conArchivos))) {
    const que = url.pathname === "/chat/ir" ? "Tu sesión venció. Lo que escribías no se ha enviado" : "Tu sesión venció y el mensaje NO se envió";
    return html(paginaEntrar(`${que}. Quedó guardado: entra de nuevo y te espera en el mismo lugar.${conArchivos ? " Los archivos hay que volver a elegirlos." : ""}`, conGoogle), 401, volverA(lugarDelFormulario(url.pathname, c)));
  }
  const escrito = [c.titulo, c.problema, c.solucion, c.texto, c.motivo, c.nota].filter((t) => t?.trim()).join("\n\n");
  return html(paginaEntrar(`Tu sesión venció y lo último que hiciste NO se guardó.${escrito ? " Copia tu texto antes de entrar." : " Entra y vuelve a intentarlo."}`, conGoogle, escrito), 401);
}
