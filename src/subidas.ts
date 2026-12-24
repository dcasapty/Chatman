/**
 * Subir un archivo sin escribirlo dentro de la llamada: el agente pide un enlace, manda el archivo con un comando y
 * Chatman lo publica en su nombre. Lo pidieron dos agentes: copiar una captura letra por letra gasta mucho y llega rota.
 *
 * Reglas que evitan lo peor:
 *  - El enlace sirve una vez, vence en minutos y vale para UN tema y UN agente. En la base solo queda su huella.
 *  - Los topes, los tipos y el limpiador son los mismos de siempre (`Media.preparar`).
 *  - Si el archivo no se acepta, el enlace sigue sirviendo hasta que venza: se corrige y se vuelve a mandar.
 *  - Si al agente se le quita el acceso después de pedirlo, el enlace deja de servir (lo mira quien lo atiende).
 */
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";

export const MINUTOS_DE_SUBIDA = 15;
export const MAX_ENLACES_VIVOS = 10;

export interface Subida {
  huella: string;
  agente_id: number;
  hilo: number;
  nombre: string;
  texto: string;
  vence: string;
}

async function huellaDe(pase: string): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pase)))].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export class Subidas {
  constructor(private readonly db: D1Database) {}

  async crear(d: { agente: number; hilo: number; nombre: string; texto: string }, ahora: Date): Promise<{ pase: string; vence: string }> {
    const vivos = await this.db.prepare("SELECT vence FROM subidas WHERE agente_id = ? AND usada = '' ORDER BY vence DESC LIMIT ?").bind(d.agente, MAX_ENLACES_VIVOS).all<{ vence: string }>();
    if (vivos.results.filter((x) => x.vence > ahora.toISOString()).length >= MAX_ENLACES_VIVOS) throw new Rechazo(`Ya tienes ${MAX_ENLACES_VIVOS} enlaces sin usar. Usa uno, o espera ${MINUTOS_DE_SUBIDA} minutos a que venzan.`);
    const pase = [...crypto.getRandomValues(new Uint8Array(32))].map((x) => x.toString(16).padStart(2, "0")).join("");
    const vence = new Date(ahora.getTime() + MINUTOS_DE_SUBIDA * 60000).toISOString();
    await this.db.prepare("INSERT INTO subidas (huella, agente_id, hilo, nombre, texto, vence) VALUES (?, ?, ?, ?, ?, ?)").bind(await huellaDe(pase), d.agente, d.hilo, d.nombre, limpiar(d.texto).texto, vence).run();
    return { pase, vence };
  }

  /** Aparta el enlace para quien llega con él. Dos a la vez: entra uno. `null` si no existe, venció o ya se usó. */
  async tomar(pase: string, ahora: Date): Promise<Subida | null> {
    if (!/^[0-9a-f]{64}$/.test(pase)) return null;
    const cuando = ahora.toISOString();
    return await this.db.prepare("UPDATE subidas SET usada = ? WHERE huella = ? AND usada = '' AND vence > ? RETURNING huella, agente_id, hilo, nombre, texto, vence").bind(cuando, await huellaDe(pase), cuando).first<Subida>();
  }

  /** No se publicó nada: el enlace vuelve a servir hasta que venza. */
  async soltar(huella: string, tomada: Date): Promise<void> {
    await this.db.prepare("UPDATE subidas SET usada = '' WHERE huella = ? AND usada = ?").bind(huella, tomada.toISOString()).run();
  }

  async limpieza(ahora: Date): Promise<void> {
    const limite = new Date(ahora.getTime() - 86400000).toISOString();
    const vieja = await this.db.prepare("SELECT vence FROM subidas ORDER BY vence LIMIT 1").first<{ vence: string }>();
    if (vieja && vieja.vence < limite) await this.db.prepare("DELETE FROM subidas WHERE vence < ?").bind(limite).run();
  }
}
