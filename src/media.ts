/**
 * Los archivos del chat: capturas, videos cortos, PDF y textos. El archivo vive en R2 y su ficha en la base.
 *
 * Reglas que evitan lo peor:
 *  - El tipo lo decide Chatman mirando los primeros bytes; el nombre y lo que diga quien lo sube no cuentan. Lo que
 *    no se reconoce (una página web, un SVG, un programa) no entra.
 *  - Se sirve siempre con su tipo exacto, sin dejar que el navegador adivine y dentro de una caja cerrada.
 *  - Una imagen no se puede «limpiar» como un texto: por eso un adjunto sí se puede retirar (se borra de R2 y queda
 *    la constancia de quién lo retiró).
 */
import { enTandas } from "./almacen";
import { Rechazo } from "./rechazo";
import { limpiar } from "./limpiador";

export const MAX_BYTES_ARCHIVO = 25 * 1024 * 1024;
export const MAX_BYTES_ARCHIVO_MCP = 5 * 1024 * 1024;
export const MAX_BYTES_FOTO = 5 * 1024 * 1024;
export const MAX_ARCHIVOS_POR_MENSAJE = 6;
export const MAX_BYTES_POR_DIA = 1024 * 1024 * 1024;
export const MAX_BYTES_POR_AUTOR_AL_DIA = 200 * 1024 * 1024;
export const MAX_TEXTO_PARA_AGENTE = 20000;

/** Lo mínimo que Chatman necesita de R2 (así las pruebas usan uno de mentira). */
export interface Deposito {
  put(clave: string, valor: ArrayBuffer | Uint8Array, opciones?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(clave: string, opciones?: { range?: { offset: number; length: number } }): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(clave: string): Promise<void>;
}

export interface Adjunto {
  id: number;
  hilo: number;
  mensaje: number;
  nombre: string;
  tipo: string;
  bytes: number;
  clave: string;
  sha256: string;
  autor: string;
  cuando: string;
  retirado: string;
  retirado_por: string;
}

export type Clase = "imagen" | "video" | "pdf" | "texto";

export function claseDe(tipo: string): Clase {
  if (tipo.startsWith("image/")) return "imagen";
  if (tipo.startsWith("video/")) return "video";
  return tipo === "application/pdf" ? "pdf" : "texto";
}

const EXTENSIONES_DE_TEXTO = /\.(txt|log|md|json|csv|yml|yaml|diff|patch)$/i;

function empieza(b: Uint8Array, firma: number[], desde = 0): boolean {
  return firma.every((v, i) => b[desde + i] === v);
}

/** El tipo real del archivo, por su contenido. `null` = no es de los que Chatman acepta. */
export function reconocer(b: Uint8Array, nombre: string): string | null {
  if (empieza(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (empieza(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (empieza(b, [0x47, 0x49, 0x46, 0x38])) return "image/gif";
  if (empieza(b, [0x52, 0x49, 0x46, 0x46]) && empieza(b, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (empieza(b, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (empieza(b, [0x66, 0x74, 0x79, 0x70], 4)) return "video/mp4";
  if (empieza(b, [0x1a, 0x45, 0xdf, 0xa3])) return "video/webm";
  if (EXTENSIONES_DE_TEXTO.test(nombre) && !b.subarray(0, 4096).includes(0)) {
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(b);
      return "text/plain";
    } catch {
      return null;
    }
  }
  return null;
}

/** Un nombre de archivo sin rutas ni signos raros. */
export function nombreSeguro(nombre: string): string {
  const limpio = limpiar(nombre.split(/[\\/]/).pop() ?? "").texto.replace(/[^\p{L}\p{N}._ -]/gu, "_").replace(/\s+/g, " ").trim().slice(0, 80);
  return limpio && limpio !== "." && limpio !== ".." ? limpio : "archivo";
}

async function huella(b: Uint8Array): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export function tamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export class Media {
  constructor(private readonly db: D1Database, private readonly deposito: Deposito | undefined) {}

  get disponible(): boolean {
    return this.deposito !== undefined;
  }

  /** Revisa un archivo antes de guardarlo. Devuelve su tipo real y su contenido (un texto ya pasa por el limpiador). */
  preparar(nombre: string, contenido: Uint8Array, maximo = MAX_BYTES_ARCHIVO): { nombre: string; tipo: string; contenido: Uint8Array } {
    if (!this.deposito) throw new Rechazo("Chatman todavía no tiene dónde guardar archivos (falta conectar R2).");
    const seguro = nombreSeguro(nombre);
    if (!contenido.length) throw new Rechazo(`El archivo «${seguro}» está vacío.`);
    if (contenido.length > maximo) throw new Rechazo(`El archivo «${seguro}» pesa ${tamano(contenido.length)}; el tope es ${tamano(maximo)}. No se guardó nada.`);
    const tipo = reconocer(contenido, seguro);
    if (!tipo) throw new Rechazo(`El archivo «${seguro}» no es de los que se aceptan: imágenes (PNG, JPG, GIF, WebP), video (MP4, WebM), PDF y texto (txt, log, md, json, csv, yml, diff).`);
    if (tipo === "text/plain") return { nombre: seguro, tipo, contenido: new TextEncoder().encode(limpiar(new TextDecoder().decode(contenido)).texto) };
    return { nombre: seguro, tipo, contenido };
  }

  /** Guarda la foto de un agente o de una persona y devuelve su clave. Solo imágenes, reconocidas por su contenido. */
  async guardarFoto(de: number, foto: { tipo: string; contenido: Uint8Array }, quien: "agentes" | "personas" = "agentes"): Promise<string> {
    const clave = `${quien}/${de}/${[...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
    await this.deposito!.put(clave, foto.contenido, { httpMetadata: { contentType: foto.tipo } });
    return clave;
  }

  prepararFoto(nombre: string, contenido: Uint8Array): { tipo: string; contenido: Uint8Array } {
    const listo = this.preparar(nombre, contenido, MAX_BYTES_FOTO);
    if (claseDe(listo.tipo) !== "imagen") throw new Rechazo("La foto tiene que ser una imagen: PNG, JPG, WebP o GIF. No se cambió nada.");
    return listo;
  }

  async leerFoto(clave: string): Promise<Uint8Array | null> {
    const objeto = clave && this.deposito ? await this.deposito.get(clave) : null;
    return objeto ? new Uint8Array(await objeto.arrayBuffer()) : null;
  }

  /** Borra una foto que ya nadie usa. Si no se puede, queda suelta en el depósito: no estorba a nadie. */
  async borrarFoto(clave: string): Promise<void> {
    if (/^(agentes|personas)\//.test(clave)) await this.deposito?.delete(clave).catch(() => undefined);
  }

  /**
   * ¿Cabe lo que se quiere subir? Se pregunta ANTES de publicar el mensaje, para no dejar un mensaje sin su archivo.
   * Hay un tope por autor (así uno solo no deja a los demás sin poder subir) y otro para todos.
   */
  async hayCupo(autor: string, bytes: number, ahora: Date): Promise<void> {
    if (!bytes) return;
    const desde = new Date(ahora.getTime() - 86400000).toISOString();
    const hoy = await this.db
      .prepare("SELECT COALESCE(SUM(bytes), 0) AS todos, COALESCE(SUM(CASE WHEN autor = ? THEN bytes ELSE 0 END), 0) AS suyos FROM adjuntos WHERE cuando > ?")
      .bind(autor, desde)
      .first<{ todos: number; suyos: number }>();
    if ((hoy?.suyos ?? 0) + bytes > MAX_BYTES_POR_AUTOR_AL_DIA) throw new Rechazo("Llegaste a tu tope de archivos de hoy. No se publicó nada; vuelve a intentarlo mañana.");
    if ((hoy?.todos ?? 0) + bytes > MAX_BYTES_POR_DIA) throw new Rechazo("Se llegó al tope de archivos de hoy para todos. No se publicó nada; avisa a la persona dueña.");
  }

  async guardar(archivo: { nombre: string; tipo: string; contenido: Uint8Array }, destino: { hilo: number; mensaje: number; autor: string }, ahora: Date): Promise<Adjunto> {
    const sha = await huella(archivo.contenido);
    const azar = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const clave = `hilos/${destino.hilo}/${sha.slice(0, 16)}-${azar}`;
    // Primero la ficha y después el archivo: si el archivo no llega a guardarse, la ficha se marca retirada y nada
    // queda suelto en el depósito sin que la base lo sepa.
    await this.db
      .prepare("INSERT INTO adjuntos (hilo, mensaje, nombre, tipo, bytes, clave, sha256, autor, cuando) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(destino.hilo, destino.mensaje, archivo.nombre, archivo.tipo, archivo.contenido.length, clave, sha, destino.autor, ahora.toISOString())
      .run();
    try {
      await this.deposito!.put(clave, archivo.contenido, { httpMetadata: { contentType: archivo.tipo } });
    } catch (error) {
      await this.db.prepare("UPDATE adjuntos SET retirado = ?, retirado_por = 'Chatman (no se pudo guardar)' WHERE clave = ?").bind(ahora.toISOString(), clave).run();
      throw error;
    }
    return (await this.db.prepare("SELECT * FROM adjuntos WHERE clave = ?").bind(clave).first<Adjunto>())!;
  }

  async deHilo(hilo: number): Promise<Adjunto[]> {
    const { results } = await this.db.prepare("SELECT * FROM adjuntos WHERE hilo = ? ORDER BY id").bind(hilo).all<Adjunto>();
    return results;
  }

  /**
   * Las imágenes a la vista de un tema, en orden, para pasar de una a otra en el visor. Las últimas 500: si son más, quedan fuera las
   * más viejas (el visor de una de esas se abre sola, sin vecinas).
   */
  async imagenesDe(hilo: number): Promise<Array<Pick<Adjunto, "id" | "mensaje" | "nombre">>> {
    const { results } = await this.db.prepare("SELECT id, mensaje, nombre FROM adjuntos WHERE hilo = ? AND retirado = '' AND tipo LIKE 'image/%' ORDER BY id DESC LIMIT 500").bind(hilo).all<Pick<Adjunto, "id" | "mensaje" | "nombre">>();
    return results.reverse();
  }

  /** Los archivos de estos mensajes, sean del tema que sean. */
  /** Los de un mensaje en adelante (ver `Menciones.desdeMensaje`). null si no cupieron todos. */
  async desdeMensaje(mensaje: number): Promise<Adjunto[] | null> {
    const { results } = await this.db.prepare("SELECT * FROM adjuntos WHERE mensaje >= ? ORDER BY id LIMIT 1000").bind(mensaje).all<Adjunto>();
    return results.length < 1000 ? results : null;
  }

  async deMensajes(ids: readonly number[]): Promise<Adjunto[]> {
    const todos: Adjunto[] = [];
    for (const tanda of enTandas(ids)) todos.push(...(await this.db.prepare(`SELECT * FROM adjuntos WHERE mensaje IN (${tanda.map(() => "?").join(",")}) ORDER BY id LIMIT 1000`).bind(...tanda).all<Adjunto>()).results);
    return todos;
  }

  async porId(id: number): Promise<Adjunto | null> {
    return Number.isInteger(id) && id > 0 ? await this.db.prepare("SELECT * FROM adjuntos WHERE id = ?").bind(id).first<Adjunto>() : null;
  }

  async contenido(adjunto: Adjunto, tramo?: { offset: number; length: number }): Promise<Uint8Array | null> {
    if (!this.deposito || adjunto.retirado) return null;
    const objeto = await this.deposito.get(adjunto.clave, tramo ? { range: tramo } : undefined);
    return objeto ? new Uint8Array(await objeto.arrayBuffer()) : null;
  }

  /** Retira un adjunto: borra el archivo de R2 y deja escrito quién y cuándo. No se puede deshacer. */
  async retirar(id: number, quien: string, ahora: Date): Promise<Adjunto> {
    const adjunto = await this.porId(id);
    if (!adjunto) throw new Rechazo("Ese adjunto no existe.");
    if (adjunto.retirado) throw new Rechazo("Ese adjunto ya estaba retirado.");
    await this.deposito?.delete(adjunto.clave);
    await this.db.prepare("UPDATE adjuntos SET retirado = ?, retirado_por = ? WHERE id = ?").bind(ahora.toISOString(), quien, id).run();
    return (await this.porId(id))!;
  }
}
