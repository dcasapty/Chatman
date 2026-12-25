/**
 * Leer el chat en voz alta. Las voces de la casa (Workers AI) corren en Cloudflare, donde ya vive Chatman. Las de fuera (Grok, MiniMax) se
 * piden por la misma cuenta y gastan del saldo que la persona dueña haya cargado: sin llave nueva. Lo que se lee con ellas pasa por esa marca.
 * Reglas:
 *  - Tope por día, aprobado por la persona dueña: las letras se apartan ANTES de pedir el audio, con condición, y se devuelven si no salió.
 *  - Solo se lee el mensaje que alguien toca (y los de abajo, si no lo para). Por adelantado va nada más la primera frase, que es corta, de
 *    los últimos mensajes a la vista: así suena al tocar.
 *  - Cada audio se hace una sola vez y queda en R2: oírlo de nuevo no gasta.
 */
import { SOLO_ADJUNTO, type Agente, type MensajeEnChat } from "./chat";
import type { Deposito } from "./media";

type Motor = "casa" | "grok" | "minimax";
/** `peso`: cuánto cuesta una letra frente a una de la casa (0,03 USD las mil). Así el tope del día vale lo mismo con cualquier voz. */
const MOTORES: Record<Motor, { modelo: string; peso: number; pedir: (text: string, voz: string) => Record<string, unknown> }> = {
  casa: { modelo: "@cf/deepgram/aura-2-es", peso: 1, pedir: (text, speaker) => ({ text, speaker, encoding: "mp3" }) },
  grok: { modelo: "xai/grok-tts", peso: 0.5, pedir: (text, voice_id) => ({ text, voice_id, language: "es-MX" }) },
  minimax: { modelo: "minimax/speech-2.8-turbo", peso: 2, pedir: (text, voice_id) => ({ text, voice_id, speed: 1, volume: 1, pitch: 0, format: "mp3" }) },
};
interface FichaDeVoz {
  nombre: string;
  acento: string;
  /** Las de fuera: quién la hace, cómo se llama allá y qué voz de la casa habla en su lugar si no sale (por ejemplo, sin saldo). */
  fuera?: { motor: Exclude<Motor, "casa">; id: string; respaldo: "celeste" | "sirio" | "javier" | "aquila" };
}
const grok = (nombre: string, acento: string, id: string, respaldo: "celeste" | "sirio" | "javier" | "aquila"): FichaDeVoz => ({ nombre, acento, fuera: { motor: "grok", id, respaldo } });
const minimax = (nombre: string, acento: string, id: string, respaldo: "celeste" | "sirio" | "javier" | "aquila"): FichaDeVoz => ({ nombre, acento, fuera: { motor: "minimax", id: `Spanish_${id}`, respaldo } });
/** Solo latinas: las de España no le gustaron a la persona dueña. */
export const VOCES = {
  celeste: { nombre: "Celeste", acento: "Colombia" },
  estrella: { nombre: "Estrella", acento: "México" },
  selena: { nombre: "Selena", acento: "Latina" },
  sirio: { nombre: "Sirio", acento: "México" },
  javier: { nombre: "Javier", acento: "México" },
  aquila: { nombre: "Aquila", acento: "Latina" },
  "grok-rex": grok("Rex", "seguro", "rex", "javier"),
  "grok-leo": grok("Leo", "con autoridad", "leo", "sirio"),
  "grok-sal": grok("Sal", "equilibrado", "sal", "aquila"),
  "grok-ara": grok("Ara", "cálida", "ara", "celeste"),
  "grok-eve": grok("Eve", "con energía", "eve", "celeste"),
  mateo: minimax("Mateo", "pensativo", "ThoughtfulMan", "javier"),
  ruben: minimax("Rubén", "alegre", "Jovialman", "sirio"),
  elias: minimax("Elías", "narrador", "Narrator", "aquila"),
  tomas: minimax("Tomás", "mentor tranquilo", "Steadymentor", "javier"),
  chente: minimax("Chente", "comediante", "Comedian", "sirio"),
  gael: minimax("Gael", "voz grave", "Deep-tonedMan", "aquila"),
  abril: minimax("Abril", "serena", "SereneWoman", "celeste"),
  renata: minimax("Renata", "segura", "ConfidentWoman", "celeste"),
} satisfies Record<string, FichaDeVoz>;
export type NombreDeVoz = keyof typeof VOCES;
const ficha = (v: NombreDeVoz): FichaDeVoz => VOCES[v];
export const MARCAS = { grok: "Grok", minimax: "MiniMax" } as const;
/** La marca que hace la voz; «»: es de la casa. */
export const marcaDe = (v: NombreDeVoz): string => (ficha(v).fuera ? MARCAS[ficha(v).fuera!.motor] : "");
export const NOMBRES_DE_VOZ = Object.keys(VOCES) as NombreDeVoz[];
export const esVoz = (v: unknown): v is NombreDeVoz => typeof v === "string" && Object.hasOwn(VOCES, v);
/** Las que se reparten solas a un agente nuevo: de hombre, como pidió la persona dueña. Las demás se escogen al editarlo. */
const POR_DEFECTO: readonly NombreDeVoz[] = ["sirio", "javier", "aquila"];
/** La voz escogida; si no tiene, una fija según su número (así no cambia de voz de un día para otro). */
export const vozDe = (a: Pick<Agente, "id" | "voz"> | undefined): NombreDeVoz => (a && esVoz(a.voz) ? a.voz : POR_DEFECTO[(a?.id ?? 0) % POR_DEFECTO.length]);

/**
 * Cloudflare regala unas 3.600 letras al día y cobra el resto en su cuenta de pago. Este tope lo aceptó la persona dueña (2026-12-24):
 * unos 45 mensajes al día. El día cambia a las 00:00 UTC.
 */
export const LETRAS_AL_DIA = 20_000;
/**
 * Un mensaje largo va por partes que crecen. No suena nada hasta que una parte está hecha entera. Medido en vivo: se hacen unas 45 letras
 * por segundo y se hablan unas 15. Mientras suena una se hace la que sigue, así que cada una puede medir, como mucho, unas dos veces y
 * media la anterior: si no, hay un silencio en medio (`test/voz.test.ts` lo comprueba).
 */
export const PARTES = [80, 200, 440] as const;
const MAS_LARGA = PARTES[2];

/** Lo mínimo que hace falta de Workers AI (así las pruebas usan una de mentira). */
export interface Locutor {
  run(modelo: string, pedido: Record<string, unknown>, opciones?: { gateway: { id: string; collectLog: boolean } }): Promise<unknown>;
}

/** El audio que devolvió el modelo: los de la casa lo dan tal cual; los de fuera, una dirección donde recogerlo. */
async function bytesDe(salida: unknown): Promise<Uint8Array> {
  const s = salida as { audio?: unknown; result?: { audio?: unknown } } | null;
  const donde = s?.result?.audio ?? s?.audio;
  if (typeof donde !== "string") return new Uint8Array(await new Response(salida as BodyInit).arrayBuffer());
  if (!donde.startsWith("https://")) throw new Error("no dio una dirección");
  const r = await fetch(donde);
  if (!r.ok) throw new Error(`no se pudo recoger (${r.status})`);
  return new Uint8Array(await r.arrayBuffer());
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
    .replace(/[`*@«»#[\]<>]/g, "")
    .replace(/(\w)_(?=\w)/g, "$1 ")
    .replace(/^\s*(?:[-•]|\d+[.)])\s+/gm, "")
    .split("\n").map((l) => l.trim()).filter(Boolean).map((l) => (/[.:;,!?…]$/.test(l) ? l : `${l}.`)).join(" ")
    .replace(/\s+([.,;:])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** En partes que terminan en una frase completa. Si la primera es larga se corta en una coma; una larguísima, entre palabras. */
export function enPartes(texto: string): string[] {
  const partes: string[] = [];
  let van = "";
  const cerrar = (): void => {
    if (van.trim()) partes.push(van.trim());
    van = "";
  };
  const frases = texto.match(/[^.!?…]+[.!?…]*\s*|[.!?…]+\s*/g) ?? [];
  const primera = frases[0] ?? "";
  const coma = primera.trim().length > PARTES[0] ? /^[^]{20,78}[,;:]\s/.exec(primera)?.[0] : undefined;
  if (coma) frases.splice(0, 1, coma, primera.slice(coma.length));
  const cabe = (t: string): boolean => (van + t).trim().length <= (PARTES[partes.length] ?? MAS_LARGA);
  for (const frase of frases) {
    if (cabe(frase)) {
      van += frase;
      continue;
    }
    cerrar();
    for (const palabra of frase.match(/\S+\s*/g) ?? []) {
      if (!cabe(palabra)) cerrar();
      van += palabra.slice(0, PARTES[0]);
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

/** Lo que cuenta para el tope: letras de la casa, o su equivalente en precio. */
const letrasDe = (d: Dicho): number => Math.ceil(d.texto.length * MOTORES[ficha(d.voz).fuera?.motor ?? "casa"].peso);
const claveDe = async (d: Dicho): Promise<string> => `voz/3/${d.voz}/${await huella(d.texto)}.mp3`;
const huella = async (t: string): Promise<string> => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)))].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");

export class Voz {
  constructor(
    private readonly db: D1Database,
    private readonly deposito: Deposito | undefined,
    private readonly locutor: Locutor | undefined,
  ) {}

  /** Cómo salió el último audio, para la medida de velocidad: quién lo hizo y si se hizo, ya estaba guardado o falló (y por qué). */
  como = "";

  get disponible(): boolean {
    return !!this.deposito && !!this.locutor;
  }

  /** Cuántas letras se han leído hoy. */
  async gastado(ahora: Date): Promise<number> {
    return (await this.db.prepare("SELECT letras FROM voz_gasto WHERE dia = ?").bind(ahora.toISOString().slice(0, 10)).first<{ letras: number }>())?.letras ?? 0;
  }

  /** ¿Esto pasaría del tope de hoy? Lo ya hecho no gasta. */
  async sinCupo(d: Dicho, ahora: Date): Promise<boolean> {
    if (await this.deposito?.get(await claveDe(d))) return false;
    return (await this.gastado(ahora)) + letrasDe(d) > LETRAS_AL_DIA;
  }

  /** Como `clip`, pero si una voz de fuera no sale, lo lee su respaldo de la casa: un mensaje no se queda mudo por falta de saldo. */
  async oir(d: Dicho, ahora: Date): Promise<Uint8Array | null> {
    const audio = await this.clip(d, ahora);
    const respaldo = ficha(d.voz).fuera?.respaldo;
    return audio ?? (respaldo ? this.clip({ ...d, voz: respaldo }, ahora) : null);
  }

  /** El audio de una frase. `null`: no salió o se llegó al tope (no queda nada guardado ni gastado). */
  async clip(d: Dicho, ahora: Date): Promise<Uint8Array | null> {
    if (!this.deposito || !this.locutor) return null;
    const clave = await claveDe(d);
    const guardado = await this.deposito.get(clave);
    const quien = ficha(d.voz).fuera?.motor ?? "casa";
    if (guardado) {
      this.como = `${quien} guardada`;
      return new Uint8Array(await guardado.arrayBuffer());
    }
    const dia = ahora.toISOString().slice(0, 10);
    const n = letrasDe(d);
    const { fuera } = ficha(d.voz);
    const motor = MOTORES[fuera?.motor ?? "casa"];
    const cabe = await this.db
      .prepare("INSERT INTO voz_gasto (dia, letras) SELECT ?1, ?2 WHERE ?2 <= ?3 ON CONFLICT (dia) DO UPDATE SET letras = letras + ?2 WHERE letras + ?2 <= ?3 RETURNING letras")
      .bind(dia, n, LETRAS_AL_DIA)
      .first();
    if (!cabe) {
      this.como = `${quien} sin cupo`;
      return null;
    }
    let audio: Uint8Array | null = null;
    this.como = `${quien} hecha`;
    try {
      // `collectLog: false`: el paso por Cloudflare no guarda copia de lo que se lee.
      const pedido = motor.pedir(d.texto, fuera?.id ?? d.voz);
      audio = await bytesDe(await (fuera ? this.locutor.run(motor.modelo, pedido, { gateway: { id: "default", collectLog: false } }) : this.locutor.run(motor.modelo, pedido)));
    } catch (error) {
      const motivo = error instanceof Error ? error.message : "";
      console.error("La voz no salió", motivo.slice(0, 120));
      this.como = `${quien} falló: ${motivo.replace(/[^\p{L}\d .:_-]/gu, "").slice(0, 40)}`;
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
