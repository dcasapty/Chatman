/**
 * ¿Los agentes preguntan antes de tocar? Chatman no puede obligarlos, pero sí verlo: anota cada consulta y, cuando
 * llega una ficha, compara qué piezas cambiaron con quién preguntó por ellas.
 *
 * Lo que esto NO prueba: que quien preguntó haya leído la respuesta, ni que un cambio sin pregunta esté mal.
 */
import { horaEnPunto } from "./base_rapida";
import type { Ficha } from "./tipos";

/** Las consultas que cuentan. Solo `antes_de_empezar` lleva el nombre de una pieza. */
export const HERRAMIENTAS_DE_CONSULTA = ["antes_de_empezar", "buscar_error", "buscar_en_memoria", "buscar_lecciones", "buscar_incidentes"] as const;
/** Una pregunta vale para los cambios que lleguen en los días siguientes. */
export const DIAS_QUE_VALE = 14;
const DIAS_QUE_SE_GUARDA = 180;
const MAX_CAMBIOS_POR_FICHA = 400;

export interface CambioDePieza {
  id: number;
  sistema: string;
  tipo: string;
  nombre: string;
  que: "nueva" | "cambio" | "quitada";
  commit_sha: string;
  cuando: string;
  consulto: string;
}

export interface UsoDeSistema {
  sistema: string;
  cambios: number;
  preguntados: number;
  consultas: number;
}

export interface UsoDeAgente {
  agente: string;
  sistema: string;
  consultas: number;
  ultima: string;
}

const hace = (ahora: Date, dias: number): string => new Date(ahora.getTime() - dias * 86400000).toISOString();
/** Lo mismo, contado desde la hora en punto: así la consulta es igual durante una hora y sirve lo ya leído (src/base_rapida.ts). */
const haceEnPunto = (ahora: Date, dias: number): string => new Date(horaEnPunto(ahora) - dias * 86400000).toISOString();

/** El nombre de una pieza tal como se guarda: solo letras de nombre técnico, nunca texto libre de un agente. */
export function nombreDePieza(valor: string): string {
  const v = valor.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_.:-]{0,79}$/.test(v) ? v : "";
}

export class Uso {
  constructor(private readonly db: D1Database) {}

  async anotar(quien: { nombre: string; sistema: string }, herramienta: string, pieza: string, ahora: Date): Promise<void> {
    if (!(HERRAMIENTAS_DE_CONSULTA as readonly string[]).includes(herramienta)) return;
    const cuando = ahora.toISOString();
    await this.db
      .prepare(
        `INSERT INTO consultas (agente, sistema, herramienta, pieza, dia, cuando) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (agente, herramienta, pieza, dia) DO UPDATE SET veces = veces + 1, cuando = excluded.cuando`,
      )
      .bind(quien.nombre, quien.sistema, herramienta, nombreDePieza(pieza), cuando.slice(0, 10), cuando)
      .run();
  }

  /** Quién de este sistema preguntó por la pieza (o por una herramienta que vive en ella) en los últimos días. */
  async quienPregunto(sistema: string, pieza: string, ahora: Date): Promise<string> {
    const nombre = nombreDePieza(pieza);
    if (!sistema || !nombre) return "";
    const fila = await this.db
      .prepare(
        `SELECT agente FROM consultas WHERE sistema = ?1 AND herramienta = 'antes_de_empezar' AND cuando >= ?3 AND cuando <= ?4
           AND (pieza = ?2 OR pieza IN (SELECT lower(nombre) FROM herramientas WHERE sistema = ?1 AND lower(modulo) = ?2 LIMIT 500))
         ORDER BY cuando DESC LIMIT 1`,
      )
      .bind(sistema, nombre, hace(ahora, DIAS_QUE_VALE), ahora.toISOString())
      .first<{ agente: string }>();
    return fila?.agente ?? "";
  }

  /**
   * Compara la ficha que llega con lo guardado. Se llama ANTES de guardarla. La primera ficha de un sistema no cuenta
   * (todo sería «nuevo»), y una ficha igual a la anterior no anota nada, así que reenviarla no infla los números.
   */
  async compararFicha(ficha: Ficha, ahora: Date): Promise<number> {
    const { results } = await this.db.prepare("SELECT tipo, nombre, huella FROM piezas WHERE sistema = ? LIMIT 2000").bind(ficha.sistema).all<{ tipo: string; nombre: string; huella: string }>();
    if (!results.length) return 0;
    const antes = new Map(results.map((p) => [`${p.tipo}/${p.nombre}`, p]));
    const cambios: Array<Pick<CambioDePieza, "tipo" | "nombre" | "que">> = [];
    for (const p of ficha.piezas) {
      const previa = antes.get(`${p.tipo}/${p.nombre}`);
      antes.delete(`${p.tipo}/${p.nombre}`);
      if (!previa) cambios.push({ tipo: p.tipo, nombre: p.nombre, que: "nueva" });
      else if (previa.huella !== p.huella) cambios.push({ tipo: p.tipo, nombre: p.nombre, que: "cambio" });
    }
    for (const p of antes.values()) cambios.push({ tipo: p.tipo, nombre: p.nombre, que: "quitada" });
    const pasos: D1PreparedStatement[] = [];
    for (const c of cambios.slice(0, MAX_CAMBIOS_POR_FICHA)) {
      const consulto = await this.quienPregunto(ficha.sistema, c.nombre, ahora);
      pasos.push(
        this.db
          .prepare("INSERT INTO cambios_de_pieza (sistema, tipo, nombre, que, commit_sha, cuando, consulto) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(ficha.sistema, c.tipo, c.nombre, c.que, ficha.commit.sha, ahora.toISOString(), consulto),
      );
    }
    for (let n = 0; n < pasos.length; n += 100) await this.db.batch(pasos.slice(n, n + 100));
    return cambios.length;
  }

  async sinPreguntar(f: { sistema?: string; dias: number; limite: number }, ahora: Date): Promise<CambioDePieza[]> {
    const { results } = await this.db
      .prepare(`SELECT * FROM cambios_de_pieza WHERE consulto = '' AND cuando >= ?${f.sistema ? " AND sistema = ?" : ""} ORDER BY id DESC LIMIT ?`)
      .bind(haceEnPunto(ahora, f.dias), ...(f.sistema ? [f.sistema] : []), f.limite)
      .all<CambioDePieza>();
    return results;
  }

  async porSistema(dias: number, ahora: Date): Promise<UsoDeSistema[]> {
    const desde = haceEnPunto(ahora, dias);
    const [cambios, consultas] = await Promise.all([
      this.db.prepare("SELECT sistema, COUNT(*) AS cambios, SUM(consulto <> '') AS preguntados FROM cambios_de_pieza WHERE cuando >= ? GROUP BY sistema LIMIT 300").bind(desde).all<{ sistema: string; cambios: number; preguntados: number }>(),
      this.db.prepare("SELECT sistema, SUM(veces) AS consultas FROM consultas WHERE cuando >= ? GROUP BY sistema LIMIT 300").bind(desde).all<{ sistema: string; consultas: number }>(),
    ]);
    const todo = new Map<string, UsoDeSistema>();
    const de = (s: string): UsoDeSistema => todo.get(s) ?? todo.set(s, { sistema: s, cambios: 0, preguntados: 0, consultas: 0 }).get(s)!;
    for (const c of cambios.results) Object.assign(de(c.sistema), { cambios: c.cambios, preguntados: c.preguntados });
    for (const c of consultas.results) de(c.sistema).consultas = c.consultas;
    return [...todo.values()];
  }

  async porAgente(dias: number, ahora: Date): Promise<UsoDeAgente[]> {
    const { results } = await this.db
      .prepare("SELECT agente, sistema, SUM(veces) AS consultas, MAX(cuando) AS ultima FROM consultas WHERE cuando >= ? GROUP BY agente, sistema LIMIT 300")
      .bind(haceEnPunto(ahora, dias))
      .all<UsoDeAgente>();
    return results;
  }

  async limpieza(ahora: Date): Promise<void> {
    const antes = hace(ahora, DIAS_QUE_SE_GUARDA);
    await this.db.batch([this.db.prepare("DELETE FROM consultas WHERE cuando < ?").bind(antes), this.db.prepare("DELETE FROM cambios_de_pieza WHERE cuando < ?").bind(antes)]);
  }
}
