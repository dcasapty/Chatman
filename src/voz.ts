/**
 * Leer el chat en voz alta, con las voces de Microsoft (Azure Speech, plan gratuito). El texto que se lee sale hacia ellos,
 * y solo si la persona dueña puso su llave y toca ▶. Reglas:
 *  - Nunca se pasa de lo gratis: las letras se apartan ANTES de pedir el audio, con condición, y se devuelven si no salió.
 *  - Cada audio se hace una sola vez y queda en R2: oírlo de nuevo no gasta.
 *  - Solo voces «Neural» normales: las «HD» no entran en lo gratis.
 */
import type { Agente, MensajeEnChat } from "./chat";
import type { Deposito } from "./media";

export const VOCES = {
  dalia: { nombre: "Dalia", acento: "México", tecnico: "es-MX-DaliaNeural" },
  jorge: { nombre: "Jorge", acento: "México", tecnico: "es-MX-JorgeNeural" },
  gonzalo: { nombre: "Gonzalo", acento: "Colombia", tecnico: "es-CO-GonzaloNeural" },
  juan: { nombre: "Juan", acento: "Costa Rica", tecnico: "es-CR-JuanNeural" },
  gerardo: { nombre: "Gerardo", acento: "México", tecnico: "es-MX-GerardoNeural" },
  yago: { nombre: "Yago", acento: "México", tecnico: "es-MX-YagoNeural" },
  carlos: { nombre: "Carlos", acento: "Honduras", tecnico: "es-HN-CarlosNeural" },
  dario: { nombre: "Darío", acento: "España", tecnico: "es-ES-DarioNeural" },
  teo: { nombre: "Teo", acento: "España", tecnico: "es-ES-TeoNeural" },
} as const;
export type NombreDeVoz = keyof typeof VOCES;
export const NOMBRES_DE_VOZ = Object.keys(VOCES) as NombreDeVoz[];
export const esVoz = (v: unknown): v is NombreDeVoz => typeof v === "string" && Object.hasOwn(VOCES, v);
/** La voz escogida; si no tiene, una fija según su número (así no cambia de voz de un día para otro). */
export const vozDe = (a: Pick<Agente, "id" | "voz"> | undefined): NombreDeVoz => (a && esVoz(a.voz) ? a.voz : NOMBRES_DE_VOZ[(a?.id ?? 0) % NOMBRES_DE_VOZ.length]);

/** Microsoft regala 500.000 letras al mes. Se para antes, por si ellos cuentan distinto. */
export const LETRAS_AL_MES = 480_000;
export const MENSAJES_POR_TANDA = 12;
export const LETRAS_POR_MENSAJE = 600;
const FORMATO = "audio-24khz-48kbitrate-mono-mp3";

export const fraseDeMuestra = (v: NombreDeVoz): string => `Hola, soy ${VOCES[v].nombre}. Así te leería el chat: ya quedó listo el arreglo, y pasaron todas las pruebas.`;

const hablado = (nombre: string): string => nombre.replace(/D´CASA/gi, "De Casa").replace(/C´BRIAN/gi, "Claude Brian").replace(/\p{Lu}{4,}/gu, (p) => p[0] + p.slice(1).toLowerCase());

/** Un mensaje como se dice, no como se escribe: sin códigos, enlaces ni rutas. Uno largo se corta en una frase y lo dice. */
export function paraOir(texto: string, autor: string): string {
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
  if (limpio.length <= LETRAS_POR_MENSAJE) return `${hablado(autor)}: ${limpio}`;
  const trozo = limpio.slice(0, LETRAS_POR_MENSAJE);
  const fin = Math.max(trozo.lastIndexOf(". "), trozo.lastIndexOf("? "), trozo.lastIndexOf("! "));
  return `${hablado(autor)}: ${fin > LETRAS_POR_MENSAJE / 3 ? trozo.slice(0, fin + 1) : `${trozo.slice(0, trozo.lastIndexOf(" "))}…`} El resto está en el chat.`;
}

export interface Dicho {
  voz: NombreDeVoz;
  texto: string;
}

/** Lo que se lee de una lista de mensajes: solo lo que escribieron los agentes, cada uno con su voz. */
export function loQueSeDice(mensajes: readonly MensajeEnChat[], agentes: readonly Agente[]): Array<Dicho & { id: number; autor: string }> {
  const de = new Map(agentes.map((a) => [a.nombre, a]));
  return mensajes.filter((m) => m.clase === "mensaje" && m.autor_oficio !== "dueno").map((m) => ({ id: m.id, autor: m.autor, voz: vozDe(de.get(m.autor)), texto: paraOir(m.texto, m.autor) }));
}

const enXml = (t: string): string => t.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
const huella = async (t: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");

export class Voz {
  constructor(
    private readonly db: D1Database,
    private readonly deposito: Deposito | undefined,
    private readonly cuenta: { llave: string; region: string } | undefined,
    private readonly traer: typeof fetch,
  ) {}

  get disponible(): boolean {
    return !!this.deposito && !!this.cuenta;
  }

  /** Cuántas letras se han leído este mes. */
  async gastado(ahora: Date): Promise<number> {
    return (await this.db.prepare("SELECT letras FROM voz_gasto WHERE mes = ?").bind(ahora.toISOString().slice(0, 7)).first<{ letras: number }>())?.letras ?? 0;
  }

  async oidoHasta(persona: number): Promise<number | null> {
    return (await this.db.prepare("SELECT mensaje FROM voz_oido WHERE persona = ?").bind(persona).first<{ mensaje: number }>())?.mensaje ?? null;
  }

  /** Nunca va para atrás: dos aparatos a la vez no hacen repetir lo ya oído. */
  async marcarOido(persona: number, mensaje: number): Promise<void> {
    if (!Number.isInteger(mensaje) || mensaje <= 0) return;
    await this.db.prepare("INSERT INTO voz_oido (persona, mensaje) VALUES (?, ?) ON CONFLICT (persona) DO UPDATE SET mensaje = excluded.mensaje WHERE excluded.mensaje > voz_oido.mensaje").bind(persona, mensaje).run();
  }

  /** El audio de una frase. `null`: no salió o se acabó lo gratis (no queda nada guardado ni gastado). */
  async clip(d: Dicho, ahora: Date): Promise<Uint8Array | null> {
    if (!this.deposito || !this.cuenta) return null;
    const clave = `voz/2/${d.voz}/${await huella(d.texto)}.mp3`;
    const guardado = await this.deposito.get(clave);
    if (guardado) return new Uint8Array(await guardado.arrayBuffer());
    const mes = ahora.toISOString().slice(0, 7);
    const n = d.texto.length;
    const cabe = await this.db
      .prepare("INSERT INTO voz_gasto (mes, letras) SELECT ?1, ?2 WHERE ?2 <= ?3 ON CONFLICT (mes) DO UPDATE SET letras = letras + ?2 WHERE letras + ?2 <= ?3 RETURNING letras")
      .bind(mes, n, LETRAS_AL_MES)
      .first();
    if (!cabe) return null;
    let audio: Uint8Array | null = null;
    try {
      const { tecnico } = VOCES[d.voz];
      const r = await this.traer(`https://${this.cuenta.region}.tts.speech.microsoft.com/cognitiveservices/v1`, {
        method: "POST",
        headers: { "Ocp-Apim-Subscription-Key": this.cuenta.llave, "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": FORMATO, "User-Agent": "lector" },
        body: `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${tecnico.slice(0, 5)}"><voice name="${tecnico}">${enXml(d.texto)}</voice></speak>`,
        signal: AbortSignal.timeout(20000),
      });
      if (r.ok) audio = new Uint8Array(await r.arrayBuffer());
      else console.error(`La voz contestó ${r.status}`);
    } catch {
      console.error("La voz no respondió");
    }
    if (!audio || audio.length < 500) {
      await this.db.prepare("UPDATE voz_gasto SET letras = letras - ? WHERE mes = ? AND letras >= ?").bind(n, mes, n).run();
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
