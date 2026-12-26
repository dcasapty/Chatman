/**
 * «Que continúe»: la persona dueña señala una cosa (una rama, un tema, un permiso, una mejora) y le pide a un agente que siga
 * con ella. No es un permiso nuevo ni una orden de publicar: solo dice «esto, ahora». Lo que hace falta aprobar sigue pidiendo su sí.
 *
 *  - Al agente le sale PRIMERO en mi_turno, en cada visita, hasta que contesta con responder_pedido (qué hizo o qué lo impide).
 *  - Pedir dos veces lo mismo al mismo agente no lo duplica.
 *  - Pasados unos días sin respuesta deja de salirle (la persona lo sigue viendo como «sin respuesta»).
 */
import type { Quien } from "./chat";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";

export const CLASES_DE_EMPUJE = ["rama", "tema", "permiso", "mejora"] as const;
export type ClaseDeEmpuje = (typeof CLASES_DE_EMPUJE)[number];
export const DIAS_DE_UN_EMPUJE = 7;
export const MAX_EMPUJES_POR_AGENTE = 8;

export interface Empuje {
  id: number;
  clase: ClaseDeEmpuje;
  ref: string;
  titulo: string;
  agente: string;
  pidio: string;
  creado: string;
  entregado: string;
  contestado: string;
  respuesta: string;
}

/** La clave de una cosa, igual en la pantalla y en la base. */
export const refDeRama = (sistema: string, nombre: string): string => `${sistema}:${nombre}`;

export class Empujes {
  constructor(readonly db: D1Database) {}

  async pedir(pidio: string, d: { clase: string; ref: string; titulo: string; agente: string }, ahora: Date): Promise<{ empuje: Empuje; nuevo: boolean }> {
    if (!(CLASES_DE_EMPUJE as readonly string[]).includes(d.clase)) throw new Rechazo("Eso no se le puede pedir a un agente desde aquí.");
    if (!d.agente) throw new Rechazo("Escoge a quién se lo pides.");
    if (!d.ref || d.ref.length > 200) throw new Rechazo("No encuentro eso. Vuelve a abrir la pantalla.");
    const ya = await this.db.prepare("SELECT * FROM empujes WHERE clase = ? AND ref = ? AND agente = ? AND contestado = '' ORDER BY id DESC LIMIT 1").bind(d.clase, d.ref, d.agente).first<Empuje>();
    const viejo = new Date(ahora.getTime() - DIAS_DE_UN_EMPUJE * 86400000).toISOString();
    if (ya && ya.creado > viejo) return { empuje: ya, nuevo: false };
    const suyos = await this.db.prepare("SELECT COUNT(*) AS n FROM empujes WHERE agente = ? AND contestado = '' AND creado > ?").bind(d.agente, viejo).first<{ n: number }>();
    if ((suyos?.n ?? 0) >= MAX_EMPUJES_POR_AGENTE) throw new Rechazo(`${d.agente} ya tiene ${MAX_EMPUJES_POR_AGENTE} pedidos tuyos sin contestar. Espera a que conteste alguno: pedirle más no lo apura.`);
    const fila = await this.db
      .prepare("INSERT INTO empujes (clase, ref, titulo, agente, pidio, creado) VALUES (?, ?, ?, ?, ?, ?) RETURNING *")
      .bind(d.clase, d.ref, limpiar(d.titulo).texto.slice(0, 160), d.agente, pidio.slice(0, 60), ahora.toISOString())
      .first<Empuje>();
    return { empuje: fila!, nuevo: true };
  }

  /** Lo que la persona le pidió a este agente y no ha contestado. Lo más viejo primero. */
  async pendientesDe(agente: string, ahora: Date): Promise<Empuje[]> {
    const todos = (await this.db.prepare("SELECT * FROM empujes WHERE agente = ? AND contestado = '' ORDER BY id LIMIT 20").bind(agente).all<Empuje>()).results;
    const viejo = new Date(ahora.getTime() - DIAS_DE_UN_EMPUJE * 86400000).toISOString();
    return todos.filter((e) => e.creado > viejo);
  }

  /** Los últimos, contestados o no: para pintar en cada cosa si ya se pidió y qué contestaron. */
  async recientes(limite = 200): Promise<Empuje[]> {
    return (await this.db.prepare("SELECT * FROM empujes ORDER BY id DESC LIMIT ?").bind(limite).all<Empuje>()).results;
  }

  async marcarEntregados(ids: readonly number[], ahora: Date): Promise<void> {
    if (!ids.length) return;
    await this.db.batch(ids.slice(0, 20).map((id) => this.db.prepare("UPDATE empujes SET entregado = ? WHERE id = ? AND entregado = ''").bind(ahora.toISOString(), id)));
  }

  async contestar(quien: Quien, id: number, respuesta: unknown, ahora: Date): Promise<Empuje> {
    const texto = typeof respuesta === "string" ? respuesta.trim() : "";
    if (texto.length < 12) throw new Rechazo("Di en una frase qué hiciste o qué lo impide (al menos 12 letras). No se guardó nada.");
    if (texto.length > 300) throw new Rechazo(`La respuesta pasa de 300 caracteres (tiene ${texto.length}). Resúmela: no se guardó nada.`);
    const e = await this.db.prepare("SELECT * FROM empujes WHERE id = ? LIMIT 1").bind(id).first<Empuje>();
    if (!e) throw new Rechazo(`No existe el pedido #${id}. Los tuyos salen en mi_turno.`);
    if (e.agente !== quien.nombre) throw new Rechazo(`El pedido #${id} es para ${e.agente}, no para ti.`);
    if (e.contestado) return e;
    const r = await this.db.prepare("UPDATE empujes SET contestado = ?, respuesta = ? WHERE id = ? AND contestado = ''").bind(ahora.toISOString(), limpiar(texto).texto, id).run();
    if (!r.meta.changes) throw new Rechazo("Ese pedido cambió mientras contestabas. Mira mi_turno otra vez.");
    return { ...e, contestado: ahora.toISOString(), respuesta: limpiar(texto).texto };
  }
}

/** El último pedido de cada cosa: lo que se pinta junto a ella. */
export function ultimoPorCosa(empujes: readonly Empuje[]): Map<string, Empuje> {
  const mapa = new Map<string, Empuje>();
  for (const e of empujes) {
    const clave = `${e.clase}:${e.ref}`;
    const ya = mapa.get(clave);
    if (!ya || e.id > ya.id) mapa.set(clave, e);
  }
  return mapa;
}
