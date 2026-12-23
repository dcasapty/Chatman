/**
 * Que lo escrito no se pierda y no salga dos veces. El panel no usa JavaScript: el servidor solo conoce un texto si un
 * botón se lo manda. Por eso en el chat los enlaces son botones del formulario (`llevandoLoEscrito`), que traen lo escrito
 * aquí antes de ir a otro lado. Pasa por el limpiador como todo lo que se guarda.
 */
import { limpiar } from "./limpiador";

export const DIAS_DE_BORRADOR = 7;
const HORAS_DE_ENVIO = 24;
const MAX_BORRADOR = 8000;
const LUGAR = /^(chat|hilo:\d{1,9})$/;

export interface Borrador {
  texto: string;
  archivos: number;
}

export const lugarDe = (hilo: string | undefined): string => (/^\d{1,9}$/.test(hilo ?? "") ? `hilo:${hilo}` : "chat");

/** Una dirección de este mismo panel. Nunca lleva a otro sitio. */
export function rutaPropia(a: unknown): string | null {
  return typeof a === "string" && a.length <= 600 && /^\/(?![/\\])[^\s\\]*$/.test(a) ? a : null;
}

export class Borradores {
  constructor(private readonly db: D1Database) {}

  /** Guarda lo escrito; vacío borra lo que hubiera. `false` = es demasiado largo y no se guardó. */
  async guardar(persona: number, lugar: string, crudo: string, conArchivos: boolean, ahora: Date): Promise<boolean> {
    if (!LUGAR.test(lugar)) return false;
    const texto = limpiar(crudo.replace(/\r\n?/g, "\n")).texto;
    if (!texto.trim() && !conArchivos) {
      await this.borrar(persona, lugar);
      return true;
    }
    if (texto.length > MAX_BORRADOR) return false;
    await this.db
      .prepare("INSERT INTO borradores (persona, lugar, texto, archivos, cuando) VALUES (?, ?, ?, ?, ?) ON CONFLICT (persona, lugar) DO UPDATE SET texto = excluded.texto, archivos = excluded.archivos, cuando = excluded.cuando")
      .bind(persona, lugar, texto, conArchivos ? 1 : 0, ahora.toISOString())
      .run();
    return true;
  }

  async leer(persona: number, lugar: string, ahora: Date): Promise<Borrador | null> {
    // La caducidad se mira aquí: con la hora dentro de la consulta, nunca servía lo ya leído (src/base_rapida.ts).
    const fila = await this.db.prepare("SELECT texto, archivos, cuando FROM borradores WHERE persona = ? AND lugar = ?").bind(persona, lugar).first<Borrador & { cuando: string }>();
    return fila && fila.cuando > this.antes(ahora, DIAS_DE_BORRADOR * 24) ? { texto: fila.texto, archivos: fila.archivos } : null;
  }

  async borrar(persona: number, lugar: string): Promise<void> {
    // Casi nunca hay borrador (solo si alguien salió a medio escribir): no se escribe en vano (src/base_rapida.ts).
    if (!(await this.db.prepare("SELECT 1 AS hay FROM borradores WHERE persona = ? AND lugar = ?").bind(persona, lugar).first())) return;
    await this.db.prepare("DELETE FROM borradores WHERE persona = ? AND lugar = ?").bind(persona, lugar).run();
  }

  /**
   * Aparta un envío. Devuelve su clave, o null si ese mismo ya entró. Cuenta también el texto: si alguien vuelve atrás y
   * escribe otra cosa en el mismo formulario, es un mensaje nuevo.
   */
  async apartar(persona: number, numero: string, contenido: string, ahora: Date): Promise<string | null> {
    const suma = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${persona}\n${numero}\n${contenido}`));
    const clave = [...new Uint8Array(suma)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const mio = await this.db.prepare("INSERT INTO envios (clave, cuando) VALUES (?, ?) ON CONFLICT (clave) DO NOTHING RETURNING clave").bind(clave, ahora.toISOString()).first();
    return mio ? clave : null;
  }

  /** El envío no se hizo: que se pueda repetir. */
  async soltar(clave: string): Promise<void> {
    await this.db.prepare("DELETE FROM envios WHERE clave = ?").bind(clave).run();
  }

  async limpieza(ahora: Date): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM borradores WHERE cuando <= ?").bind(this.antes(ahora, DIAS_DE_BORRADOR * 24)),
      this.db.prepare("DELETE FROM envios WHERE cuando <= ?").bind(this.antes(ahora, HORAS_DE_ENVIO)),
    ]);
  }

  private antes(ahora: Date, horas: number): string {
    return new Date(ahora.getTime() - horas * 3600000).toISOString();
  }
}
