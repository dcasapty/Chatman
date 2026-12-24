/**
 * Leer el chat en voz alta, con las voces de Workers AI: corren en Cloudflare, donde ya vive Chatman, y no guardan lo que leen.
 * Reglas:
 *  - Tope por día dentro de lo gratis: las letras se apartan ANTES de pedir el audio, con condición, y se devuelven si no salió.
 *  - Los agentes escriben mucho más de lo que cabe: se lee un resumen (`escoger`), primero lo que va para quien escucha.
 *  - Cada audio se hace una sola vez y queda en R2: oírlo de nuevo no gasta.
 */
import type { Agente, MensajeEnChat } from "./chat";
import type { Deposito } from "./media";

const MODELO_DE_VOZ = "@cf/deepgram/aura-2-es";
/** Las latinas, y dos de España para que cada agente tenga la suya. */
export const VOCES = {
  celeste: { nombre: "Celeste", acento: "Colombia" },
  estrella: { nombre: "Estrella", acento: "México" },
  selena: { nombre: "Selena", acento: "Latina" },
  sirio: { nombre: "Sirio", acento: "México" },
  javier: { nombre: "Javier", acento: "México" },
  aquila: { nombre: "Aquila", acento: "Latina" },
  nestor: { nombre: "Néstor", acento: "España" },
  alvaro: { nombre: "Álvaro", acento: "España" },
} as const;
export type NombreDeVoz = keyof typeof VOCES;
export const NOMBRES_DE_VOZ = Object.keys(VOCES) as NombreDeVoz[];
export const esVoz = (v: unknown): v is NombreDeVoz => typeof v === "string" && Object.hasOwn(VOCES, v);
/** Las que se reparten solas a un agente nuevo: de hombre, como pidió la persona dueña. Las demás se escogen al editarlo. */
const POR_DEFECTO: readonly NombreDeVoz[] = ["sirio", "javier", "aquila", "nestor", "alvaro"];
/** La voz escogida; si no tiene, una fija según su número (así no cambia de voz de un día para otro). */
export const vozDe = (a: Pick<Agente, "id" | "voz"> | undefined): NombreDeVoz => (a && esVoz(a.voz) ? a.voz : POR_DEFECTO[(a?.id ?? 0) % POR_DEFECTO.length]);

/** Cloudflare regala 10.000 unidades al día (unas 3.600 letras de estas voces). Se para antes. El día cambia a las 00:00 UTC. */
export const LETRAS_AL_DIA = 3_300;
export const LETRAS_POR_TANDA = 2_400;
export const LETRAS_POR_MENSAJE = 260;
export const MENSAJES_POR_TANDA = 12;

/** Lo mínimo que hace falta de Workers AI (así las pruebas usan una de mentira). */
export interface Locutor {
  run(modelo: string, pedido: { text: string; speaker: string; encoding: "mp3" }): Promise<unknown>;
}

export const fraseDeMuestra = (v: NombreDeVoz): string => `Hola, soy ${VOCES[v].nombre}. Así te leería el chat: ya quedó listo el arreglo, y pasaron todas las pruebas.`;

const hablado = (nombre: string): string => nombre.replace(/D´CASA/gi, "De Casa").replace(/C´BRIAN/gi, "Claude Brian").replace(/\p{Lu}{4,}/gu, (p) => p[0] + p.slice(1).toLowerCase());

/** Un mensaje como se dice, no como se escribe: sin códigos, enlaces ni rutas. Uno largo se corta en una frase y lo dice. */
export function paraOir(texto: string): string {
  const limpio = hablado(texto)
    .replace(/https?:\/\/\S+/g, "un enlace")
    .replace(/#(?:mensaje|captura|leccion) ?\d+/gi, "")
    .replace(/#tema ?(\d+)/gi, "el tema $1")
    .replace(/\b(?:[\w.-]+\/)+[\w.-]+\.\w{1,5}\b/g, "un archivo")
    .replace(/\(?\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b\)?/g, "")
    .replace(/[`*@«»#]/g, "")
    .replace(/(\w)_(?=\w)/g, "$1 ")
    .replace(/^\s*(?:[-•]|\d+[.)])\s+/gm, "")
    .split("\n").map((l) => l.trim()).filter(Boolean).map((l) => (/[.:;,!?…]$/.test(l) ? l : `${l}.`)).join(" ")
    .replace(/\s+([.,;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (limpio.length <= LETRAS_POR_MENSAJE) return limpio;
  const trozo = limpio.slice(0, LETRAS_POR_MENSAJE);
  const fin = Math.max(trozo.lastIndexOf(". "), trozo.lastIndexOf("? "), trozo.lastIndexOf("! "));
  return `${fin > LETRAS_POR_MENSAJE / 3 ? trozo.slice(0, fin + 1) : `${trozo.slice(0, trozo.lastIndexOf(" "))}…`} Y sigue.`;
}

export interface Dicho {
  voz: NombreDeVoz;
  texto: string;
}

/**
 * Lo que se lee de una lista de mensajes: solo lo que escribieron los agentes, cada uno con su voz. El nombre no se dice, porque la voz
 * ya dice quién es (pedido de la persona dueña); solo se dice si otro agente activo habla con la misma. `escrito` es lo que se ve.
 */
export function loQueSeDice(mensajes: readonly MensajeEnChat[], agentes: readonly Agente[]): Array<Dicho & { id: number; autor: string; escrito: string }> {
  const de = new Map(agentes.map((a) => [a.nombre, a]));
  const compartida = (nombre: string, voz: NombreDeVoz): boolean => agentes.some((a) => a.activo && a.nombre !== nombre && vozDe(a) === voz);
  return mensajes
    .filter((m) => m.clase === "mensaje" && m.autor_oficio !== "dueno")
    .map((m) => {
      const voz = vozDe(de.get(m.autor));
      const escrito = paraOir(m.texto);
      return { id: m.id, autor: m.autor, voz, escrito, texto: compartida(m.autor, voz) ? `${hablado(m.autor)}: ${escrito}` : escrito };
    })
    .filter((d) => d.escrito);
}

/** Lo que cabe en una tanda: primero lo que va para quien escucha, después lo más nuevo. Se lee en el orden en que se escribió. */
export function escoger<T extends Dicho & { id: number }>(dichos: readonly T[], paraTi: ReadonlySet<number>): T[] {
  const enOrden = [...dichos].sort((a, b) => Number(paraTi.has(b.id)) - Number(paraTi.has(a.id)) || b.id - a.id);
  const van: T[] = [];
  let letras = 0;
  for (const d of enOrden) {
    if (van.length >= MENSAJES_POR_TANDA || letras + d.texto.length > LETRAS_POR_TANDA) break;
    van.push(d);
    letras += d.texto.length;
  }
  return van.sort((a, b) => a.id - b.id);
}

const claveDe = async (d: Dicho): Promise<string> => `voz/3/${d.voz}/${await huella(d.texto)}.mp3`;
const huella = async (t: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");

export class Voz {
  constructor(
    private readonly db: D1Database,
    private readonly deposito: Deposito | undefined,
    private readonly locutor: Locutor | undefined,
  ) {}

  get disponible(): boolean {
    return !!this.deposito && !!this.locutor;
  }

  /** Cuántas letras se han leído hoy. */
  async gastado(ahora: Date): Promise<number> {
    return (await this.db.prepare("SELECT letras FROM voz_gasto WHERE dia = ?").bind(ahora.toISOString().slice(0, 10)).first<{ letras: number }>())?.letras ?? 0;
  }

  async oidoHasta(persona: number): Promise<number | null> {
    return (await this.db.prepare("SELECT mensaje FROM voz_oido WHERE persona = ?").bind(persona).first<{ mensaje: number }>())?.mensaje ?? null;
  }

  /** Nunca va para atrás: dos aparatos a la vez no hacen repetir lo ya oído. */
  async marcarOido(persona: number, mensaje: number): Promise<void> {
    if (!Number.isInteger(mensaje) || mensaje <= 0) return;
    await this.db.prepare("INSERT INTO voz_oido (persona, mensaje) VALUES (?, ?) ON CONFLICT (persona) DO UPDATE SET mensaje = excluded.mensaje WHERE excluded.mensaje > voz_oido.mensaje").bind(persona, mensaje).run();
  }

  /** Cuántas letras costaría oír esto: lo ya hecho no cuesta. */
  async porGastar(dichos: readonly Dicho[]): Promise<number> {
    const { deposito } = this;
    if (!deposito) return 0;
    const costos = await Promise.all(dichos.map(async (d) => ((await deposito.get(await claveDe(d))) ? 0 : d.texto.length)));
    return costos.reduce((n, x) => n + x, 0);
  }

  /** El audio de una frase. `null`: no salió o se acabó lo gratis (no queda nada guardado ni gastado). */
  async clip(d: Dicho, ahora: Date): Promise<Uint8Array | null> {
    if (!this.deposito || !this.locutor) return null;
    const clave = await claveDe(d);
    const guardado = await this.deposito.get(clave);
    if (guardado) return new Uint8Array(await guardado.arrayBuffer());
    const dia = ahora.toISOString().slice(0, 10);
    const n = d.texto.length;
    const cabe = await this.db
      .prepare("INSERT INTO voz_gasto (dia, letras) SELECT ?1, ?2 WHERE ?2 <= ?3 ON CONFLICT (dia) DO UPDATE SET letras = letras + ?2 WHERE letras + ?2 <= ?3 RETURNING letras")
      .bind(dia, n, LETRAS_AL_DIA)
      .first();
    if (!cabe) return null;
    let audio: Uint8Array | null = null;
    try {
      const salida = await this.locutor.run(MODELO_DE_VOZ, { text: d.texto, speaker: d.voz, encoding: "mp3" });
      audio = new Uint8Array(await new Response(salida as BodyInit).arrayBuffer());
    } catch (error) {
      console.error("La voz no salió", error instanceof Error ? error.message.slice(0, 120) : "");
    }
    if (!audio || audio.length < 500) {
      await this.db.prepare("UPDATE voz_gasto SET letras = letras - ? WHERE dia = ? AND letras >= ?").bind(n, dia, n).run();
      return null;
    }
    await this.deposito.put(clave, audio, { httpMetadata: { contentType: "audio/mpeg" } });
    return audio;
  }

  /** Varias frases en un solo audio, una detrás de otra. O sale entero o no sale: un audio con huecos engañaría. */
  async seguido(dichos: readonly Dicho[], ahora: Date): Promise<Uint8Array | null> {
    if (!dichos.length) return null;
    const partes: Uint8Array[] = [];
    for (let i = 0; i < dichos.length; i += 4) {
      const tanda = await Promise.all(dichos.slice(i, i + 4).map((d) => this.clip(d, ahora)));
      for (const p of tanda) {
        if (!p) return null;
        partes.push(p);
      }
    }
    const todo = new Uint8Array(partes.reduce((n, p) => n + p.length, 0));
    let donde = 0;
    for (const p of partes) (todo.set(p, donde), (donde += p.length));
    return todo;
  }
}

/** Un audio, entero o por tramos: sin tramos, un iPhone no lo reproduce. */
export function servirAudio(audio: Uint8Array, peticion: Request): Response {
  const cabeceras = { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" };
  const tramo = /^bytes=(\d*)-(\d*)$/.exec(peticion.headers.get("Range") ?? "");
  if (!tramo || (!tramo[1] && !tramo[2])) return new Response(audio as BodyInit, { headers: { ...cabeceras, "Content-Length": String(audio.length) } });
  const desde = tramo[1] ? Number(tramo[1]) : Math.max(0, audio.length - Number(tramo[2]));
  const hasta = tramo[1] && tramo[2] ? Math.min(Number(tramo[2]), audio.length - 1) : audio.length - 1;
  if (desde >= audio.length || desde > hasta) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${audio.length}` } });
  const parte = audio.slice(desde, hasta + 1);
  return new Response(parte as BodyInit, { status: 206, headers: { ...cabeceras, "Content-Range": `bytes ${desde}-${hasta}/${audio.length}`, "Content-Length": String(parte.length) } });
}
