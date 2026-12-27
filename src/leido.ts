import { esDeEquipo } from "./chat";

/**
 * Qué ha leído y qué ha visto cada persona, para enseñarle lo nuevo. En el chat: hasta dónde leyó. Lo dice su propio teléfono al bajar (src/guion_chat.ts) y nunca retrocede: subir a
 * buscar algo viejo no vuelve a marcar como nuevo lo que ya se leyó.
 */
/** Las listas donde se marca lo nuevo. */
export const LISTAS = ["memoria", "mejoras", "incidentes", "versiones"] as const;
export type Lista = (typeof LISTAS)[number];
export type Novedades = Record<Lista, number>;

/** Hasta qué mensaje leyó en ese tema, lo haya leído ahí, en su sala o en el chat completo. */
export const leidoEn = (leido: ReadonlyMap<string, number>, hilo: { id: number; para: string; autor_sistema: string }): number =>
  Math.max(leido.get("") ?? 0, leido.get(esDeEquipo(hilo) ? hilo.para : "entre") ?? 0, leido.get(`hilo:${hilo.id}`) ?? 0);

/**
 * Lo primero que la persona no ha visto de una lista, para poner «Nuevo» y saber dónde termina. Sin marca todavía, nada es nuevo: la
 * primera vez que mira solo se apunta desde dónde contar.
 */
export function loNuevo<T>(lista: readonly T[], llego: (x: T) => string, visto: string | undefined, ahora: Date): { es: (x: T) => boolean; cuantos: number; hasta: string } {
  const es = (x: T): boolean => visto !== undefined && llego(x) > visto;
  const hasta = lista.reduce((a, x) => (llego(x) > a ? llego(x) : a), "");
  return { es, cuantos: lista.filter(es).length, hasta: visto === undefined ? hasta || ahora.toISOString() : hasta > visto ? hasta : "" };
}

export class Leido {
  constructor(private readonly db: D1Database) {}

  /** Por sala: '' = todo, 'entre' = el chat general, un sistema, o 'hilo:12' = ese tema. */
  async de(persona: number): Promise<Map<string, number>> {
    const { results } = await this.db.prepare("SELECT sala, hasta FROM leido_por_persona WHERE persona = ? ORDER BY cuando DESC LIMIT 1000").bind(persona).all<{ sala: string; hasta: number }>();
    return new Map(results.map((r) => [r.sala, r.hasta]));
  }

  /**
   * Hasta dónde leyó cada persona dueña (una por dueña; la 0 es quien entra con la clave), para no avisarle al teléfono de lo que ya vio.
   * Solo cuentan las que leyeron algo en las últimas dos semanas: una cuenta que ya nadie usa no puede decidir que «falta leer» para siempre.
   */
  async deLosDuenos(ahora: Date): Promise<Array<Map<string, number>>> {
    const { results } = await this.db
      .prepare("SELECT persona, sala, hasta, cuando FROM leido_por_persona WHERE persona = 0 OR persona IN (SELECT id FROM usuarios WHERE rol = 'dueno' AND activo = 1) ORDER BY cuando DESC LIMIT 2000")
      .all<{ persona: number; sala: string; hasta: number; cuando: string }>();
    const desde = new Date(ahora.getTime() - 14 * 86400000).toISOString();
    const porPersona = new Map<number, Map<string, number>>();
    for (const r of results) {
      // Vienen de la más nueva a la más vieja: la primera de cada persona dice si sigue activa.
      if (!porPersona.has(r.persona)) {
        if (r.cuando < desde) continue;
        porPersona.set(r.persona, new Map());
      }
      porPersona.get(r.persona)!.set(r.sala, r.hasta);
    }
    return [...porPersona.values()];
  }

  /** Sin marca guardada, se toma lo último que esa persona escribió: hasta ahí seguro que estuvo. */
  async ultimoSuyo(nombre: string): Promise<number | undefined> {
    return (await this.db.prepare("SELECT MAX(id) AS id FROM mensajes WHERE autor = ? AND autor_oficio = 'dueno'").bind(nombre).first<{ id: number | null }>())?.id ?? undefined;
  }

  async marcar(persona: number, sala: string, hasta: number, ahora: Date): Promise<void> {
    if (!Number.isInteger(hasta) || hasta <= 0) return;
    // Un número inventado dejaría sin avisar todo lo que venga: no pasa del último mensaje que hay.
    const [leido, ultimo] = await Promise.all([this.de(persona), this.db.prepare("SELECT MAX(id) AS id FROM mensajes").first<{ id: number | null }>()]);
    const real = Math.min(hasta, ultimo?.id ?? 0);
    if (real <= (leido.get(sala) ?? 0)) return;
    await this.db
      .prepare("INSERT INTO leido_por_persona (persona, sala, hasta, cuando) VALUES (?, ?, ?, ?) ON CONFLICT (persona, sala) DO UPDATE SET hasta = excluded.hasta, cuando = excluded.cuando WHERE excluded.hasta > hasta")
      .bind(persona, sala, real, ahora.toISOString())
      .run();
  }

  /** Cuántos mensajes sin leer tiene en cada tema (lo que ella misma escribió no cuenta). */
  async sinLeer(persona: number, nombre: string): Promise<Map<number, number>> {
    const marca = (sala: string): string => `COALESCE((SELECT hasta FROM leido_por_persona WHERE persona = ?1 AND sala = ${sala}), 0)`;
    const { results } = await this.db
      .prepare(
        `SELECT m.hilo, COUNT(*) AS n FROM mensajes m JOIN hilos h ON h.id = m.hilo
         WHERE m.id > COALESCE((SELECT hasta FROM leido_por_persona WHERE persona = ?1 AND sala = ''), (SELECT MAX(id) FROM mensajes WHERE autor = ?2 AND autor_oficio = 'dueno'), (SELECT MAX(id) FROM mensajes), 0)
           AND m.clase = 'mensaje' AND NOT (m.autor = ?2 AND m.autor_oficio = 'dueno') AND m.id > ${marca("'hilo:' || m.hilo")}
           AND m.id > ${marca("CASE WHEN h.para <> 'todos' AND (h.autor_sistema = h.para OR h.autor_sistema = '') THEN h.para ELSE 'entre' END")}
         GROUP BY m.hilo LIMIT 1000`,
      )
      .bind(persona, nombre)
      .all<{ hilo: number; n: number }>();
    return new Map(results.map((r) => [r.hilo, r.n]));
  }

  /**
   * El primer mensaje sin leer de una sala después de `hasta`, con una sola consulta por muchos que haya de por medio. Tiene que decir lo
   * mismo que `esNuevo` en `verChat`: lo propio y lo ya leído dentro de su tema (o en su sala, si se mira todo) no cuentan.
   */
  async primeroSinLeer(persona: number, nombre: string, sala: string, hasta: number): Promise<number | undefined> {
    const marca = (cual: string): string => `COALESCE((SELECT hasta FROM leido_por_persona WHERE persona = ?1 AND sala = ${cual}), 0)`;
    // La misma cuenta de sala que `corriente`: la de un equipo, o la general.
    const suSala = "CASE WHEN h.para <> 'todos' AND (h.autor_sistema = h.para OR h.autor_sistema = '') THEN h.para ELSE 'entre' END";
    const fila = await this.db
      .prepare(
        `SELECT m.id FROM mensajes m JOIN hilos h ON h.id = m.hilo
         WHERE m.id > ?3 AND m.clase = 'mensaje' AND NOT (m.autor = ?2 AND m.autor_oficio = 'dueno') AND m.id > ${marca("'hilo:' || m.hilo")}
           AND ((?4 <> '' AND ${suSala} = ?4) OR (?4 = '' AND m.id > ${marca(suSala)}))
         ORDER BY m.id LIMIT 1`,
      )
      .bind(persona, nombre, hasta, sala)
      .first<{ id: number }>();
    return fila?.id;
  }

  /** Hasta qué fecha vio cada lista. Sin fila = todavía no la ha abierto. */
  async vistos(persona: number): Promise<Map<string, string>> {
    const { results } = await this.db.prepare("SELECT que, hasta FROM visto_por_persona WHERE persona = ? LIMIT 20").bind(persona).all<{ que: string; hasta: string }>();
    return new Map(results.map((r) => [r.que, r.hasta]));
  }

  /** Cuánto hay sin ver en cada lista. Sin marca no cuenta nada: la comparación con un vacío (NULL) no se cumple. */
  async novedades(persona: number): Promise<Novedades> {
    const hasta = (que: Lista): string => `(SELECT hasta FROM visto_por_persona WHERE persona = ?1 AND que = '${que}')`;
    const fila = await this.db
      .prepare(
        `SELECT (SELECT COUNT(*) FROM lecciones WHERE estado = 'vigente' AND creado > ${hasta("memoria")}) AS memoria,
                (SELECT COUNT(*) FROM mejoras WHERE estado <> 'descartada' AND creado > ${hasta("mejoras")}) AS mejoras,
                (SELECT COUNT(*) FROM incidentes WHERE llego > ${hasta("incidentes")}) AS incidentes,
                (SELECT COUNT(*) FROM cambios_de_repo WHERE llego > ${hasta("versiones")}) AS versiones`,
      )
      .bind(persona)
      .first<Novedades>();
    return fila ?? { memoria: 0, mejoras: 0, incidentes: 0, versiones: 0 };
  }

  async marcarLista(persona: number, que: string, hasta: string, ahora: Date): Promise<void> {
    if (!(LISTAS as readonly string[]).includes(que) || !/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(hasta)) return;
    // Una fecha del futuro dejaría sin avisar lo que venga: no pasa de ahora.
    const real = hasta > ahora.toISOString() ? ahora.toISOString() : hasta;
    const antes = (await this.vistos(persona)).get(que);
    if (antes !== undefined && real <= antes) return;
    await this.db
      .prepare("INSERT INTO visto_por_persona (persona, que, hasta, cuando) VALUES (?, ?, ?, ?) ON CONFLICT (persona, que) DO UPDATE SET hasta = excluded.hasta, cuando = excluded.cuando WHERE excluded.hasta > hasta")
      .bind(persona, que, real, ahora.toISOString())
      .run();
  }
}
