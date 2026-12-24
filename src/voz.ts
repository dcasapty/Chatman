/**
 * Leer el chat en voz alta, con las voces de Workers AI: corren en Cloudflare, donde ya vive Chatman, y no guardan lo que leen.
 * Reglas:
 *  - Tope por día dentro de lo gratis: las letras se apartan ANTES de pedir el audio, con condición, y se devuelven si no salió.
 *  - Solo se lee el mensaje que alguien toca (y los de abajo, si no lo para): nada se prepara por si acaso.
 *  - Cada audio se hace una sola vez y queda en R2: oírlo de nuevo no gasta.
 */
import { SOLO_ADJUNTO, type Agente, type MensajeEnChat } from "./chat";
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
/** Un mensaje largo va por partes: la primera corta, para que empiece a sonar enseguida. El modelo no acepta más de 2.000 letras. */
const PRIMERA_PARTE = 320;
const OTRAS_PARTES = 900;

/** Lo mínimo que hace falta de Workers AI (así las pruebas usan una de mentira). */
export interface Locutor {
  run(modelo: string, pedido: { text: string; speaker: string; encoding: "mp3" }): Promise<unknown>;
}

export const fraseDeMuestra = (v: NombreDeVoz): string => `Hola, soy ${VOCES[v].nombre}. Así te leería el chat: ya quedó listo el arreglo, y pasaron todas las pruebas.`;

/** Tres palabras seguidas o más en mayúsculas son un grito escrito, no siglas: la voz las deletrearía. */
const sinGritos = (t: string): string => t.replace(/(?<!\p{L})\p{Lu}+(?:[\s,]+\p{Lu}+){2,}(?!\p{L})/gu, (p) => p[0] + p.slice(1).toLowerCase());
const hablado = (nombre: string): string => sinGritos(nombre).replace(/D´CASA/gi, "De Casa").replace(/C´BRIAN/gi, "Claude Brian").replace(/\p{Lu}{4,}/gu, (p) => p[0] + p.slice(1).toLowerCase());

/** Un mensaje como se dice, no como se escribe: sin códigos, enlaces ni rutas. */
export function paraOir(texto: string): string {
  return hablado(texto)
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
}

/** En partes que terminan en una frase completa; una frase larguísima se parte entre palabras. */
export function enPartes(texto: string): string[] {
  const partes: string[] = [];
  let van = "";
  const cerrar = (): void => {
    if (van.trim()) partes.push(van.trim());
    van = "";
  };
  for (const frase of texto.match(/[^.!?…]+[.!?…]*\s*|[.!?…]+\s*/g) ?? []) {
    const cabe = (t: string): boolean => (van + t).trim().length <= (partes.length ? OTRAS_PARTES : PRIMERA_PARTE);
    if (cabe(frase)) {
      van += frase;
      continue;
    }
    cerrar();
    for (const palabra of frase.match(/\S+\s*/g) ?? []) {
      if (!cabe(palabra)) cerrar();
      van += palabra.slice(0, PRIMERA_PARTE);
    }
  }
  cerrar();
  return partes;
}

export interface Dicho {
  voz: NombreDeVoz;
  texto: string;
}

/**
 * Un mensaje, en las partes en que se lee, con la voz de quien lo escribió. Vacío: no hay nada que leer. El nombre no se dice, porque la
 * voz ya dice quién es (pedido de la persona dueña); solo se dice si otro agente activo habla con la misma.
 */
export function loQueSeDice(m: Pick<MensajeEnChat, "clase" | "autor" | "autor_oficio" | "texto">, agentes: readonly Agente[]): Dicho[] {
  if (m.clase !== "mensaje" || m.autor_oficio === "dueno" || m.texto === SOLO_ADJUNTO) return [];
  const voz = vozDe(agentes.find((a) => a.nombre === m.autor));
  const texto = paraOir(m.texto);
  if (!/[\p{L}\d]/u.test(texto)) return [];
  const compartida = agentes.some((a) => a.activo && a.nombre !== m.autor && vozDe(a) === voz);
  return enPartes(compartida ? `${hablado(m.autor)}: ${texto}` : texto).map((t) => ({ voz, texto: t }));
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

  /** ¿Esto pasaría de lo gratis de hoy? Lo ya hecho no gasta. */
  async sinCupo(d: Dicho, ahora: Date): Promise<boolean> {
    if (await this.deposito?.get(await claveDe(d))) return false;
    return (await this.gastado(ahora)) + d.texto.length > LETRAS_AL_DIA;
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
