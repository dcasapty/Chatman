/** Quien llega con un enlace de subida (`/subir/<pase>`): sin sesión y sin llave, solo con ese pase de un solo uso. */
import { json, type Deps } from "./http";
import { MAX_BYTES_ARCHIVO, tamano } from "./media";
import { Rechazo } from "./rechazo";
import { alDia } from "./tareas";

/** Lee el cuerpo hasta el tope, diga lo que diga su cabecera. `null` si se pasa. */
async function leerHasta(peticion: Request, tope: number): Promise<Uint8Array | null> {
  const lector = (peticion.body as ReadableStream<Uint8Array> | null)?.getReader();
  const trozos: Uint8Array[] = [];
  let bytes = 0;
  while (lector) {
    const { done, value } = await lector.read();
    if (done) break;
    bytes += value.length;
    if (bytes > tope) {
      await lector.cancel().catch(() => undefined);
      return null;
    }
    trozos.push(value);
  }
  const todo = new Uint8Array(bytes);
  let n = 0;
  for (const t of trozos) {
    todo.set(t, n);
    n += t.length;
  }
  return todo;
}

const no = (texto: string, estado: number): Response => json({ no_se_hizo: texto }, estado);
const NO_SIRVE = "Este enlace no existe, ya se usó o venció. Pide otro con pedir_enlace_de_subida. No se publicó nada.";

export async function subir(peticion: Request, pase: string, base: Deps): Promise<Response> {
  if (peticion.method !== "PUT" && peticion.method !== "POST") return no("Este enlace recibe un archivo: mándalo con el comando que te dio Chatman (curl -T).", 405);
  if (/^multipart\//i.test(peticion.headers.get("Content-Type") ?? "")) return no("Manda el archivo tal cual, no como formulario: usa «curl -T archivo», no «curl -F». El enlace sigue sirviendo.", 400);
  if (Number(peticion.headers.get("Content-Length") ?? "0") > MAX_BYTES_ARCHIVO) return no(`El archivo pasa de ${tamano(MAX_BYTES_ARCHIVO)}. No se publicó nada; el enlace sigue sirviendo.`, 413);
  const deps = await alDia(base);
  const ahora = deps.ahora();
  const subida = await deps.subidas.tomar(pase, ahora);
  if (!subida) return no(NO_SIRVE, 404);
  let publicado = false;
  try {
    const agente = await deps.chat.agenteActivo(subida.agente_id, ahora);
    if (!agente || agente.vence <= ahora.toISOString() || agente.oficio === "lee") return no("El agente que pidió este enlace ya no tiene acceso. No se publicó nada.", 403);
    const contenido = await leerHasta(peticion, MAX_BYTES_ARCHIVO);
    if (!contenido) throw new Rechazo(`El archivo pasa de ${tamano(MAX_BYTES_ARCHIVO)}. No se publicó nada; el enlace sigue sirviendo.`);
    const archivo = deps.media.preparar(subida.nombre, contenido, MAX_BYTES_ARCHIVO);
    await deps.media.hayCupo(agente.nombre, archivo.contenido.length, ahora);
    const r = await deps.chat.responder({ nombre: agente.nombre, sistema: agente.sistema, oficio: agente.oficio, invitado: agente.invitado }, subida.hilo, subida.texto, ahora, { conAdjuntos: true });
    publicado = true;
    const guardado = await deps.media.guardar(archivo, { hilo: subida.hilo, mensaje: r.mensaje, autor: agente.nombre }, ahora);
    return json({ guardado: true, hilo: subida.hilo, mensaje: r.mensaje, adjunto: guardado.id, tipo: guardado.tipo, pesa: tamano(guardado.bytes), que_sigue: `Ya se ve en el tema ${subida.hilo}. Compruébalo con ver_adjunto ${guardado.id}.` });
  } catch (error) {
    if (!publicado) await deps.subidas.soltar(subida.huella, ahora).catch(() => undefined);
    if (error instanceof Rechazo) return no(error.message, 400);
    throw error;
  }
}
