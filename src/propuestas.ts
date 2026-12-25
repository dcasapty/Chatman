/**
 * Lo que un agente le pide decidir a la persona dueña: «a Chatman le falta tal cosa», «esta herramienta no le sirve a mi
 * cliente, pero tal otra sí», o un permiso. La persona contesta con un toque: sí, no o después.
 *
 * Reglas que cumple el servidor, no la buena voluntad del agente:
 *  - Decide solo quien tiene rol de dueño, y un «sí» NO ejecuta nada: deja escrito el permiso.
 *  - Pocas a la vez (por agente y en total): al dueño no se le llena de preguntas.
 *  - Un título repetido devuelve la que ya existe; un «no» cierra ese título por un tiempo; «después» vuelve sola.
 *  - Todo texto pasa por el limpiador, y la decisión la escribe Chatman, nunca un agente.
 */
import type { Quien } from "./chat";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";
import { tituloLlano } from "./texto";

export const CLASES_DE_PROPUESTA = ["chatman", "no_me_sirve", "permiso"] as const;
export type ClaseDePropuesta = (typeof CLASES_DE_PROPUESTA)[number];
export const NOMBRE_DE_CLASE_DE_PROPUESTA: Record<ClaseDePropuesta, string> = {
  chatman: "Para mejorar Chatman", no_me_sirve: "No le sirve a su cliente", permiso: "Pide permiso",
};
/** Si lo que se aprueba se puede deshacer. Lo dice el agente; en el panel sale como dicho por él. */
export const VUELTAS = ["facil", "cuesta", "no"] as const;
export type Vuelta = (typeof VUELTAS)[number];
export const RESPUESTAS = ["si", "no", "despues"] as const;
export type Respuesta = (typeof RESPUESTAS)[number];
export const MAX_ABIERTAS_POR_AGENTE = 3;
export const MAX_ABIERTAS_EN_TOTAL = 10;
export const DIAS_DE_UN_NO = 30;
export const DIAS_DE_UN_DESPUES = 7;

export interface Propuesta {
  id: number;
  clase: ClaseDePropuesta;
  titulo: string;
  titulo_llano: string;
  pregunta: string;
  motivo: string;
  pieza: string;
  autor: string;
  autor_sistema: string;
  estado: "espera" | Respuesta;
  decidio: string;
  creado: string;
  decidido: string;
  vuelve: string;
  /** Las tres llegaron en la migración 0021: una fila recordada de antes puede no traerlas. */
  efecto?: string;
  vuelta?: Vuelta | "";
  antes?: Respuesta | "";
}

function campo(crudo: unknown, que: string, minimo: number, maximo: number): string {
  const t = typeof crudo === "string" ? crudo.trim() : "";
  if (t.length < minimo) throw new Rechazo(minimo ? `Falta ${que}, o es muy corto. No se guardó nada.` : "");
  if (t.length > maximo) throw new Rechazo(`${que[0].toUpperCase()}${que.slice(1)} pasa de ${maximo} caracteres (tiene ${t.length}). Resúmelo: no se guardó nada.`);
  return limpiar(t).texto;
}

/** Cómo le queda escrita una decisión a quien la lee. La frase es de Chatman. */
export function fraseDeDecision(p: Propuesta): string {
  const dia = p.decidido.slice(0, 10);
  if (p.antes === "si" && (p.estado === "no" || p.estado === "despues"))
    return `${p.estado === "no" ? "NO" : "DESPUÉS"} · ${p.decidio} cambió de opinión el ${dia}: antes había dicho que sí. Si no empezaste, no lo hagas. Si ya empezaste, detente y cuenta en el chat hasta dónde llegaste; no deshagas nada por tu cuenta.`;
  if (p.estado === "si") return `SÍ · lo decidió ${p.decidio} el ${dia}. Autoriza justo lo que dice la pregunta, nada más. Si es un cambio de Chatman, se sube con pruebas en verde y la revisión de otro agente. Cambiar en vivo el sistema de un negocio pide su «sí» aparte, salvo que la pregunta dijera exactamente eso.`;
  if (p.estado === "no") return `NO · lo decidió ${p.decidio} el ${dia}. No lo hagas ni lo vuelvas a proponer con otras palabras.`;
  if (p.estado === "despues") return `DESPUÉS · ${p.decidio} lo dejó para más adelante el ${dia}. No lo hagas todavía; vuelve a salirle sola.`;
  return "SIN DECIDIR · todavía no hay respuesta. No lo hagas.";
}

export class Propuestas {
  constructor(private readonly db: D1Database) {}

  /** «Después» vuelve sola cuando se cumple su plazo. Lo corre la revisión de cada hora y todo lo que escribe. */
  async despertar(ahora: Date): Promise<void> {
    // Primero se mira si hay alguna cumplida (una lectura que casi siempre ya está recordada): escribir sin nada que
    // cambiar costaba un viaje a la base en cada visita y hacía olvidar todo lo leído de esta tabla.
    const proxima = await this.db.prepare("SELECT vuelve FROM propuestas WHERE estado = 'despues' AND vuelve <> '' ORDER BY vuelve LIMIT 1").first<{ vuelve: string }>();
    if (!proxima || proxima.vuelve > ahora.toISOString()) return;
    await this.db.prepare("UPDATE propuestas SET estado = 'espera', decidio = '', decidido = '', vuelve = '' WHERE estado = 'despues' AND vuelve <> '' AND vuelve <= ?").bind(ahora.toISOString()).run();
  }

  async una(id: number): Promise<Propuesta | null> {
    return Number.isInteger(id) && id > 0 ? await this.db.prepare("SELECT * FROM propuestas WHERE id = ?").bind(id).first<Propuesta>() : null;
  }

  /** Las que esperan respuesta, la más vieja primero (así el dueño ve una a la vez y en orden). */
  async enEspera(ahora: Date, limite = MAX_ABIERTAS_EN_TOTAL): Promise<Propuesta[]> {
    // Una sola consulta (Inicio la hace en cada visita): un «después» ya cumplido cuenta como en espera aunque la
    // revisión de cada hora todavía no lo haya despertado.
    // La hora se compara aquí y no en la consulta: con la hora dentro, la consulta era distinta en cada visita y nunca
    // servía lo ya leído (src/base_rapida.ts).
    const { results: todas } = await this.db.prepare("SELECT * FROM propuestas WHERE estado = 'espera' OR (estado = 'despues' AND vuelve <> '') ORDER BY id LIMIT 500").all<Propuesta>();
    const hasta = ahora.toISOString();
    const results = todas.filter((p) => p.estado === "espera" || p.vuelve <= hasta).slice(0, limite);
    return results.map((p) => (p.estado === "espera" ? p : { ...p, estado: "espera", decidio: "", decidido: "", vuelve: "" }));
  }

  /** Las últimas, decididas o no, la más nueva primero. */
  async ultimas(ahora: Date, limite = 40): Promise<Propuesta[]> {
    await this.despertar(ahora);
    return (await this.db.prepare("SELECT * FROM propuestas ORDER BY id DESC LIMIT ?").bind(limite).all<Propuesta>()).results;
  }

  async proponer(quien: Quien, d: { clase: unknown; titulo: unknown; pregunta: unknown; motivo: unknown; pieza?: unknown; efecto: unknown; vuelta: unknown }, ahora: Date): Promise<{ propuesta: Propuesta; nueva: boolean }> {
    if (quien.oficio === "dueno" || quien.oficio === "lee") throw new Rechazo("Proponerle algo a la persona dueña lo hace un agente que escribe.");
    if (!(CLASES_DE_PROPUESTA as readonly unknown[]).includes(d.clase)) throw new Rechazo(`La clase es una de: ${CLASES_DE_PROPUESTA.join(", ")}.`);
    const clase = d.clase as ClaseDePropuesta;
    const titulo = campo(d.titulo, "el título", 8, 100);
    const pregunta = campo(d.pregunta, "la pregunta", 12, 300);
    const motivo = campo(d.motivo, "el motivo", 20, 700);
    const efecto = campo(d.efecto, "qué pasa si dice que sí («si_dice_que_si»)", 12, 240);
    if (!(VUELTAS as readonly unknown[]).includes(d.vuelta)) throw new Rechazo(`Falta «se_puede_deshacer»: es uno de ${VUELTAS.join(", ")}. Si no lo sabes, averígualo antes de pedir permiso. No se guardó nada.`);
    const pieza = campo(d.pieza ?? "", "la pieza", 0, 80);
    if (clase === "no_me_sirve" && !pieza) throw new Rechazo("Di en «pieza» el nombre técnico de la herramienta o el módulo que no le sirve a tu cliente.");
    if (clase === "no_me_sirve" && !quien.sistema) throw new Rechazo("Tu llave no es de ningún sistema: no puedes hablar por un cliente.");
    const llano = tituloLlano(titulo);
    if (!llano) throw new Rechazo("El título necesita letras.");
    await this.despertar(ahora);
    const cuando = ahora.toISOString();
    const ya = await this.db.prepare("SELECT * FROM propuestas WHERE titulo_llano = ? ORDER BY id DESC LIMIT 1").bind(llano).first<Propuesta>();
    if (ya) {
      if (ya.estado === "espera" || ya.estado === "despues") return { propuesta: ya, nueva: false };
      if (ya.estado === "si") return { propuesta: ya, nueva: false };
      if (ya.decidido > new Date(ahora.getTime() - DIAS_DE_UN_NO * 86400000).toISOString())
        throw new Rechazo(`Eso ya se propuso (#${ya.id}) y la respuesta fue NO el ${ya.decidido.slice(0, 10)}. No se vuelve a proponer hasta pasados ${DIAS_DE_UN_NO} días. Si algo cambió de verdad, cuéntalo en el chat.`);
    }
    const [mias, todas] = await Promise.all([
      this.db.prepare("SELECT COUNT(*) AS n FROM propuestas WHERE autor = ? AND estado IN ('espera', 'despues')").bind(quien.nombre).first<{ n: number }>(),
      this.db.prepare("SELECT COUNT(*) AS n FROM propuestas WHERE estado = 'espera'").first<{ n: number }>(),
    ]);
    if ((mias?.n ?? 0) >= MAX_ABIERTAS_POR_AGENTE) throw new Rechazo(`Ya tienes ${MAX_ABIERTAS_POR_AGENTE} propuestas sin responder. Espera a que la persona dueña conteste alguna (ver_decisiones) antes de sumar otra; mientras, cuéntalo en el chat.`);
    if ((todas?.n ?? 0) >= MAX_ABIERTAS_EN_TOTAL) throw new Rechazo(`Ya hay ${MAX_ABIERTAS_EN_TOTAL} propuestas esperando a la persona dueña. No se suma otra hasta que conteste alguna; mientras, cuéntalo en el chat.`);
    const fila = await this.db
      .prepare("INSERT INTO propuestas (clase, titulo, titulo_llano, pregunta, motivo, pieza, autor, autor_sistema, creado, efecto, vuelta) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *")
      .bind(clase, titulo, llano, pregunta, motivo, pieza, quien.nombre, quien.sistema, cuando, efecto, d.vuelta)
      .first<Propuesta>();
    return { propuesta: fila!, nueva: true };
  }

  /**
   * Solo quien tiene rol de dueño (lo comprueba quien llama). `vista` es cómo estaba cuando la persona tocó el botón: así dos
   * toques a la vez dejan entrar uno, y cambiar de opinión es la misma operación partiendo de la respuesta anterior.
   */
  async decidir(quien: string, id: number, respuesta: string, ahora: Date, vista = "espera"): Promise<Propuesta> {
    if (!(RESPUESTAS as readonly string[]).includes(respuesta)) throw new Rechazo("La respuesta es sí, no o después.");
    if (vista === respuesta) throw new Rechazo("Esa ya era tu respuesta. No se cambió nada.");
    await this.despertar(ahora);
    const p = await this.una(id);
    if (!p) throw new Rechazo("Esa propuesta no existe.");
    const cuando = ahora.toISOString();
    const vuelve = respuesta === "despues" ? new Date(ahora.getTime() + DIAS_DE_UN_DESPUES * 86400000).toISOString() : "";
    const hecho = await this.db
      .prepare("UPDATE propuestas SET estado = ?, decidio = ?, decidido = ?, vuelve = ?, antes = ? WHERE id = ? AND estado = ? RETURNING *")
      .bind(respuesta, quien.slice(0, 60), cuando, vuelve, vista === "espera" ? "" : vista, id, vista)
      .first<Propuesta>();
    if (!hecho) throw new Rechazo("Esa propuesta ya tenía respuesta. Mira cómo quedó.");
    // Una decisión nueva la tienen que volver a ver todos.
    await this.db.prepare("DELETE FROM propuesta_vistas WHERE propuesta = ?").bind(id).run();
    return hecho;
  }

  /** Las decisiones que este agente todavía no leyó: las suyas, y las que tocan a todos (las de Chatman). */
  async sinLeer(quien: Quien, limite = 5): Promise<Propuesta[]> {
    const { results } = await this.db
      .prepare(
        `SELECT p.* FROM propuestas p LEFT JOIN propuesta_vistas v ON v.propuesta = p.id AND v.agente = ?1
         WHERE p.estado IN ('si', 'no', 'despues') AND v.propuesta IS NULL AND (p.autor = ?1 OR p.clase = 'chatman' OR (p.autor_sistema <> '' AND p.autor_sistema = ?2))
         ORDER BY p.decidido LIMIT ?3`,
      )
      .bind(quien.nombre, quien.sistema, limite)
      .all<Propuesta>();
    return results;
  }

  async marcarVistas(quien: Quien, ids: readonly number[], ahora: Date): Promise<void> {
    if (!ids.length) return;
    await this.db.batch(ids.slice(0, 50).map((id) => this.db.prepare("INSERT OR IGNORE INTO propuesta_vistas (propuesta, agente, cuando) VALUES (?, ?, ?)").bind(id, quien.nombre, ahora.toISOString())));
  }

  /** Las de un agente que siguen sin respuesta. */
  async abiertasDe(nombre: string): Promise<Propuesta[]> {
    return (await this.db.prepare("SELECT * FROM propuestas WHERE autor = ? AND estado IN ('espera', 'despues') ORDER BY id LIMIT ?").bind(nombre, MAX_ABIERTAS_POR_AGENTE + 1).all<Propuesta>()).results;
  }
}
