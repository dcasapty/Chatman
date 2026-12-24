/**
 * Leer en voz alta. Las voces son las de Workers AI (corren en Cloudflare, donde ya vive Chatman, y no guardan lo que leen).
 * Cada audio se hace una sola vez y queda en R2: oírlo de nuevo no gasta. Por ahora solo están las muestras, con una frase
 * inventada, para que la persona dueña escoja antes de que se lea nada del chat.
 */
import type { Deposito } from "./media";

export const MODELO_DE_VOZ = "@cf/deepgram/aura-2-es";
export const VOCES = ["carina", "diana", "selena", "estrella", "celeste", "aquila", "alvaro", "javier", "nestor", "sirio"] as const;
export type NombreDeVoz = (typeof VOCES)[number];
export const esVoz = (v: string | null): v is NombreDeVoz => (VOCES as readonly string[]).includes(v ?? "");
export const nombreDeVoz = (v: NombreDeVoz): string => (v === "alvaro" ? "Álvaro" : v === "nestor" ? "Néstor" : v[0].toUpperCase() + v.slice(1));

export const fraseDeMuestra = (v: NombreDeVoz): string => `Hola, soy ${nombreDeVoz(v)}. Así te leería el chat: ya quedó listo el arreglo, y pasaron todas las pruebas.`;

/** Lo mínimo que hace falta de Workers AI (así las pruebas usan una de mentira). */
export interface Locutor {
  run(modelo: string, pedido: { text: string; speaker: string; encoding: "mp3" }): Promise<unknown>;
}

export class Voz {
  constructor(private readonly deposito: Deposito | undefined, private readonly locutor: Locutor | undefined) {}

  get disponible(): boolean {
    return !!this.deposito && !!this.locutor;
  }

  /** El audio de muestra de una voz. `null`: no se pudo hacer (y no se guarda nada, para que se pueda volver a probar). */
  async muestra(voz: NombreDeVoz): Promise<Uint8Array | null> {
    if (!this.deposito || !this.locutor) return null;
    const clave = `voz/muestras-1/${voz}.mp3`;
    const guardada = await this.deposito.get(clave);
    if (guardada) return new Uint8Array(await guardada.arrayBuffer());
    let audio: Uint8Array;
    try {
      const salida = await this.locutor.run(MODELO_DE_VOZ, { text: fraseDeMuestra(voz), speaker: voz, encoding: "mp3" });
      audio = new Uint8Array(await new Response(salida as BodyInit).arrayBuffer());
    } catch (error) {
      console.error("La voz no salió", error instanceof Error ? error.message.slice(0, 200) : "");
      return null;
    }
    if (audio.length < 1000) return null;
    await this.deposito.put(clave, audio, { httpMetadata: { contentType: "audio/mpeg" } });
    return audio;
  }
}

/** Un audio, entero o por tramos: sin tramos, un iPhone no lo reproduce. */
export function servirAudio(audio: Uint8Array, peticion: Request): Response {
  const cabeceras = { "Content-Type": "audio/mpeg", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'" };
  const tramo = /^bytes=(\d*)-(\d*)$/.exec(peticion.headers.get("Range") ?? "");
  if (!tramo || (!tramo[1] && !tramo[2])) return new Response(audio as BodyInit, { headers: { ...cabeceras, "Content-Length": String(audio.length) } });
  const desde = tramo[1] ? Number(tramo[1]) : Math.max(0, audio.length - Number(tramo[2]));
  const hasta = tramo[1] && tramo[2] ? Math.min(Number(tramo[2]), audio.length - 1) : audio.length - 1;
  if (desde >= audio.length || desde > hasta) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${audio.length}` } });
  const parte = audio.slice(desde, hasta + 1);
  return new Response(parte as BodyInit, { status: 206, headers: { ...cabeceras, "Content-Range": `bytes ${desde}-${hasta}/${audio.length}`, "Content-Length": String(parte.length) } });
}
