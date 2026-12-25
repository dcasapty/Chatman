/**
 * La bitácora de cada repositorio: los cambios de su rama principal, sus propuestas (pull requests), sus issues y sus
 * despliegues. Se lee de la dirección pública de GitHub, una vez por hora y solo para leer: Chatman no puede cambiar nada ahí.
 * Si GitHub no contesta, se queda lo último que se leyó y se dice de cuándo es.
 */
import { diaDePanama } from "./chat";
import { enTandas } from "./almacen";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";
import { tituloLlano } from "./texto";

export const CLASES_DE_CAMBIO = ["commit", "propuesta", "issue", "despliegue"] as const;
export type ClaseDeCambio = (typeof CLASES_DE_CAMBIO)[number];
export interface CambioDeRepo {
  sistema: string;
  clase: ClaseDeCambio;
  /** El commit completo, o el número de la propuesta, el issue o el despliegue. */
  ref: string;
  titulo: string;
  /** Propuesta: abierta, borrador, unida, cerrada. Issue: abierto, cerrado. Despliegue: bien, fallo, en_curso; vacío = todavía no se preguntó. */
  estado: string;
  /** En un despliegue, qué commit salió; en una propuesta unida, el commit con que entró. */
  commit_ref: string;
  cuando: string;
  /** Cuándo lo supo Chatman (vacío: vino con la carga de lo viejo). */
  llego?: string;
  /** La cuenta de GitHub que firmó. Varios agentes usan la misma: no dice cuál de ellos fue. */
  autor: string;
  /** Commit: el número de la propuesta de la que salió, si su título lo dice. */
  propuesta: string;
  /** Commit: cuántos archivos tocó. -1 = todavía no se leyó; -2 = es una unión, y lo suyo ya está en los cambios que juntó. */
  archivos: number;
  /** Commit: cuándo salió a producción por primera vez, según GitHub. */
  en_vivo: string;
  /** Commit: cuándo se notó que ya no está en la rama principal. */
  fuera: string;
}
export type Leido = Pick<CambioDeRepo, "clase" | "ref" | "titulo" | "estado" | "commit_ref" | "cuando" | "autor" | "propuesta"> & { padres: string };
export const SIN_LEER = -1;
export const ES_UNION = -2;
const COLUMNAS = "c.sistema, c.clase, c.ref, c.titulo, c.estado, c.commit_ref, c.cuando, c.autor, c.propuesta, c.archivos, c.en_vivo, c.fuera, c.llego";

/** De «https://github.com/cuenta/nombre.git» a «cuenta/nombre». Vacío = sin repositorio. */
export function repoValido(crudo: string): string {
  const t = crudo.trim();
  if (!t) return "";
  const m = /^(?:https:\/\/(?:www\.)?github\.com\/)?([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/.exec(t);
  if (!m || m[2] === "." || m[2] === "..") throw new Rechazo("El repositorio se escribe con su enlace de GitHub. Ejemplo: https://github.com/cuenta/nombre");
  return `${m[1]}/${m[2]}`;
}

export const enlaceDe = (repo: string, c: Pick<CambioDeRepo, "clase" | "ref" | "commit_ref">): string =>
  `https://github.com/${repo}/${c.clase === "commit" ? `commit/${c.ref}` : c.clase === "despliegue" ? `commit/${c.commit_ref}` : `${c.clase === "issue" ? "issues" : "pull"}/${c.ref}`}`;

const titulo = (crudo: unknown): string => {
  const linea = String(crudo ?? "").split("\n")[0].trim();
  return limpiar(linea.length > 160 ? `${linea.slice(0, 159)}…` : linea).texto || "(sin título)";
};
const fecha = (crudo: unknown): string => {
  const t = Date.parse(String(crudo ?? ""));
  return Number.isNaN(t) ? "" : new Date(t).toISOString();
};

/** Cómo terminó un despliegue. GitHub pone «inactive» al que salió bien y ya fue reemplazado por otro. */
const comoTermino = (estado: string): string => (estado === "success" || estado === "inactive" ? "bien" : estado === "failure" || estado === "error" ? "fallo" : "en_curso");
/** Sin llave GitHub deja leer muy poco: se pregunta por unos cuantos cada hora. */
const MAX_ESTADOS_SIN_LLAVE = 4;

export class ErrorDeGithub extends Error {
  constructor(mensaje: string, readonly estado: number) {
    super(mensaje);
  }
}
export interface Pagina {
  dato: any;
  /** GitHub dice que hay otra página. */
  sigue: boolean;
}
export type Pedir = (ruta: string) => Promise<Pagina>;

/** Pide algo de un repositorio a GitHub. Lanza el motivo en palabras si no se pudo. */
export function lector(repo: string, traer: typeof fetch, token?: string): Pedir {
  return async (ruta) => {
    const r = await traer(`https://api.github.com/repos/${repo}${ruta && `/${ruta}`}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "chatman-repos", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(20000),
    });
    const falla = (mensaje: string): ErrorDeGithub => new ErrorDeGithub(mensaje, r.status);
    if (r.status === 401) throw falla("la LLAVE_GITHUB ya no sirve: hay que crear otra");
    if (r.status === 404) throw falla("GitHub no lo encuentra: o el enlace está mal, o es privado");
    if (r.status === 403 || r.status === 429) throw falla(token ? "GitHub pidió esperar: se intenta otra vez en la próxima hora" : "GitHub pidió esperar (sin llave deja leer poco): se arregla con el secreto LLAVE_GITHUB");
    if (!r.ok) throw falla(`GitHub contestó ${r.status}`);
    return { dato: await r.json(), sigue: /rel="next"/.test(r.headers.get("Link") ?? "") };
  };
}

const lista = (dato: unknown): Array<Record<string, any>> => {
  if (!Array.isArray(dato)) throw new Error("GitHub contestó algo que no se entiende");
  return dato;
};
const firma = (cuenta: unknown, nombre: unknown = ""): string => limpiar(String(cuenta || nombre || "").replace(/\s+/g, " ").trim().slice(0, 60)).texto;

/** De lo que contesta GitHub a lo que se guarda. Lo que no tiene forma se deja fuera. */
export const aLeido: Record<ClaseDeCambio, (dato: unknown) => Leido[]> = {
  commit: (dato) =>
    lista(dato)
      .filter((c) => /^[0-9a-f]{40}$/.test(String(c.sha)))
      .map((c): Leido => {
        const t = titulo(c.commit?.message);
        const padres = (Array.isArray(c.parents) ? c.parents : []).map((p: any) => String(p?.sha)).filter((x: string) => /^[0-9a-f]{40}$/.test(x)).slice(0, 8);
        return {
          clase: "commit", ref: String(c.sha), titulo: t, estado: "", commit_ref: "", cuando: fecha(c.commit?.committer?.date),
          autor: firma(c.author?.login, c.commit?.author?.name), propuesta: /\(#(\d{1,7})\)(?: \[skip ci\])?$|^Merge pull request #(\d{1,7})\b/.exec(t)?.slice(1).find(Boolean) ?? "", padres: padres.join(" "),
        };
      })
      .filter((c) => c.cuando),
  propuesta: (dato) =>
    lista(dato)
      .filter((p) => Number.isInteger(p.number))
      .map((p): Leido => ({
        clase: "propuesta", ref: String(p.number), titulo: titulo(p.title), estado: p.merged_at ? "unida" : p.state === "closed" ? "cerrada" : p.draft ? "borrador" : "abierta",
        commit_ref: p.merged_at && /^[0-9a-f]{40}$/.test(String(p.merge_commit_sha)) ? String(p.merge_commit_sha) : "", cuando: fecha(p.merged_at ?? p.closed_at ?? p.updated_at), autor: firma(p.user?.login), propuesta: "", padres: "",
      }))
      .filter((c) => c.cuando),
  // GitHub mete las propuestas también en la lista de issues: aquí solo los que son issues de verdad.
  issue: (dato) =>
    lista(dato)
      .filter((i) => Number.isInteger(i.number) && !i.pull_request)
      .map((i): Leido => ({ clase: "issue", ref: String(i.number), titulo: titulo(i.title), estado: i.state === "closed" ? "cerrado" : "abierto", commit_ref: "", cuando: fecha(i.closed_at ?? i.created_at), autor: firma(i.user?.login), propuesta: "", padres: "" }))
      .filter((c) => c.cuando),
  despliegue: (dato) =>
    lista(dato)
      .filter((d) => Number.isInteger(d.id) && /^[0-9a-f]{40}$/.test(String(d.sha)))
      .map((d): Leido => ({ clase: "despliegue", ref: String(d.id), titulo: titulo(d.environment), estado: "", commit_ref: String(d.sha), cuando: fecha(d.created_at), autor: firma(d.creator?.login), propuesta: "", padres: "" }))
      .filter((c) => c.cuando),
};

/** Cómo acabó un despliegue. Vacío = no contestó. «en_curso» también es el que nunca anotó un resultado. */
export async function resultadoDe(pedir: Pedir, id: string): Promise<string> {
  const [ultimo] = lista((await pedir(`deployments/${Number(id)}/statuses?per_page=1`)).dato);
  return comoTermino(String(ultimo?.state ?? ""));
}

const MAX_PAGINAS_DE_REPASO = 5;

/**
 * Trae lo último. Lanza un error con el motivo en palabras si no se pudo. `terminados` son los despliegues de los que ya
 * se sabe cómo acabaron: por esos no se vuelve a preguntar. `desde` es la lectura anterior: si pasó mucho rato, se sigue
 * pasando páginas hasta alcanzarla, para que ninguna propuesta se quede con un estado viejo.
 */
export async function traerRepo(repo: string, traer: typeof fetch, token?: string, terminados: ReadonlyMap<string, string> = new Map(), desde = ""): Promise<Leido[]> {
  const pedir = lector(repo, traer, token);
  const hastaAlcanzar = async (ruta: string, clase: ClaseDeCambio, campo: string): Promise<Leido[]> => {
    const todo: Leido[] = [];
    for (let n = 1; n <= MAX_PAGINAS_DE_REPASO; n++) {
      const { dato, sigue } = await pedir(n === 1 ? ruta : `${ruta}&page=${n}`);
      todo.push(...aLeido[clase](dato));
      const ultimo = lista(dato).at(-1);
      if (!sigue || !desde || !ultimo || fecha(ultimo[campo]) < desde) break;
    }
    return todo;
  };
  const [commits, propuestas, issues, salidas] = await Promise.all([
    pedir("commits?per_page=60").then((r) => aLeido.commit(r.dato)), hastaAlcanzar("pulls?state=all&sort=updated&direction=desc&per_page=40", "propuesta", "updated_at"),
    hastaAlcanzar("issues?state=all&sort=updated&direction=desc&per_page=60", "issue", "updated_at"), hastaAlcanzar("deployments?per_page=20", "despliegue", "created_at"),
  ]);
  const preguntar = salidas.filter((d) => !terminados.has(d.ref)).slice(0, token ? 20 : MAX_ESTADOS_SIN_LLAVE);
  const estados = new Map(terminados);
  await Promise.all(
    preguntar.map(async (d) => {
      // Si justo este no contesta, el resto de la bitácora entra igual y se pregunta en la próxima.
      const estado = await resultadoDe(pedir, d.ref).catch(() => "");
      if (estado) estados.set(d.ref, estado);
    }),
  );
  return [...commits, ...propuestas, ...issues, ...salidas.map((d) => ({ ...d, estado: estados.get(d.ref) ?? "" }))];
}

/** Lo que se busca en la bitácora. Las fechas van en hora universal: `desde` incluida, `hasta` no. */
export interface FiltroDeCambios {
  sistema?: string;
  clase?: ClaseDeCambio;
  estados?: readonly string[];
  q?: string;
  desde?: string;
  hasta?: string;
  /** Solo los commits que tocaron una de estas piezas o uno de estos archivos. */
  piezas?: readonly string[];
  rutas?: readonly string[];
  limite?: number;
  salto?: number;
}

/** Cuántos commits entraron en un día (calendario de Panamá) en un negocio. */
export interface MovimientoDelDia {
  sistema: string;
  dia: string;
  n: number;
}

export class Repos {
  constructor(private readonly db: D1Database) {}

  /** Las escrituras de un lote. Repetirlas no duplica nada. `llego`: cuándo se supo; vacío si viene con la carga de lo viejo, que no es novedad. */
  pasos(sistema: string, cambios: readonly Leido[], cuando: string, vuelta: number, llego = ""): D1PreparedStatement[] {
    const pasos: D1PreparedStatement[] = [];
    for (const tanda of enTandas(cambios, 7))
      pasos.push(
        this.db
          .prepare(
            `INSERT INTO cambios_de_repo (sistema, clase, ref, titulo, llano, estado, commit_ref, cuando, autor, propuesta, padres, vuelta, archivos, llego) VALUES ${tanda.map(() => "(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").join(", ")}
             ON CONFLICT (sistema, clase, ref) DO UPDATE SET titulo = excluded.titulo, llano = excluded.llano, commit_ref = excluded.commit_ref, cuando = excluded.cuando, autor = excluded.autor,
               propuesta = excluded.propuesta, padres = excluded.padres, vuelta = MAX(vuelta, excluded.vuelta), fuera = '',
               estado = CASE WHEN excluded.clase = 'despliegue' AND excluded.estado = '' THEN estado ELSE excluded.estado END,
               archivos = CASE WHEN excluded.archivos = ${ES_UNION} THEN ${ES_UNION} ELSE archivos END`,
          )
          .bind(...tanda.flatMap((c) => [sistema, c.clase, c.ref, c.titulo, tituloLlano(c.titulo), c.estado, c.commit_ref, c.cuando, c.autor, c.propuesta, c.padres, vuelta, c.padres.includes(" ") ? ES_UNION : SIN_LEER, llego])),
      );
    // Con esto, un commit que alguien cita como prueba se reconoce aunque el sistema no haya mandado su ficha.
    for (const tanda of enTandas(cambios.filter((c) => c.clase === "commit"), 20))
      pasos.push(
        this.db.prepare(`INSERT INTO commits_vistos (sistema, sha, fecha, visto) VALUES ${tanda.map(() => "(?, ?, ?, ?)").join(", ")} ON CONFLICT (sistema, sha) DO NOTHING`).bind(...tanda.flatMap((c) => [sistema, c.ref, c.cuando, cuando])),
      );
    return pasos;
  }

  /** Si mientras se leía cambiaron el enlace, lo leído ya no es de ese repositorio. */
  async sigueSiendo(sistema: string, repo: string): Promise<boolean> {
    return !!(await this.db.prepare("SELECT id FROM sistemas WHERE id = ? AND repo = ?").bind(sistema, repo).first());
  }

  async guardar(sistema: string, repo: string, cambios: readonly Leido[], cuando: string): Promise<void> {
    const carga = await this.db.prepare("SELECT vuelta FROM carga_de_repo WHERE sistema = ? AND clase = 'commit'").bind(sistema).first<{ vuelta: number }>();
    const pasos = this.pasos(sistema, cambios, cuando, carga?.vuelta ?? 1, carga ? cuando : "");
    const sigue = await this.db.prepare("UPDATE sistemas SET repo_leido = ?, repo_fallo = '' WHERE id = ? AND repo = ? RETURNING id").bind(cuando, sistema, repo).first();
    if (sigue && pasos.length) await this.db.batch(pasos);
  }

  async fallo(sistema: string, repo: string, motivo: string): Promise<void> {
    await this.db.prepare("UPDATE sistemas SET repo_fallo = ? WHERE id = ? AND repo = ?").bind(motivo.slice(0, 200), sistema, repo).run();
  }

  /** Los despliegues de los que ya se sabe cómo acabaron. */
  async terminados(sistema: string): Promise<Map<string, string>> {
    const { results } = await this.db.prepare("SELECT ref, estado FROM cambios_de_repo WHERE sistema = ? AND clase = 'despliegue' AND estado NOT IN ('en_curso', '') ORDER BY cuando DESC LIMIT 500").bind(sistema).all<{ ref: string; estado: string }>();
    return new Map(results.map((r) => [r.ref, r.estado]));
  }

  /**
   * Commits por negocio y por día desde ese día de Panamá (AAAA-MM-DD). Las uniones no cuentan: lo suyo ya está contado.
   * Se agrupa por hora y el día se saca aquí: con una función de fechas dentro, la base rápida no recordaría la consulta.
   */
  async porDia(desde: string): Promise<MovimientoDelDia[]> {
    const { results } = await this.db
      .prepare(
        `SELECT sistema, substr(cuando, 1, 13) AS hora, COUNT(*) AS n FROM cambios_de_repo
         WHERE clase = 'commit' AND fuera = '' AND archivos <> ${ES_UNION} AND cuando >= ? GROUP BY sistema, hora ORDER BY hora DESC LIMIT 5000`,
      )
      .bind(`${desde}T05:00:00Z`)
      .all<{ sistema: string; hora: string; n: number }>();
    const porDia = new Map<string, MovimientoDelDia>();
    for (const r of results) {
      const dia = diaDePanama(`${r.hora}:00:00Z`);
      const fila = porDia.get(`${r.sistema} ${dia}`) ?? { sistema: r.sistema, dia, n: 0 };
      fila.n += r.n;
      porDia.set(`${r.sistema} ${dia}`, fila);
    }
    return [...porDia.values()];
  }

  async cambios(f: FiltroDeCambios = {}): Promise<CambioDeRepo[]> {
    const donde: string[] = [];
    const v: Array<string | number> = [];
    if (f.sistema) (donde.push("c.sistema = ?"), v.push(f.sistema));
    if (f.clase) (donde.push("c.clase = ?"), v.push(f.clase));
    if (f.estados?.length) (donde.push(`c.estado IN (${f.estados.map(() => "?").join(",")})`), v.push(...f.estados));
    if (f.desde) (donde.push("c.cuando >= ?"), v.push(f.desde));
    if (f.hasta) (donde.push("c.cuando < ?"), v.push(f.hasta));
    for (const [columna, valores] of [["pieza", f.piezas], ["ruta", f.rutas]] as const) {
      if (!valores?.length) continue;
      donde.push(`c.clase = 'commit' AND (c.sistema, c.ref) IN (SELECT sistema, sha FROM archivos_de_cambio WHERE ${columna} IN (${valores.slice(0, 20).map(() => "?").join(",")}))`);
      v.push(...valores.slice(0, 20));
    }
    // Lo que se leyó antes de guardar el título llano se busca por el título tal cual.
    for (const palabra of (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) (donde.push("(instr(c.llano, ?) > 0 OR instr(lower(c.titulo), ?) > 0)"), v.push(tituloLlano(palabra) || palabra, palabra));
    const { results } = await this.db
      .prepare(`SELECT ${COLUMNAS} FROM cambios_de_repo c ${donde.length ? `WHERE ${donde.join(" AND ")}` : ""} ORDER BY c.cuando DESC, c.ref LIMIT ? OFFSET ?`)
      .bind(...v, Math.min(200, Math.max(1, f.limite ?? 40)), Math.max(0, f.salto ?? 0))
      .all<CambioDeRepo>();
    return results;
  }
}
