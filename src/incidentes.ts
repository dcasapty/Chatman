/**
 * Los incidentes que cada sistema ya tiene escritos en su documento de contexto (`docs/CONTEXTO_AGENTICO.md`).
 * Chatman no entra a los repositorios: cada sistema manda su documento partido por secciones (lo hace el mismo
 * script de la ficha). Aquí se limpia, se guarda y se cruza: lo que un sistema vivió y sus hermanas no tienen escrito
 * es justo lo que conviene que lean antes de tropezar con lo mismo.
 */
import { limpiar } from "./limpiador";
import { tituloLlano } from "./texto";

export const CONTEXTO_VERSION = 1;
export const MAX_INCIDENTES = 500;
export const MAX_TEXTO = 8000;

export class ContextoInvalido extends Error {}

export interface Incidente {
  id: number;
  sistema: string;
  clave: string;
  seccion: string;
  titulo: string;
  fecha: string;
  texto: string;
  cortado: boolean;
  commit_sha: string;
  recibido: string;
}

/** Un incidente junto con los sistemas que tienen escrito «el mismo». */
export interface IncidenteCruzado extends Incidente {
  tambien: string[];
}

export interface NuevoIncidente {
  seccion: string;
  titulo: string;
  texto: string;
  cortado: boolean;
}

/**
 * La clave de un título: sin el número de orden, sin fechas y sin el «(en Tal sistema)» con que una copia marca lo
 * heredado. Así el mismo incidente se reconoce aunque cada documento lo numere o lo feche distinto.
 */
export function claveDeIncidente(titulo: string): string {
  const sinMarcas = titulo
    .replace(/^\s*\d+\.\s*/, "")
    .replace(/\d{4}-\d{2}-\d{2}(\/\d{2})?/g, " ")
    .replace(/^\s*varias fechas/i, " ")
    .replace(/\(en [^)]{1,30}\)/gi, " ");
  return tituloLlano(sinMarcas).split(" ").filter(Boolean).slice(0, 12).join(" ");
}

export function fechaDe(titulo: string): string {
  return /\d{4}-\d{2}-\d{2}/.exec(titulo)?.[0] ?? "";
}

/** Valida lo que manda un sistema. Lo largo no se corta aquí en silencio: se rechaza, y dice qué hacer. */
export function leerContexto(dato: unknown): { sistema: string; commit: string; incidentes: NuevoIncidente[]; quitados: number } {
  if (typeof dato !== "object" || dato === null || Array.isArray(dato)) throw new ContextoInvalido("Se espera un objeto JSON.");
  const d = dato as Record<string, unknown>;
  if (d.contexto_version !== CONTEXTO_VERSION) throw new ContextoInvalido(`contexto_version debe ser ${CONTEXTO_VERSION}. Actualiza el script de la ficha.`);
  if (typeof d.sistema !== "string") throw new ContextoInvalido("Falta «sistema».");
  if (!Array.isArray(d.incidentes)) throw new ContextoInvalido("Falta la lista «incidentes».");
  if (d.incidentes.length > MAX_INCIDENTES) throw new ContextoInvalido(`Son ${d.incidentes.length} secciones y el tope es ${MAX_INCIDENTES}. Parte el documento o deja fuera los apartados que no son incidentes.`);
  const commit = typeof d.commit === "string" && /^[0-9a-f]{7,64}$/.test(d.commit) ? d.commit : "";
  let quitados = 0;
  const vistos = new Set<string>();
  const incidentes: NuevoIncidente[] = [];
  for (const crudo of d.incidentes) {
    if (typeof crudo !== "object" || crudo === null) throw new ContextoInvalido("Cada incidente es un objeto con «titulo» y «texto».");
    const i = crudo as Record<string, unknown>;
    if (typeof i.titulo !== "string" || typeof i.texto !== "string" || !i.titulo.trim() || !i.texto.trim()) throw new ContextoInvalido("Cada incidente lleva «titulo» y «texto», los dos con contenido.");
    if (i.texto.length > MAX_TEXTO) throw new ContextoInvalido(`El texto de «${i.titulo.slice(0, 60)}» pasa de ${MAX_TEXTO} letras. El script lo recorta y lo marca con «cortado»: úsalo en su versión actual.`);
    const titulo = limpiar(i.titulo.trim().slice(0, 240));
    const texto = limpiar(i.texto.trim());
    quitados += titulo.quitados + texto.quitados;
    const clave = claveDeIncidente(titulo.texto) || tituloLlano(titulo.texto).slice(0, 80);
    // Dos secciones con el mismo título en el mismo documento: se queda la primera.
    if (!clave || vistos.has(clave)) continue;
    vistos.add(clave);
    incidentes.push({ seccion: typeof i.seccion === "string" ? limpiar(i.seccion.trim().slice(0, 160)).texto : "", titulo: titulo.texto, texto: texto.texto, cortado: i.cortado === true });
  }
  return { sistema: d.sistema, commit, incidentes, quitados };
}

function aIncidente(f: Record<string, unknown>): Incidente {
  return {
    id: Number(f.id), sistema: String(f.sistema), clave: String(f.clave), seccion: String(f.seccion), titulo: String(f.titulo), fecha: String(f.fecha),
    texto: String(f.texto ?? ""), cortado: Number(f.cortado) === 1, commit_sha: String(f.commit_sha), recibido: String(f.recibido),
  };
}

const SIN_TEXTO = "id, sistema, clave, seccion, titulo, fecha, '' AS texto, cortado, commit_sha, recibido";

export class Incidentes {
  constructor(private readonly db: D1Database, private readonly vigentes: () => readonly string[]) {}

  /** Reemplaza los incidentes de un sistema por los que acaba de mandar. Todo o nada. */
  async guardar(sistema: string, commit: string, lista: readonly NuevoIncidente[], ahora: Date): Promise<number> {
    const cuando = ahora.toISOString();
    const pasos = [this.db.prepare("DELETE FROM incidentes WHERE sistema = ?").bind(sistema)];
    for (const i of lista) {
      pasos.push(
        this.db
          .prepare("INSERT INTO incidentes (sistema, clave, seccion, titulo, fecha, texto, cortado, llano, commit_sha, recibido) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(sistema, claveDeIncidente(i.titulo) || tituloLlano(i.titulo).slice(0, 80), i.seccion, i.titulo, fechaDe(i.titulo), i.texto, i.cortado ? 1 : 0, tituloLlano(`${i.titulo} ${i.texto}`), commit, cuando),
      );
    }
    // D1 admite tandas grandes, pero no infinitas: de cien en cien, dentro de una sola operación por tanda.
    for (let n = 0; n < pasos.length; n += 100) await this.db.batch(pasos.slice(n, n + 100));
    return lista.length;
  }

  private async cruzar(lista: Incidente[]): Promise<IncidenteCruzado[]> {
    const vigentes = new Set(this.vigentes());
    const claves = [...new Set(lista.map((i) => i.clave))];
    const donde = new Map<string, Set<string>>();
    for (let n = 0; n < claves.length; n += 80) {
      const tanda = claves.slice(n, n + 80);
      const { results } = await this.db.prepare(`SELECT clave, sistema FROM incidentes WHERE clave IN (${tanda.map(() => "?").join(",")}) LIMIT 2000`).bind(...tanda).all<{ clave: string; sistema: string }>();
      for (const r of results) if (vigentes.has(r.sistema)) (donde.get(r.clave) ?? donde.set(r.clave, new Set()).get(r.clave)!).add(r.sistema);
    }
    return lista.map((i) => ({ ...i, tambien: [...(donde.get(i.clave) ?? [])].filter((s) => s !== i.sistema).sort() }));
  }

  /**
   * Busca por palabras (todas deben estar) y por sistema. `soloDe` = los que tiene escritos un solo sistema: lo que
   * sus hermanas todavía no saben.
   */
  async buscar(f: { q?: string; sistema?: string; soloDeUno?: boolean; limite?: number }): Promise<IncidenteCruzado[]> {
    const vigentes = this.vigentes();
    if (!vigentes.length) return [];
    const donde = [`sistema IN (${vigentes.map(() => "?").join(",")})`];
    const valores: Array<string | number> = [...vigentes.slice(0, 60)];
    if (f.sistema) (donde.push("sistema = ?"), valores.push(f.sistema));
    for (const palabra of [...new Set(tituloLlano(f.q ?? "").split(" ").filter((p) => p.length >= 3))].slice(0, 6)) (donde.push("llano LIKE ?"), valores.push(`%${palabra}%`));
    if (f.soloDeUno) donde.push(`clave IN (SELECT clave FROM incidentes WHERE sistema IN (${vigentes.map(() => "?").join(",")}) GROUP BY clave HAVING COUNT(DISTINCT sistema) = 1)`), valores.push(...vigentes.slice(0, 60));
    const limite = Math.min(200, Math.max(1, Math.floor(f.limite ?? 60)));
    const { results } = await this.db.prepare(`SELECT ${SIN_TEXTO} FROM incidentes WHERE ${donde.join(" AND ")} ORDER BY fecha DESC, id LIMIT ?`).bind(...valores, limite).all<Record<string, unknown>>();
    return this.cruzar(results.map(aIncidente));
  }

  async uno(id: number): Promise<IncidenteCruzado | null> {
    const f = await this.db.prepare("SELECT * FROM incidentes WHERE id = ? LIMIT 1").bind(id).first<Record<string, unknown>>();
    if (!f || !this.vigentes().includes(String(f.sistema))) return null;
    return (await this.cruzar([aIncidente(f)]))[0];
  }

  /** Cuántos tiene cada sistema, cuándo los mandó y cuántos son solo suyos. */
  async cuentas(): Promise<Array<{ sistema: string; total: number; solo_suyos: number; recibido: string }>> {
    const vigentes = this.vigentes();
    if (!vigentes.length) return [];
    const marcas = vigentes.map(() => "?").join(",");
    const { results } = await this.db
      .prepare(
        `SELECT i.sistema, COUNT(*) AS total, MAX(i.recibido) AS recibido,
                SUM(CASE WHEN (SELECT COUNT(DISTINCT o.sistema) FROM incidentes o WHERE o.clave = i.clave AND o.sistema IN (${marcas})) = 1 THEN 1 ELSE 0 END) AS solo_suyos
           FROM incidentes i WHERE i.sistema IN (${marcas}) GROUP BY i.sistema LIMIT 60`,
      )
      .bind(...vigentes, ...vigentes)
      .all<{ sistema: string; total: number; solo_suyos: number; recibido: string }>();
    return results;
  }
}
