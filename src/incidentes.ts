/**
 * Los incidentes que cada sistema ya tiene escritos en su documento de contexto (`docs/CONTEXTO_AGENTICO.md`).
 * Chatman no lee los archivos de los repositorios: cada sistema manda su documento partido por secciones (lo hace el mismo
 * script de la ficha). Aquí se limpia, se guarda y se cruza: lo que un sistema vivió y sus hermanas no tienen escrito
 * es justo lo que conviene que lean antes de tropezar con lo mismo.
 */
import { enTandas } from "./almacen";
import { limpiar } from "./limpiador";
import { mejorFrase } from "./memoria_red";
import { tituloLlano } from "./texto";

export const CONTEXTO_VERSION = 1;
export const MAX_INCIDENTES = 500;
export const MAX_TEXTO = 8000;
/** Cuántos se traen con su texto para escoger por el pedazo. Alcanza para 12 resultados aunque dos sistemas repitan los mismos. */
const CANDIDATOS = 24;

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
  /** La primera vez que llegó. Vacío: vino en el primer envío de ese sistema. */
  llego: string;
}

/** Un incidente junto con los sistemas que tienen escrito «el mismo». */
export interface IncidenteCruzado extends Incidente {
  tambien: string[];
}

/** Un incidente que contesta una pregunta: el pedazo que habla de eso y cuáles de las palabras buscadas trae juntas. */
export interface IncidenteParecido extends Incidente {
  pedazo: string;
  coinciden: string[];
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
    texto: String(f.texto ?? ""), cortado: Number(f.cortado) === 1, commit_sha: String(f.commit_sha), recibido: String(f.recibido), llego: String(f.llego ?? ""),
  };
}

const SIN_TEXTO = "id, sistema, clave, seccion, titulo, fecha, '' AS texto, cortado, commit_sha, recibido, llego";

/**
 * ¿Llegó a los clientes? Lo dice el apartado donde lo escribió su sistema («Incidentes de producción»). Es la única señal de gravedad que
 * mandan los documentos: aquí no se adivina otra. Tiene que decir lo mismo que el filtro `produccion` de `buscar`.
 */
export const enProduccion = (i: Pick<Incidente, "seccion">): boolean => /incidente.*producci/i.test(i.seccion);

/** El título sin su número ni su fecha: la fecha va aparte y el número es del documento de donde salió. */
export function tituloCorto(i: Pick<Incidente, "titulo" | "fecha">): string {
  let t = i.titulo.replace(/^\d{1,3}\.\s+/, "");
  if (i.fecha) {
    if (t.startsWith(i.fecha)) t = t.slice(i.fecha.length).replace(/^\s*[·:—-]\s*/, "");
    t = t.replace(` (${i.fecha})`, "").replace(`(${i.fecha}, `, "(");
  }
  return t.trim() || i.titulo;
}

export class Incidentes {
  constructor(private readonly db: D1Database, private readonly vigentes: () => readonly string[]) {}

  /** Reemplaza los incidentes de un sistema por los que acaba de mandar. Todo o nada. */
  async guardar(sistema: string, commit: string, lista: readonly NuevoIncidente[], ahora: Date): Promise<number> {
    const cuando = ahora.toISOString();
    // Cada envío los reemplaza todos: lo que ya estaba conserva el día en que llegó.
    const { results } = await this.db.prepare("SELECT clave, llego FROM incidentes WHERE sistema = ? LIMIT 5000").bind(sistema).all<{ clave: string; llego: string }>();
    const antes = new Map(results.map((r) => [r.clave, r.llego]));
    const pasos = [this.db.prepare("DELETE FROM incidentes WHERE sistema = ?").bind(sistema)];
    for (const i of lista) {
      pasos.push(
        this.db
          .prepare("INSERT INTO incidentes (sistema, clave, seccion, titulo, fecha, texto, cortado, llano, commit_sha, recibido, llego) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(sistema, claveDeIncidente(i.titulo) || tituloLlano(i.titulo).slice(0, 80), i.seccion, i.titulo, fechaDe(i.titulo), i.texto, i.cortado ? 1 : 0, tituloLlano(`${i.titulo} ${i.texto}`), commit, cuando, antes.size ? (antes.get(claveDeIncidente(i.titulo) || tituloLlano(i.titulo).slice(0, 80)) ?? cuando) : ""),
      );
    }
    // D1 admite tandas grandes, pero no infinitas: de cien en cien, dentro de una sola operación por tanda.
    for (let n = 0; n < pasos.length; n += 100) await this.db.batch(pasos.slice(n, n + 100));
    return lista.length;
  }

  /** Qué sistemas vigentes tienen escrita cada clave. Con pocas claves se pregunta por ellas; con muchas, se lee todo de una vez. */
  private async quienesTienen(claves: readonly string[] | null): Promise<Map<string, Set<string>>> {
    const vigentes = new Set(this.vigentes());
    const donde = new Map<string, Set<string>>();
    const sumar = (filas: ReadonlyArray<{ clave: string; sistema: string }>): void => {
      for (const r of filas) if (vigentes.has(r.sistema)) (donde.get(r.clave) ?? donde.set(r.clave, new Set()).get(r.clave)!).add(r.sistema);
    };
    if (claves && claves.length <= 160) {
      for (const tanda of enTandas(claves)) {
        sumar((await this.db.prepare(`SELECT DISTINCT clave, sistema FROM incidentes WHERE clave IN (${tanda.map(() => "?").join(",")}) LIMIT 5000`).bind(...tanda).all<{ clave: string; sistema: string }>()).results);
      }
    } else {
      sumar((await this.db.prepare("SELECT DISTINCT clave, sistema FROM incidentes LIMIT 30000").all<{ clave: string; sistema: string }>()).results);
    }
    return donde;
  }

  private async cruzar(lista: Incidente[]): Promise<IncidenteCruzado[]> {
    const donde = await this.quienesTienen([...new Set(lista.map((i) => i.clave))]);
    return lista.map((i) => ({ ...i, tambien: [...(donde.get(i.clave) ?? [])].filter((s) => s !== i.sistema).sort() }));
  }

  /**
   * Busca por palabras (todas deben estar) y por sistema. `soloDeUno` = los que tiene escritos un solo sistema: lo que
   * sus hermanas todavía no saben.
   */
  async buscar(f: { q?: string; sistema?: string; soloDeUno?: boolean; /** Solo los que un sistema puso entre sus incidentes de producción. */ produccion?: boolean; limite?: number; /** Lo que llegó después de esa fecha va primero. */ nuevosDesde?: string }): Promise<IncidenteCruzado[]> {
    const vigentes = this.vigentes().filter((s) => !f.sistema || s === f.sistema);
    const limite = Math.min(200, Math.max(1, Math.floor(f.limite ?? 60)));
    const palabras = [...new Set(tituloLlano(f.q ?? "").split(" ").filter((p) => p.length >= 3))].slice(0, 6);
    // Para saber cuáles son «de uno solo» hay que mirar todos los que cumplen, no solo los primeros.
    const porTanda = f.soloDeUno ? 3000 : limite;
    const hallados: Incidente[] = [];
    for (const tanda of enTandas(vigentes, 40)) {
      const { results } = await this.db
        .prepare(`SELECT ${SIN_TEXTO} FROM incidentes WHERE sistema IN (${tanda.map(() => "?").join(",")})${palabras.map(() => " AND instr(llano, ?) > 0").join("")}${f.produccion ? " AND seccion LIKE '%incidente%producci%'" : ""} ORDER BY llego > ? DESC, fecha DESC, id LIMIT ?`)
        .bind(...tanda, ...palabras, f.nuevosDesde ?? "9", porTanda)
        .all<Record<string, unknown>>();
      hallados.push(...results.map(aIncidente));
    }
    const nuevo = (i: Incidente): number => Number(i.llego > (f.nuevosDesde ?? "9"));
    hallados.sort((a, b) => nuevo(b) - nuevo(a) || (a.fecha === b.fecha ? a.id - b.id : a.fecha < b.fecha ? 1 : -1));
    if (!f.soloDeUno) return this.cruzar(hallados.slice(0, limite));
    return (await this.cruzar(hallados)).filter((i) => i.tambien.length === 0).slice(0, limite);
  }

  /**
   * Los incidentes que mejor contestan una pregunta (basta una palabra; `buscar` pide que estén todas: sirve para filtrar una lista).
   * No todas las palabras valen igual: la que sale en casi todos pesa casi nada y la del título cuenta doble. Y como un relato largo
   * trae de todo, entre los mejores manda el pedazo: gana el que tiene las palabras juntas, no regadas.
   * Trae el pedazo que contesta y qué palabras coincidieron, para que quien lee juzgue sin abrirlo.
   */
  async parecidos(raices: readonly string[], limite = 5, sistema = "", largoDelPedazo = 260): Promise<IncidenteParecido[]> {
    const palabras = raices.filter((p) => p.length >= 3).slice(0, 12);
    // El sistema se filtra aquí y no después: con el tope ya puesto, los de otro ocuparían los puestos y no saldría ninguno.
    const vigentes = this.vigentes().filter((s) => !sistema || s === sistema);
    if (!palabras.length || !vigentes.length) return [];
    const cada = (f: (n: number) => string, entre = ", "): string => palabras.map((_, n) => f(n)).join(entre);
    // «pN» = dónde empieza una palabra que comienza así (0 = no está). El texto llano empieza por el título.
    const consulta = (sistemas: number): string => `
      WITH h AS MATERIALIZED (SELECT id, fecha, length(titulo) AS largo, ${cada((n) => `instr(' ' || llano, ' ' || ?) AS p${n}`)} FROM incidentes WHERE sistema IN (${Array(sistemas).fill("?").join(",")})),
      c AS (SELECT COUNT(*) AS cuantos, ${cada((n) => `SUM(p${n} > 0) AS d${n}`)} FROM h),
      w AS (SELECT ${cada((n) => `(cuantos - d${n} + 0.5) / (d${n} + 0.1 * cuantos) AS w${n}`)} FROM c)
      SELECT i.*, ${cada((n) => `w.w${n}`)} FROM h CROSS JOIN w JOIN incidentes i ON i.id = h.id WHERE ${cada((n) => `h.p${n}`, " + ")} > 0
      ORDER BY ${cada((n) => `(h.p${n} > 0) * (1 + (h.p${n} > 0 AND h.p${n} <= h.largo)) * w.w${n}`, " + ")} DESC, h.fecha DESC, h.id LIMIT ?`;
    const hallados: Array<{ i: IncidenteParecido; puntos: number }> = [];
    for (const tanda of enTandas(vigentes)) {
      const { results } = await this.db.prepare(consulta(tanda.length)).bind(...palabras, ...tanda, CANDIDATOS).all<Record<string, unknown>>();
      for (const f of results) {
        const pesos = new Map(palabras.map((p, n) => [p, Number(f[`w${n}`])]));
        const i = aIncidente(f);
        const enTexto = mejorFrase(i.texto, palabras, largoDelPedazo, pesos);
        const enTitulo = mejorFrase(i.titulo, palabras, 240, pesos);
        hallados.push({ i: { ...i, pedazo: enTexto.texto || `${i.texto.slice(0, largoDelPedazo - 1).trim()}…`, coinciden: palabras.filter((p) => enTexto.halladas.includes(p) || enTitulo.halladas.includes(p)) }, puntos: enTexto.puntos + enTitulo.puntos });
      }
    }
    // El mismo incidente escrito por dos sistemas sale una vez.
    const vistos = new Set<string>();
    return hallados
      .sort((x, y) => y.puntos - x.puntos || (x.i.fecha === y.i.fecha ? x.i.id - y.i.id : x.i.fecha < y.i.fecha ? 1 : -1))
      .map((h) => h.i)
      .filter((i) => !vistos.has(i.clave) && !!vistos.add(i.clave))
      .slice(0, limite);
  }

  /** Los que nombran esta pieza con su nombre entero (no palabras sueltas): lo que se enseña antes de tocarla. */
  async dePieza(pieza: string, limite = 5): Promise<{ lista: IncidenteCruzado[]; hayMas: boolean }> {
    const frase = tituloLlano(pieza).trim();
    if (frase.length < 3) return { lista: [], hayMas: false };
    // En lo «llano» los guiones bajos son espacios: ahí «mod_x» y «mod_x_viejo» se confunden. Se decide con el texto tal cual.
    const exacta = new RegExp(`(?<![a-z0-9_])${frase.split(/\s+/).join("[_ .:/-]")}(?![a-z0-9_])`, "i");
    const hallados: Incidente[] = [];
    for (const tanda of enTandas(this.vigentes(), 40)) {
      const { results } = await this.db
        .prepare(`SELECT ${SIN_TEXTO}, texto AS cuerpo FROM incidentes WHERE sistema IN (${tanda.map(() => "?").join(",")}) AND instr(' ' || llano || ' ', ?) > 0 ORDER BY fecha DESC, id LIMIT 200`)
        .bind(...tanda, ` ${frase} `)
        .all<Record<string, unknown>>();
      hallados.push(...results.filter((r) => exacta.test(`${String(r.titulo)}\n${String(r.cuerpo)}`)).map(({ cuerpo: _cuerpo, ...r }) => aIncidente(r)));
    }
    // Primero los que la llevan en el título; el mismo incidente escrito en varios sistemas sale una sola vez.
    const enTitulo = (i: Incidente): number => (exacta.test(i.titulo) ? 0 : 1);
    hallados.sort((a, b) => enTitulo(a) - enTitulo(b) || (a.fecha === b.fecha ? a.id - b.id : a.fecha < b.fecha ? 1 : -1));
    const claves = new Set<string>();
    const unicos = hallados.filter((i) => !claves.has(i.clave) && claves.add(i.clave));
    return { lista: await this.cruzar(unicos.slice(0, limite)), hayMas: unicos.length > limite };
  }

  async uno(id: number): Promise<IncidenteCruzado | null> {
    const f = await this.db.prepare("SELECT * FROM incidentes WHERE id = ? LIMIT 1").bind(id).first<Record<string, unknown>>();
    if (!f || !this.vigentes().includes(String(f.sistema))) return null;
    return (await this.cruzar([aIncidente(f)]))[0];
  }

  /** Cuántos tiene cada sistema, cuándo los mandó y cuántos son solo suyos. */
  async cuentas(): Promise<Array<{ sistema: string; total: number; solo_suyos: number; recibido: string }>> {
    const vigentes = new Set(this.vigentes());
    const [{ results }, donde] = await Promise.all([
      this.db.prepare("SELECT sistema, COUNT(DISTINCT clave) AS total, MAX(recibido) AS recibido FROM incidentes GROUP BY sistema LIMIT 500").all<{ sistema: string; total: number; recibido: string }>(),
      this.quienesTienen(null),
    ]);
    const solos = new Map<string, number>();
    for (const sistemas of donde.values()) if (sistemas.size === 1) for (const s of sistemas) solos.set(s, (solos.get(s) ?? 0) + 1);
    return results.filter((r) => vigentes.has(r.sistema)).map((r) => ({ ...r, solo_suyos: solos.get(r.sistema) ?? 0 }));
  }
}
