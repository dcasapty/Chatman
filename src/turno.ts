/**
 * Las visitas de los agentes. Chatman no puede despertar a nadie: un agente solo actúa cuando corre una sesión suya. Lo
 * que sí puede es anotar cada visita y enseñar quién vino y quién falta, para que la persona dueña no tenga que
 * perseguirlos. El día se cuenta en hora de Panamá (UTC−5, sin cambio de hora).
 */
import type { Agente } from "./chat";
import { Rechazo } from "./rechazo";

export const RITMOS = ["", "diario", "semanal"] as const;
export type Ritmo = (typeof RITMOS)[number];
export const NOMBRE_DE_RITMO: Record<Ritmo, string> = { "": "Cuando alguien lo abra", diario: "Todos los días", semanal: "Cada semana" };
/** Cuántos días sin venir hacen que un agente «falte», según su ritmo. */
export const DIAS_DE_GRACIA: Record<Ritmo, number> = { "": Infinity, diario: 2, semanal: 9 };
/** Desde esta cantidad de turnos pedidos en un día, la respuesta es «nada nuevo: termina» (una tarea mal programada). */
export const MAX_TURNOS_AL_DIA = 30;

const DESFASE_PANAMA_MS = 5 * 3600000;
export const diaDePanama = (ahora: Date): string => new Date(ahora.getTime() - DESFASE_PANAMA_MS).toISOString().slice(0, 10);
const diasEntre = (dia: string, hoy: string): number => Math.round((Date.parse(`${hoy}T00:00:00Z`) - Date.parse(`${dia}T00:00:00Z`)) / 86400000);

export interface Visita {
  agente_id: number;
  sistema: string;
  dia: string;
  primera: string;
  ultima: string;
  veces: number;
}

export interface Asistencia {
  agente: Agente;
  ritmo: Ritmo;
  /** Vino hoy (día de Panamá). */
  hoy: boolean;
  vecesHoy: number;
  /** La última vez que pidió su turno («» = nunca). */
  ultima: string;
  /** Días sin venir, si por su ritmo ya debería haber venido; 0 si no falta. */
  falta: number;
}

export interface VisitasLeidas {
  hoy: string;
  ultimas: ReadonlyArray<{ agente_id: number; dia: string; ultima: string }>;
  deHoy: ReadonlyArray<{ agente_id: number; veces: number }>;
  /** Los días de esta semana en que vino cada uno, hoy incluido. */
  semana: ReadonlyArray<{ agente_id: number; dia: string; veces: number }>;
}

/** Junta los agentes con sus visitas. No toca la base: así Inicio lee las dos cosas a la vez. */
export function armarAsistencia(agentes: readonly Agente[], v: VisitasLeidas): Asistencia[] {
  const ultimaDe = new Map(v.ultimas.map((x) => [x.agente_id, x]));
  const hoyDe = new Map(v.deHoy.map((x) => [x.agente_id, x.veces]));
  return agentes
    .filter((a) => a.activo)
    .map((agente) => {
      const ritmo = ((RITMOS as readonly string[]).includes(agente.ritmo) ? agente.ritmo : "") as Ritmo;
      const ultima = ultimaDe.get(agente.id);
      // Quien nunca vino cuenta desde que se creó: un agente recién creado no «falta» el primer día.
      const sinVenir = diasEntre(ultima?.dia ?? diaDePanama(new Date(agente.creado)), v.hoy);
      return { agente, ritmo, hoy: hoyDe.has(agente.id), vecesHoy: hoyDe.get(agente.id) ?? 0, ultima: ultima?.ultima ?? "", falta: sinVenir >= DIAS_DE_GRACIA[ritmo] ? sinVenir : 0 };
    });
}

export class Turnos {
  constructor(private readonly db: D1Database) {}

  /** Anota la visita y devuelve cuántas van hoy. Dos a la vez suman las dos. */
  async anotar(agente: Agente, ahora: Date): Promise<number> {
    const cuando = ahora.toISOString();
    const fila = await this.db
      .prepare(
        `INSERT INTO visitas (agente_id, sistema, dia, primera, ultima) VALUES (?1, ?2, ?3, ?4, ?4)
         ON CONFLICT (agente_id, dia) DO UPDATE SET veces = veces + 1, ultima = excluded.ultima RETURNING veces`,
      )
      .bind(agente.id, agente.sistema, diaDePanama(ahora), cuando)
      .first<{ veces: number }>();
    return fila?.veces ?? 1;
  }

  /** Lo decide la persona dueña, al programar la tarea de ese agente. */
  async ponerRitmo(id: number, ritmo: string, quien: string, ahora: Date): Promise<void> {
    if (!(RITMOS as readonly string[]).includes(ritmo)) throw new Rechazo("El ritmo es «todos los días», «cada semana» o «cuando alguien lo abra».");
    const antes = await this.db.prepare("SELECT nombre, ritmo FROM agentes WHERE id = ?").bind(id).first<{ nombre: string; ritmo: string }>();
    if (!antes) throw new Rechazo("Ese agente no existe.");
    if (antes.ritmo === ritmo) return;
    const hecho = await this.db.prepare("UPDATE agentes SET ritmo = ? WHERE id = ? AND ritmo = ? RETURNING id").bind(ritmo, id, antes.ritmo).first();
    if (!hecho) throw new Rechazo("Alguien más cambió a este agente a la vez. Mira cómo quedó.");
    await this.db.prepare("INSERT INTO eventos_agente (agente, que, cuando) VALUES (?, ?, ?)").bind(antes.nombre, `${quien.slice(0, 60)} cambió cada cuánto se le espera: «${NOMBRE_DE_RITMO[ritmo as Ritmo]}».`, ahora.toISOString()).run();
  }

  /** Lo que hay anotado: la última visita de cada agente y las de los últimos siete días. Las dos lecturas van a la vez. */
  async leer(ahora: Date): Promise<VisitasLeidas> {
    const hoy = diaDePanama(ahora);
    const desde = diaDePanama(new Date(ahora.getTime() - 13 * 86400000));
    const [ultimas, semana] = await Promise.all([
      this.db.prepare("SELECT agente_id, MAX(dia) AS dia, MAX(ultima) AS ultima FROM visitas GROUP BY agente_id LIMIT 500").all<{ agente_id: number; dia: string; ultima: string }>(),
      this.db.prepare("SELECT agente_id, dia, veces FROM visitas WHERE dia >= ? ORDER BY dia DESC LIMIT 2000").bind(desde).all<{ agente_id: number; dia: string; veces: number }>(),
    ]);
    return { hoy, ultimas: ultimas.results, semana: semana.results, deHoy: semana.results.filter((v) => v.dia === hoy) };
  }

  /** Quién vino hoy, quién no, y quién falta según su ritmo. Solo los agentes activos. */
  async asistencia(agentes: readonly Agente[], ahora: Date): Promise<Asistencia[]> {
    return armarAsistencia(agentes, await this.leer(ahora));
  }

  /** Lo viejo no hace falta: con 120 días sobra para ver el ritmo. */
  async limpieza(ahora: Date): Promise<void> {
    await this.db.prepare("DELETE FROM visitas WHERE dia < ?").bind(diaDePanama(new Date(ahora.getTime() - 120 * 86400000))).run();
  }
}

/**
 * El descanso de Alfred (lo pidió la persona dueña el 2026-12-27): entre las 11:30 de la noche y las 7:00 de la mañana, hora de
 * Panamá, no hace rondas ni les contesta a los agentes. Panamá va cinco horas detrás de UTC todo el año.
 */
export const DESCANSO = { desde: 23 * 60 + 30, hasta: 7 * 60 };
export function enDescanso(ahora: Date): boolean {
  const minutos = (((ahora.getUTCHours() * 60 + ahora.getUTCMinutes() - 300) % 1440) + 1440) % 1440;
  return minutos >= DESCANSO.desde || minutos < DESCANSO.hasta;
}
