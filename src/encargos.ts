/**
 * Las tareas de la persona dueña: lo que tiene que hacer ella con sus manos, fuera del código (apuntar un repositorio en una
 * tarea de Claude, reconectar una aplicación, pegar una llave en GitHub). No es una propuesta: no se contesta sí o no, se hace.
 *
 * Reglas que cumple el servidor:
 *  - La deja un agente que escribe, con los pasos en palabras sencillas. Pocas a la vez, y un título repetido devuelve la que ya hay.
 *  - La cierra ella («Ya lo hice») o un agente que comprobó que quedó. Si ella la marcó y no quedó, el agente la reabre y dice qué falta.
 *  - Nunca lleva una clave: los pasos dicen DÓNDE se pega, no qué. Todo texto pasa por el limpiador.
 */
import type { Quien } from "./chat";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";
import { tituloLlano } from "./texto";

export const MAX_ENCARGOS_POR_AGENTE = 5;
export const MAX_ENCARGOS_EN_TOTAL = 20;
export const DIAS_DE_UN_ENCARGO_HECHO = 7;

export interface Encargo {
  id: number;
  titulo: string;
  titulo_llano: string;
  pasos: string;
  enlace: string;
  cuenta: string;
  negocio: string;
  autor: string;
  autor_sistema: string;
  estado: "falta" | "hecha" | "no";
  creado: string;
  hecha: string;
  hecha_por: string;
  comprobada: number;
  nota: string;
  /** Cuándo la revisó un agente y vio que todavía falta. En blanco: nunca, o ya quedó. */
  revisado: string;
}

function campo(crudo: unknown, que: string, minimo: number, maximo: number): string {
  const t = typeof crudo === "string" ? crudo.trim() : "";
  if (t.length < minimo) throw new Rechazo(`Falta ${que}, o es muy corto. No se guardó nada.`);
  if (t.length > maximo) throw new Rechazo(`${que[0].toUpperCase()}${que.slice(1)} pasa de ${maximo} caracteres (tiene ${t.length}). Resúmelo: no se guardó nada.`);
  return limpiar(t).texto;
}

/** Solo una dirección https sencilla: es lo que la persona va a tocar. */
const ENLACE = /^https:\/\/[a-z0-9.-]+(\/[\w\-./#?=&%:@+~]*)?$/i;

export class Encargos {
  constructor(readonly db: D1Database) {}

  async pedir(quien: Quien, d: { titulo: unknown; pasos: unknown; enlace?: unknown; cuenta?: unknown; negocio?: unknown }, ahora: Date): Promise<{ encargo: Encargo; nuevo: boolean }> {
    if (quien.oficio === "dueno" || quien.oficio === "lee") throw new Rechazo("Dejarle una tarea a la persona dueña lo hace un agente que escribe.");
    const titulo = campo(d.titulo, "el título", 8, 90);
    const pasos = campo(d.pasos, "los pasos", 20, 700);
    const enlace = typeof d.enlace === "string" ? d.enlace.trim() : "";
    if (enlace && (!ENLACE.test(enlace) || enlace.length > 300)) throw new Rechazo("El enlace tiene que ser una dirección https, sin espacios, de hasta 300 caracteres. No se guardó nada.");
    const cuenta = typeof d.cuenta === "string" && d.cuenta.trim() ? campo(d.cuenta, "la cuenta", 1, 40) : quien.nombre;
    const negocio = typeof d.negocio === "string" ? d.negocio.trim().slice(0, 40) : quien.sistema;
    const llano = tituloLlano(titulo);
    if (!llano) throw new Rechazo("El título necesita letras.");
    const ya = await this.db.prepare("SELECT * FROM encargos WHERE titulo_llano = ? AND estado = 'falta' ORDER BY id DESC LIMIT 1").bind(llano).first<Encargo>();
    if (ya) return { encargo: ya, nuevo: false };
    const [mias, todas] = await Promise.all([
      this.db.prepare("SELECT COUNT(*) AS n FROM encargos WHERE autor = ? AND estado = 'falta'").bind(quien.nombre).first<{ n: number }>(),
      this.db.prepare("SELECT COUNT(*) AS n FROM encargos WHERE estado = 'falta'").first<{ n: number }>(),
    ]);
    if ((mias?.n ?? 0) >= MAX_ENCARGOS_POR_AGENTE) throw new Rechazo(`Ya le dejaste ${MAX_ENCARGOS_POR_AGENTE} tareas sin hacer a la persona dueña. Espera a que haga alguna (ver_tareas_del_dueno) o junta lo nuevo en una que ya exista, contándolo en el chat.`);
    if ((todas?.n ?? 0) >= MAX_ENCARGOS_EN_TOTAL) throw new Rechazo(`La persona dueña ya tiene ${MAX_ENCARGOS_EN_TOTAL} tareas sin hacer. No se suma otra hasta que haga alguna; mientras, cuéntalo en el chat.`);
    const fila = await this.db
      .prepare("INSERT INTO encargos (titulo, titulo_llano, pasos, enlace, cuenta, negocio, autor, autor_sistema, creado) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *")
      .bind(titulo, llano, pasos, enlace, cuenta, negocio, quien.nombre, quien.sistema, ahora.toISOString())
      .first<Encargo>();
    return { encargo: fila!, nuevo: true };
  }

  /** Lo que le falta hacer, lo más viejo primero. */
  async pendientes(limite = 30): Promise<Encargo[]> {
    return (await this.db.prepare("SELECT * FROM encargos WHERE estado = 'falta' ORDER BY id LIMIT ?").bind(limite).all<Encargo>()).results;
  }

  /** Todas, lo más nuevo primero. */
  async ultimas(limite = 60): Promise<Encargo[]> {
    return (await this.db.prepare("SELECT * FROM encargos ORDER BY id DESC LIMIT ?").bind(limite).all<Encargo>()).results;
  }

  async una(id: number): Promise<Encargo | null> {
    return this.db.prepare("SELECT * FROM encargos WHERE id = ? LIMIT 1").bind(id).first<Encargo>();
  }

  /** La persona dueña la marca: hecha, que no la va a hacer, o la vuelve a abrir. Al reabrir una comprobada se va la nota que decía que quedó. */
  async marcar(nombre: string, id: number, que: string, ahora: Date): Promise<Encargo> {
    if (que !== "hecha" && que !== "no" && que !== "falta") throw new Rechazo("Se marca «hecha», «no» o «falta».");
    const antes = await this.una(id);
    if (!antes) throw new Rechazo("Esa tarea no existe.");
    if (antes.estado === que) return antes;
    const r = await this.db
      .prepare("UPDATE encargos SET estado = ?, hecha = ?, hecha_por = ?, nota = CASE WHEN comprobada = 1 THEN '' ELSE nota END, comprobada = 0 WHERE id = ? AND estado = ?")
      .bind(que, que === "falta" ? "" : ahora.toISOString(), que === "falta" ? "" : nombre, id, antes.estado)
      .run();
    if (!r.meta.changes) throw new Rechazo("Esa tarea cambió mientras la mirabas. Vuelve a abrir la pantalla.");
    return (await this.una(id))!;
  }

  /** Un agente comprobó cómo quedó: la cierra, o la reabre diciendo qué falta. No vale decir «hecha» sin haberlo probado. */
  async comprobar(quien: Quien, id: number, d: { resultado: unknown; nota: unknown }, ahora: Date): Promise<Encargo> {
    if (quien.oficio === "dueno" || quien.oficio === "lee") throw new Rechazo("Comprobar una tarea de la persona dueña lo hace un agente que escribe.");
    if (d.resultado !== "hecha" && d.resultado !== "sigue_faltando") throw new Rechazo("El resultado es «hecha» (lo probaste y quedó) o «sigue_faltando».");
    const nota = campo(d.nota, "la nota (qué probaste y qué viste)", 12, 300);
    const antes = await this.una(id);
    if (!antes) throw new Rechazo(`No existe la tarea #${id}. Mira los números con ver_tareas_del_dueno.`);
    if (antes.estado === "no") throw new Rechazo("La persona dueña dijo que esa no la va a hacer. Si hace falta de verdad, cuéntaselo en el chat.");
    const hecha = d.resultado === "hecha";
    const r = await this.db
      .prepare("UPDATE encargos SET estado = ?, hecha = ?, hecha_por = ?, comprobada = ?, nota = ?, revisado = ? WHERE id = ? AND estado = ?")
      .bind(hecha ? "hecha" : "falta", hecha ? antes.hecha || ahora.toISOString() : "", hecha ? antes.hecha_por || quien.nombre : "", hecha ? 1 : 0, nota, hecha ? "" : ahora.toISOString(), id, antes.estado)
      .run();
    if (!r.meta.changes) throw new Rechazo("Esa tarea cambió mientras la comprobabas. Vuelve a mirarla con ver_tareas_del_dueno.");
    return (await this.una(id))!;
  }

  /** Lo que la persona dijo que ya hizo y este agente (quien la dejó) todavía no comprobó. */
  async porComprobar(autor: string): Promise<Encargo[]> {
    return (await this.db.prepare("SELECT * FROM encargos WHERE autor = ? AND estado = 'hecha' AND comprobada = 0 ORDER BY id LIMIT 5").bind(autor).all<Encargo>()).results;
  }
}
