/**
 * Despertar a un agente en el momento. Claude deja arrancar una tarea programada con una llave propia de esa tarea
 * (https://platform.claude.com/docs/en/api/claude-code/routines-fire, en prueba): la llave no lee nada ni sirve para otra.
 *
 * Reglas:
 *  - Solo se llama a esa dirección de Claude, armada aquí con el número de la tarea: lo que pega la persona no decide a dónde.
 *  - No viaja nada de Chatman: el aviso solo dice que hay algo nuevo. El agente lo lee al entrar, con su propia llave.
 *  - Cada llamada abre otra sesión y no hay forma de repetirla sin abrir dos: nunca se reintenta, y si ya se llamó a alguien
 *    que todavía no llega, no se le vuelve a llamar.
 *  - Si falla, no se pierde nada: lo aprobado le sale igual en su próxima visita.
 */
import type { Agente } from "./chat";
import { Rechazo } from "./rechazo";

export interface Despertador { agente_id: number; tarea: string; pista: string; creado: string; ultimo: string; estado: "" | "llamando" | "ok" | "fallo"; detalle: string; sesion: string }
export type Llamada = "llamado" | "ya_viene" | "sin_llave" | "fallo";

/** Lo que tarda en llegar quien ya fue llamado. Pasado esto, se le vuelve a llamar. */
export const ESPERA_MS = 10 * 60000;
const PLAZO_MS = 20000;
export const AVISO = "Chatman tiene algo nuevo para ti. Haz lo que dice tu instrucción guardada: llama a mi_turno y sigue sus pasos.";
const letras = (t: string): Uint8Array<ArrayBuffer> => new TextEncoder().encode(t) as Uint8Array<ArrayBuffer>;
const aTexto = (b: Uint8Array): string => btoa(String.fromCharCode(...b));
const deTexto = (t: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(t), (c) => c.charCodeAt(0)) as Uint8Array<ArrayBuffer>;

/** El número de la tarea, venga suelto o dentro de la dirección que copia Claude. */
export function tareaDe(crudo: string): string {
  const m = /^(?:https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/)?(trig_[A-Za-z0-9]{10,60})(?:\/fire)?\/?$/.exec(crudo.trim());
  if (!m) throw new Rechazo("Esa no es la dirección. Cópiala de Claude tal cual: empieza con https://api.anthropic.com y termina en /fire.");
  return m[1];
}

const POR_QUE: Record<number, string> = {
  400: "Esa tarea está en pausa en Claude. Enciéndela allá.",
  401: "La llave no es de esa tarea, o ya se generó otra. Genera una nueva en Claude y pégala aquí.",
  403: "Esa cuenta de Claude no tiene permiso para esto.",
  404: "Esa tarea ya no existe en Claude. Conecta la que tenga ahora.",
  429: "Claude llegó a su límite de esta hora. Lo hará en su próxima visita.",
};

export class Despertadores {
  constructor(private readonly db: D1Database, private readonly secreto: string | undefined, private readonly traer: typeof fetch) {}

  /** La llave se cierra con el secreto de sesión y con el número del agente: copiada a otra fila, no abre. */
  private async clave(para: "encrypt" | "decrypt"): Promise<CryptoKey> {
    if (!this.secreto || this.secreto.length < 32) throw new Rechazo("Falta el secreto de sesión de Chatman: sin él no se guarda ninguna llave.");
    const base = await crypto.subtle.importKey("raw", letras(this.secreto), "HKDF", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "HKDF", hash: "SHA-256", salt: letras("chatman"), info: letras("despertadores") }, base, { name: "AES-GCM", length: 256 }, false, [para]);
  }

  private async cerrar(id: number, llave: string): Promise<string> {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cerrado = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: letras(String(id)) }, await this.clave("encrypt"), letras(llave));
    return `${aTexto(iv)}.${aTexto(new Uint8Array(cerrado))}`;
  }

  private async abrir(id: number, guardado: string): Promise<string> {
    const [iv, cerrado] = guardado.split(".");
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: deTexto(iv), additionalData: letras(String(id)) }, await this.clave("decrypt"), deTexto(cerrado)));
  }

  /** Nunca trae la llave, ni cifrada. */
  async todos(): Promise<Despertador[]> {
    return (await this.db.prepare("SELECT agente_id, tarea, pista, creado, ultimo, estado, detalle, sesion FROM despertadores ORDER BY agente_id LIMIT 200").all<Despertador>()).results;
  }

  async guardar(agente: Agente | null, direccion: string, llaveCruda: string, quien: string, ahora: Date): Promise<void> {
    if (!agente?.activo) throw new Rechazo("Escoge un agente que tenga acceso.");
    const tarea = tareaDe(direccion);
    const llave = llaveCruda.trim();
    if (!/^sk-ant-oat01-[A-Za-z0-9_-]{20,300}$/.test(llave)) throw new Rechazo("Esa no es la llave de la tarea. Es la que sale al tocar «Generate token» y empieza con sk-ant-oat01-. No se guardó nada.");
    const otra = (await this.todos()).find((d) => d.tarea === tarea && d.agente_id !== agente.id);
    if (otra) throw new Rechazo("Esa tarea ya está puesta en otro agente. Cada uno lleva la suya.");
    const cuando = ahora.toISOString();
    await this.db.batch([
      this.db.prepare("INSERT INTO despertadores (agente_id, tarea, llave, pista, creado) VALUES (?, ?, ?, ?, ?) ON CONFLICT (agente_id) DO UPDATE SET tarea = excluded.tarea, llave = excluded.llave, pista = excluded.pista, creado = excluded.creado, ultimo = '', estado = '', detalle = '', sesion = ''")
        .bind(agente.id, tarea, await this.cerrar(agente.id, llave), llave.slice(-4), cuando),
      this.db.prepare("INSERT INTO eventos_agente (agente, que, cuando) VALUES (?, ?, ?)").bind(agente.nombre, `${quien.slice(0, 60)} le puso despertador: al aprobarle algo, Chatman lo llama.`, cuando),
    ]);
  }

  async quitar(agente: Agente | null, quien: string, ahora: Date): Promise<void> {
    if (!agente) return;
    await this.db.batch([
      this.db.prepare("DELETE FROM despertadores WHERE agente_id = ?").bind(agente.id),
      this.db.prepare("INSERT INTO eventos_agente (agente, que, cuando) VALUES (?, ?, ?)").bind(agente.nombre, `${quien.slice(0, 60)} le quitó el despertador.`, ahora.toISOString()),
    ]);
  }

  /** Lo llama una vez. `insistir`: la persona tocó «Despertarlo ahora», aunque ya se le hubiera llamado. */
  async llamar(id: number, ahora: Date, insistir = false): Promise<Llamada> {
    const cuando = ahora.toISOString();
    const desde = new Date(ahora.getTime() - (insistir ? 30000 : ESPERA_MS)).toISOString();
    // Se aparta antes de llamar: de dos «sí» a la vez, llama uno solo. Quien ya pasó por mi_turno después de la llamada, ya llegó.
    const fila = await this.db
      .prepare(
        `UPDATE despertadores SET ultimo = ?1, estado = 'llamando', detalle = '', sesion = ''
         WHERE agente_id = ?2 AND EXISTS (SELECT 1 FROM agentes a WHERE a.id = ?2 AND a.activo = 1)
           AND (ultimo < ?3 OR estado = 'fallo' OR EXISTS (SELECT 1 FROM visitas v WHERE v.agente_id = ?2 AND v.ultima > despertadores.ultimo))
         RETURNING tarea, llave`,
      )
      .bind(cuando, id, desde).first<{ tarea: string; llave: string }>();
    if (!fila) return (await this.todos()).some((d) => d.agente_id === id) ? "ya_viene" : "sin_llave";
    let detalle = "";
    let sesion = "";
    try {
      const llave = await this.abrir(id, fila.llave).catch(() => null);
      if (!llave) detalle = "Cambió el secreto de Chatman y esa llave ya no se puede abrir. Pégala otra vez.";
      else {
        const r = await this.traer(`https://api.anthropic.com/v1/claude_code/routines/${fila.tarea}/fire`, {
          method: "POST", redirect: "manual", signal: AbortSignal.timeout(PLAZO_MS),
          headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json", "anthropic-version": "2023-06-01", "anthropic-beta": "experimental-cc-routine-2026-04-01" },
          body: JSON.stringify({ text: AVISO }),
        });
        if (r.status === 200) {
          const url = ((await r.json().catch(() => ({}))) as { claude_code_session_url?: unknown }).claude_code_session_url;
          sesion = typeof url === "string" && /^https:\/\/claude\.ai\/code\/session_[A-Za-z0-9]+$/.test(url) ? url : "";
        } else detalle = POR_QUE[r.status] ?? `Claude no pudo arrancarlo ahora (respondió ${r.status}). Lo hará en su próxima visita.`;
      }
    } catch {
      detalle = "Claude no contestó a tiempo. Puede que sí haya arrancado; si no, lo hará en su próxima visita.";
    }
    await this.db.prepare("UPDATE despertadores SET estado = ?, detalle = ?, sesion = ? WHERE agente_id = ? AND ultimo = ?").bind(detalle ? "fallo" : "ok", detalle, sesion, id, cuando).run();
    return detalle ? "fallo" : "llamado";
  }
}
