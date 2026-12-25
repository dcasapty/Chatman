/** Todo lo que Chatman lee y escribe en D1. El resto del código no conoce SQL. */
import type { Elemento, NoAplica } from "./comparar";
import type { Ficha, TipoPieza } from "./tipos";

export interface UltimaFicha {
  sistema: string;
  commit_sha: string;
  commit_fecha: string;
  rama: string;
  recibida: string;
  n_modulos: number;
  n_componentes: number;
  n_herramientas: number;
  n_pruebas: number;
  quitados: number;
}

export interface Salud {
  sistema: string;
  cuando: string;
  estado: string;
  http: number;
  version: string;
  base_al_dia: string;
  humo: string;
  detalle: string;
}

export interface Despliegue {
  sistema: string;
  version: string;
  visto: string;
}

export interface PiezaConArchivos {
  sistema: string;
  nombre: string;
  version: string;
  titulo: string;
  huella: string;
  n_archivos: number;
  n_pruebas: number;
  n_migraciones: number;
  depende: string[];
  archivos: Record<string, string>;
}

export interface HerramientaGuardada {
  sistema: string;
  nombre: string;
  descripcion: string;
  nivel: string;
  categoria: string;
  modulo: string;
  agentes: boolean;
  parametros: string[];
  huella: string;
}

function lista(texto: unknown): string[] {
  try {
    const valor: unknown = JSON.parse(String(texto));
    return Array.isArray(valor) ? valor.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

function mapa(texto: unknown): Record<string, string> {
  try {
    const valor: unknown = JSON.parse(String(texto));
    return typeof valor === "object" && valor !== null && !Array.isArray(valor) ? (valor as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** Parte una lista en tandas que caben en una consulta. */
export function enTandas<T>(lista: readonly T[], tamano = 80): T[][] {
  const tandas: T[][] = [];
  for (let i = 0; i < lista.length; i += tamano) tandas.push(lista.slice(i, i + tamano));
  return tandas;
}

export class Almacen {
  constructor(private readonly db: D1Database) {}

  /** Reemplaza el estado actual del sistema por el de la ficha y deja la ficha en el historial. Todo o nada. */
  async guardarFicha(ficha: Ficha, recibida: string): Promise<void> {
    const s = ficha.sistema;
    const modulos = ficha.piezas.filter((p) => p.tipo === "modulo");
    const pasos: D1PreparedStatement[] = [
      // La ficha llega también una vez al día: del mismo commit se guarda la primera (desde cuándo se conoce) y la última.
      this.db
        .prepare("DELETE FROM fichas WHERE sistema = ?1 AND commit_sha = ?2 AND commit_sha <> '' AND id > (SELECT MIN(id) FROM fichas WHERE sistema = ?1 AND commit_sha = ?2)")
        .bind(s, ficha.commit.sha),
      this.db.prepare("DELETE FROM piezas WHERE sistema = ?").bind(s),
      this.db.prepare("DELETE FROM herramientas WHERE sistema = ?").bind(s),
      this.db
        .prepare(
          `INSERT INTO fichas (sistema, ficha_version, commit_sha, commit_fecha, rama, generada, recibida,
             n_modulos, n_componentes, n_herramientas, n_pruebas, quitados) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(
          s, ficha.ficha_version, ficha.commit.sha, ficha.commit.fecha, ficha.commit.rama, ficha.generada, recibida,
          modulos.length, ficha.piezas.length - modulos.length, ficha.herramientas.length,
          ficha.piezas.reduce((suma, p) => suma + p.n_pruebas, 0), ficha.quitados,
        ),
    ];
    const pieza = this.db.prepare(
      `INSERT INTO piezas (sistema, tipo, nombre, version, titulo, huella, n_archivos, n_pruebas, n_migraciones,
         depende, archivos) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const p of ficha.piezas) {
      pasos.push(
        pieza.bind(s, p.tipo, p.nombre, p.version, p.titulo, p.huella, p.n_archivos, p.n_pruebas, p.n_migraciones,
          JSON.stringify(p.depende), JSON.stringify(p.archivos)),
      );
    }
    const herramienta = this.db.prepare(
      `INSERT INTO herramientas (sistema, nombre, descripcion, nivel, categoria, modulo, agentes, parametros, huella)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const h of ficha.herramientas) {
      pasos.push(
        herramienta.bind(s, h.nombre, h.descripcion, h.nivel, h.categoria, h.modulo, h.agentes ? 1 : 0,
          JSON.stringify(h.parametros), h.huella),
      );
    }
    // De cada sistema se guardan las últimas 30 fichas: lo anterior ya no se consulta.
    pasos.push(this.db.prepare("DELETE FROM fichas WHERE sistema = ?1 AND id NOT IN (SELECT id FROM fichas WHERE sistema = ?1 ORDER BY id DESC LIMIT 30)").bind(s));
    for (const tanda of enTandas(ficha.commits, 20)) {
      pasos.push(
        this.db
          .prepare(`INSERT INTO commits_vistos (sistema, sha, fecha, visto) VALUES ${tanda.map(() => "(?, ?, ?, ?)").join(", ")} ON CONFLICT (sistema, sha) DO NOTHING`)
          .bind(...tanda.flatMap((c) => [s, c.sha, c.fecha, recibida])),
      );
    }
    // Los 5000 más recientes por sistema bastan para comprobar lo que se cita.
    pasos.push(this.db.prepare("DELETE FROM commits_vistos WHERE sistema = ?1 AND sha IN (SELECT sha FROM commits_vistos WHERE sistema = ?1 ORDER BY fecha DESC LIMIT -1 OFFSET 5000)").bind(s));
    await this.db.batch(pasos);
  }

  /** De los commits citados, los que Chatman conoce (de cualquier sistema). */
  async commitsCitados(refs: readonly string[]): Promise<Array<{ sistema: string; commit_sha: string; recibida: string }>> {
    const validos = [...new Set(refs.map((r) => r.toLowerCase()))].filter((r) => /^[0-9a-f]{7,40}$/.test(r));
    const hallados: Array<{ sistema: string; commit_sha: string; recibida: string }> = [];
    for (const tanda of enTandas(validos, 40)) {
      const { results } = await this.db
        .prepare(`SELECT sistema, sha AS commit_sha, visto AS recibida FROM commits_vistos WHERE ${tanda.map(() => "(sha >= ? AND sha < ?)").join(" OR ")} LIMIT 1000`)
        .bind(...tanda.flatMap((r) => [r, `${r}g`]))
        .all<{ sistema: string; commit_sha: string; recibida: string }>();
      hallados.push(...results);
    }
    return hallados;
  }

  /** ¿Alguna ficha tiene una pieza o herramienta con este nombre? Si no, las que se parecen. */
  async existePieza(nombre: string): Promise<{ existe: boolean; parecidas: string[]; hayFichas: boolean }> {
    const { results } = await this.db.prepare("SELECT DISTINCT lower(nombre) AS nombre FROM piezas UNION SELECT DISTINCT lower(nombre) FROM herramientas LIMIT 5000").all<{ nombre: string }>();
    const nombres = results.map((r) => r.nombre);
    if (nombres.includes(nombre)) return { existe: true, parecidas: [], hayFichas: true };
    const palabras = nombre.split(/[^a-z0-9]+/).filter((p) => p.length >= 4);
    const parecidas = nombres
      .map((n) => ({ n, puntos: palabras.filter((p) => n.includes(p)).length }))
      .filter((x) => x.puntos > 0)
      .sort((a, b) => b.puntos - a.puntos || a.n.length - b.n.length)
      .slice(0, 5)
      .map((x) => x.n);
    return { existe: false, parecidas, hayFichas: nombres.length > 0 };
  }

  async ultimasFichas(): Promise<UltimaFicha[]> {
    const { results } = await this.db
      .prepare(
        `SELECT f.sistema, f.commit_sha, f.commit_fecha, f.rama, f.recibida, f.n_modulos, f.n_componentes,
                f.n_herramientas, f.n_pruebas, f.quitados
           FROM fichas f JOIN (SELECT sistema, MAX(id) AS id FROM fichas GROUP BY sistema) u ON u.id = f.id`,
      )
      .all<UltimaFicha>();
    return results;
  }

  /** Los elementos de un tipo, sin la lista de archivos (para la matriz). */
  async elementos(tipo: TipoPieza | "herramienta"): Promise<Elemento[]> {
    if (tipo === "herramienta") {
      const { results } = await this.db
        .prepare("SELECT sistema, nombre, '' AS version, huella, descripcion AS texto, categoria FROM herramientas")
        .all<Elemento>();
      return results;
    }
    const { results } = await this.db
      .prepare("SELECT sistema, nombre, version, huella, titulo AS texto, '' AS categoria FROM piezas WHERE tipo = ?")
      .bind(tipo)
      .all<Elemento>();
    return results;
  }

  /**
   * En cuántos archivos se diferencia cada pieza entre los sistemas que la tienen: los que cambian o que a alguno le faltan, y de cuántos.
   * Lo cuenta la base: las listas de archivos de todas las piezas pesan cientos de miles de letras y no hace falta traerlas para esto.
   */
  async archivosDistintos(tipo: TipoPieza, sistemas: readonly string[]): Promise<Map<string, { distintos: number; total: number }>> {
    const { results } = await this.db
      .prepare(
        `WITH suyas AS (SELECT sistema, nombre, archivos FROM piezas WHERE tipo = ? AND sistema IN (SELECT value FROM json_each(?))),
              cuantos AS (SELECT nombre, COUNT(*) AS n FROM suyas GROUP BY nombre HAVING COUNT(*) > 1),
              rutas AS (SELECT s.nombre AS nombre, j.key AS ruta, COUNT(*) AS en, COUNT(DISTINCT j.value) AS formas
                          FROM suyas s JOIN cuantos c ON c.nombre = s.nombre JOIN json_each(s.archivos) j GROUP BY s.nombre, j.key)
         SELECT r.nombre AS nombre, COUNT(*) AS total, SUM(CASE WHEN r.en < c.n OR r.formas > 1 THEN 1 ELSE 0 END) AS distintos
           FROM rutas r JOIN cuantos c ON c.nombre = r.nombre GROUP BY r.nombre LIMIT 1000`,
      )
      .bind(tipo, JSON.stringify(sistemas))
      .all<{ nombre: string; total: number; distintos: number }>();
    return new Map(results.map((r) => [r.nombre, { distintos: Number(r.distintos), total: Number(r.total) }]));
  }

  async piezas(tipo: TipoPieza, nombres: readonly string[]): Promise<PiezaConArchivos[]> {
    // La base admite unos cien valores por consulta: una lista larga se pide en tandas.
    const results: Array<Record<string, unknown>> = [];
    for (const tanda of enTandas(nombres)) {
      const marcas = tanda.map(() => "?").join(", ");
      const parte = await this.db
        .prepare(
          `SELECT sistema, nombre, version, titulo, huella, n_archivos, n_pruebas, n_migraciones, depende, archivos
             FROM piezas WHERE tipo = ? AND nombre IN (${marcas})`,
        )
        .bind(tipo, ...tanda)
        .all<Record<string, unknown>>();
      results.push(...parte.results);
    }
    return results.map((r) => ({
      sistema: String(r.sistema),
      nombre: String(r.nombre),
      version: String(r.version),
      titulo: String(r.titulo),
      huella: String(r.huella),
      n_archivos: Number(r.n_archivos),
      n_pruebas: Number(r.n_pruebas),
      n_migraciones: Number(r.n_migraciones),
      depende: lista(r.depende),
      archivos: mapa(r.archivos),
    }));
  }

  async herramientas(nombres: readonly string[]): Promise<HerramientaGuardada[]> {
    const results: Array<Record<string, unknown>> = [];
    for (const tanda of enTandas(nombres)) {
      const parte = await this.db
        .prepare(
          `SELECT sistema, nombre, descripcion, nivel, categoria, modulo, agentes, parametros, huella
             FROM herramientas WHERE nombre IN (${tanda.map(() => "?").join(", ")})`,
        )
        .bind(...tanda)
        .all<Record<string, unknown>>();
      results.push(...parte.results);
    }
    return results.map((r) => ({
      sistema: String(r.sistema),
      nombre: String(r.nombre),
      descripcion: String(r.descripcion),
      nivel: String(r.nivel),
      categoria: String(r.categoria),
      modulo: String(r.modulo),
      agentes: Number(r.agentes) === 1,
      parametros: lista(r.parametros),
      huella: String(r.huella),
    }));
  }

  async alias(tipo: string): Promise<Map<string, string>> {
    const { results } = await this.db
      .prepare("SELECT nombre, canonico FROM alias WHERE tipo = ? LIMIT 5000")
      .bind(tipo)
      .all<{ nombre: string; canonico: string }>();
    return new Map(results.map((r) => [r.nombre, r.canonico]));
  }

  async noAplica(tipo: string): Promise<NoAplica[]> {
    const { results } = await this.db
      .prepare("SELECT nombre, sistema, motivo FROM no_aplica WHERE tipo = ? LIMIT 10000")
      .bind(tipo)
      .all<NoAplica>();
    return results;
  }

  async guardarSalud(salud: Salud): Promise<void> {
    await this.db
      .prepare(
        `INSERT INTO salud (sistema, cuando, estado, http, version, base_al_dia, humo, detalle)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (sistema) DO UPDATE SET cuando = excluded.cuando, estado = excluded.estado, http = excluded.http,
           version = excluded.version, base_al_dia = excluded.base_al_dia, humo = excluded.humo,
           detalle = excluded.detalle`,
      )
      .bind(salud.sistema, salud.cuando, salud.estado, salud.http, salud.version, salud.base_al_dia, salud.humo,
        salud.detalle)
      .run();
  }

  /**
   * Si la versión en vivo cambió respecto de la última anotada, anota un despliegue. Devuelve true si anotó.
   * Con condición: dos revisiones a la vez no lo anotan dos veces.
   */
  async anotarDespliegue(sistema: string, version: string, visto: string): Promise<boolean> {
    if (!/^[0-9a-f]{7,64}$/.test(version)) return false;
    const fila = await this.db
      .prepare(
        `INSERT INTO despliegues (sistema, version, visto)
           SELECT ?1, ?2, ?3 WHERE COALESCE((SELECT version FROM despliegues WHERE sistema = ?1 ORDER BY id DESC LIMIT 1), '') <> ?2
         RETURNING id`,
      )
      .bind(sistema, version, visto)
      .first();
    if (!fila) return false;
    await this.db.prepare("DELETE FROM despliegues WHERE sistema = ?1 AND id NOT IN (SELECT id FROM despliegues WHERE sistema = ?1 ORDER BY id DESC LIMIT 30)").bind(sistema).run();
    return true;
  }

  /** Los despliegues vistos, del más nuevo al más viejo. */
  async despliegues(limite = 200): Promise<Despliegue[]> {
    const { results } = await this.db.prepare("SELECT sistema, version, visto FROM despliegues ORDER BY id DESC LIMIT ?").bind(limite).all<Despliegue>();
    return results;
  }

  /** Las fichas recibidas (lo que fue llegando a main), de la más nueva a la más vieja. */
  async historialDeFichas(limite = 200): Promise<UltimaFicha[]> {
    const { results } = await this.db
      .prepare("SELECT sistema, commit_sha, commit_fecha, rama, recibida, n_modulos, n_componentes, n_herramientas, n_pruebas, quitados FROM fichas ORDER BY id DESC LIMIT ?")
      .bind(limite)
      .all<UltimaFicha>();
    return results;
  }

  async salud(): Promise<Salud[]> {
    const { results } = await this.db.prepare("SELECT * FROM salud").all<Salud>();
    return results;
  }

  async intentosDesde(origen: string, desde: string): Promise<number> {
    const fila = await this.db
      .prepare("SELECT COUNT(*) AS n FROM intentos WHERE origen = ? AND cuando >= ?")
      .bind(origen, desde)
      .first<{ n: number }>();
    return fila?.n ?? 0;
  }

  async anotarIntento(origen: string, cuando: string, borrarAntesDe: string): Promise<void> {
    await this.db.batch([
      this.db.prepare("DELETE FROM intentos WHERE cuando < ?").bind(borrarAntesDe),
      this.db.prepare("INSERT INTO intentos (origen, cuando) VALUES (?, ?)").bind(origen, cuando),
    ]);
  }

  /** Apunta cuánto tardaron unas respuestas (lo junta src/index.ts y lo manda de a varias, después de responder). */
  async anotarVelocidad(medidas: MedidaDeVelocidad[]): Promise<void> {
    if (!medidas.length) return;
    const poner = this.db.prepare("INSERT INTO medidas_de_velocidad (cuando, que, ms, viajes, recordadas, modo, lugar) VALUES (?, ?, ?, ?, ?, ?, ?)");
    await this.db.batch(medidas.slice(0, 40).map((m) => poner.bind(m.cuando, m.que.slice(0, 80), m.ms, m.viajes, m.recordadas, m.modo, m.lugar.slice(0, 12))));
  }

  /** La velocidad medida desde `desde`: por pantalla y por centro de datos, y de cuándo es la primera medida de ese rato. */
  async velocidad(desde: string): Promise<{ primera: string | null; por_pantalla: ResumenDeVelocidad[]; por_lugar: Array<{ lugar: string; veces: number; ms_medio: number }> }> {
    const [pantallas, lugares, primera] = await Promise.all([
      this.db.prepare("SELECT que, modo, COUNT(*) AS veces, CAST(AVG(ms) AS INTEGER) AS ms_medio, MAX(ms) AS ms_peor, ROUND(AVG(viajes), 1) AS viajes_medio, SUM(CASE WHEN recordadas = 0 THEN 1 ELSE 0 END) AS recien_despierto FROM medidas_de_velocidad WHERE cuando >= ? GROUP BY que, modo ORDER BY veces DESC LIMIT 80").bind(desde).all<ResumenDeVelocidad>(),
      this.db.prepare("SELECT lugar, COUNT(*) AS veces, CAST(AVG(ms) AS INTEGER) AS ms_medio FROM medidas_de_velocidad WHERE cuando >= ? GROUP BY lugar ORDER BY veces DESC LIMIT 12").bind(desde).all<{ lugar: string; veces: number; ms_medio: number }>(),
      this.db.prepare("SELECT MIN(cuando) AS cuando FROM medidas_de_velocidad WHERE cuando >= ? LIMIT 1").bind(desde).first<{ cuando: string | null }>(),
    ]);
    return { primera: primera?.cuando ?? null, por_pantalla: pantallas.results, por_lugar: lugares.results };
  }

  /** Las medidas viejas se van (se mira primero si hay alguna: no se escribe en vano). */
  async podarVelocidad(antes: string): Promise<void> {
    const vieja = await this.db.prepare("SELECT cuando FROM medidas_de_velocidad ORDER BY id LIMIT 1").first<{ cuando: string }>();
    if (vieja && vieja.cuando < antes) await this.db.prepare("DELETE FROM medidas_de_velocidad WHERE cuando < ?").bind(antes).run();
  }
}

export interface MedidaDeVelocidad {
  cuando: string;
  /** El método y la ruta, sin lo que va tras el «?» y con los números tapados. */
  que: string;
  ms: number;
  viajes: number;
  /** Cuánto tenía recordado el proceso al llegar: 0 es recién despierto. */
  recordadas: number;
  /** «memoria» (se respondió sin esperar a la base) o «base». */
  modo: string;
  lugar: string;
}

export interface ResumenDeVelocidad {
  que: string;
  modo: string;
  veces: number;
  ms_medio: number;
  ms_peor: number;
  viajes_medio: number;
  recien_despierto: number;
}
