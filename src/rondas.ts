/**
 * Quién trabaja en qué negocio y a qué hora (de Panamá). Chatman no despierta a nadie: la hora la programa cada agente en
 * su aplicación. Lo que hace esto es que, al llegar, `mi_turno` le diga en qué negocio va esta visita, con quién y para qué.
 */
import type { Agente } from "./chat";
import { esDeLaCasa } from "./chat";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";
import type { Sistema } from "./tipos";

export interface Ronda { id: number; agente_id: number; sistema: string; hora: string; foco: string }
export const MAX_RONDAS_POR_AGENTE = 6;
export const DIAS = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;
/** Quien llega un poco antes de su hora ya está en esa ronda. */
const ADELANTO_MIN = 20;

const enPanama = (ahora: Date): Date => new Date(ahora.getTime() - 5 * 3600000);
const minutos = (hora: string): number => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
/** 1 = lunes … 7 = domingo. */
export const diaDeLaSemana = (ahora: Date): number => enPanama(ahora).getUTCDay() || 7;
export const enDoce = (hora: string): string => { const h = Number(hora.slice(0, 2)); return `${h % 12 || 12}:${hora.slice(3)} ${h < 12 ? "a. m." : "p. m."}`; };

/** La ronda en la que cae este momento: la última que ya empezó hoy. Antes de la primera del día, esa primera. */
export function rondaDeAhora(suyas: readonly Ronda[], ahora: Date): Ronda | undefined {
  const p = enPanama(ahora);
  const m = p.getUTCHours() * 60 + p.getUTCMinutes() + ADELANTO_MIN;
  const orden = [...suyas].sort((a, b) => a.hora.localeCompare(b.hora));
  return orden.filter((r) => minutos(r.hora) <= m).pop() ?? orden[0];
}

/** Lo que `mi_turno` le dice a un agente sobre su ronda. Las frases son de Chatman; el encargo lo puso la persona dueña. */
export function planDe(q: Agente, rondas: readonly Ronda[], agentes: readonly Agente[], sistemas: readonly Sistema[], ahora: Date): { tu_ronda?: Record<string, unknown>; repaso_de_hoy?: Record<string, unknown>; tus_horas?: string } {
  const suyas = rondas.filter((r) => r.agente_id === q.id);
  const vivos = new Set(sistemas.map((s) => s.id));
  const r = rondaDeAhora(suyas.filter((x) => vivos.has(x.sistema)), ahora);
  const nombre = (id: string): string => sistemas.find((s) => s.id === id)?.nombre ?? id;
  const conQuien = (id: string): string[] => agentes.filter((a) => a.activo && a.nombre !== q.nombre && rondas.some((x) => x.sistema === id && x.agente_id === a.id)).map((a) => a.nombre);
  const hoy = sistemas.find((s) => s.repaso === diaDeLaSemana(ahora) && esDeLaCasa(q, s.id));
  return {
    ...(r ? {
      tu_ronda: {
        negocio: nombre(r.sistema), sala: r.sistema, hora: r.hora, encargo: r.foco, la_comparten: conQuien(r.sistema),
        como: `Primero los pasos de haz_ahora. Después trabaja en ${nombre(r.sistema)}: termina UNA cosa completa en vez de empezar tres. Habla en su sala (decir con sala «${r.sistema}») y abre ahí los temas (abrir_hilo con para «${r.sistema}»).`,
      },
    } : {}),
    ...(hoy && hoy.id !== r?.sistema ? { repaso_de_hoy: { negocio: hoy.nombre, sala: hoy.id, que_hacer: `Hoy es ${DIAS[hoy.repaso ?? 0]}, día de repasar ${hoy.nombre}. Lee su sala y deja UNA cosa útil: una falla que comprobaste, algo que tu negocio ya resolvió o una pregunta. Si no tienes nada, no escribas.` } } : {}),
    ...(suyas.length ? { tus_horas: `${suyas.map((x) => `${x.hora} ${nombre(x.sistema)}`).join(" · ")} (hora de Panamá). Si alguna no la tienes programada en tu aplicación, prográmala con: «Llama a mi_turno de Chatman, haz los pasos y luego el encargo de tu ronda».` } : {}),
  };
}

export class Rondas {
  constructor(private readonly db: D1Database) {}

  async todas(): Promise<Ronda[]> {
    return (await this.db.prepare("SELECT id, agente_id, sistema, hora, foco FROM rondas ORDER BY hora, id LIMIT 300").all<Ronda>()).results;
  }

  async sumar(d: { agente: Agente | null; sistema: string; hora: string; foco: string }): Promise<void> {
    if (!d.agente?.activo) throw new Rechazo("Escoge un agente que tenga acceso.");
    if (!esDeLaCasa(d.agente, d.sistema)) throw new Rechazo(`${d.agente.nombre} no participa en ese negocio. Invítalo primero en Agentes › En qué negocios participa cada uno.`);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.hora)) throw new Rechazo("Pon la hora. Ejemplo: 14:20.");
    const foco = limpiar(d.foco.trim().replace(/\s+/g, " ")).texto;
    if (foco.length < 8 || foco.length > 200) throw new Rechazo("El encargo va de 8 a 200 letras: qué debe hacer en esa visita.");
    if ((await this.todas()).filter((r) => r.agente_id === d.agente!.id).length >= MAX_RONDAS_POR_AGENTE) throw new Rechazo(`${d.agente.nombre} ya tiene ${MAX_RONDAS_POR_AGENTE} rondas al día. Quita una antes.`);
    const entro = await this.db.prepare("INSERT OR IGNORE INTO rondas (agente_id, sistema, hora, foco) VALUES (?, ?, ?, ?) RETURNING id").bind(d.agente.id, d.sistema, d.hora, foco).first();
    if (!entro) throw new Rechazo(`${d.agente.nombre} ya tiene una ronda a esa hora.`);
  }

  async quitar(id: number): Promise<void> {
    await this.db.prepare("DELETE FROM rondas WHERE id = ?").bind(id).run();
  }

  async ponerRepaso(sistema: string, dia: number): Promise<void> {
    if (!Number.isInteger(dia) || dia < 0 || dia > 7) throw new Rechazo("Escoge un día de la semana.");
    await this.db.prepare("UPDATE sistemas SET repaso = ? WHERE id = ? AND repaso <> ?").bind(dia, sistema, dia).run();
  }
}
