/**
 * La bitácora de cada repositorio: los cambios de su rama principal, sus propuestas (pull requests), sus issues y sus
 * despliegues. Se lee de la dirección pública de GitHub, una vez por hora y solo para leer: Chatman no puede cambiar nada ahí.
 * Si GitHub no contesta, se queda lo último que se leyó y se dice de cuándo es.
 */
import { enTandas } from "./almacen";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";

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
  /** Solo en despliegues: qué commit salió. */
  commit_ref: string;
  cuando: string;
}
type Leido = Omit<CambioDeRepo, "sistema">;

const POR_CLASE = 200;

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

/**
 * Trae lo último. Lanza un error con el motivo en palabras si no se pudo. `terminados` son los despliegues de los que ya
 * se sabe cómo acabaron: por esos no se vuelve a preguntar.
 */
export async function traerRepo(repo: string, traer: typeof fetch, token?: string, terminados: ReadonlyMap<string, string> = new Map()): Promise<Leido[]> {
  const pedir = async (ruta: string): Promise<Array<Record<string, any>>> => {
    const r = await traer(`https://api.github.com/repos/${repo}/${ruta}`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "chatman-repos", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(15000),
    });
    if (r.status === 401) throw new Error("la LLAVE_GITHUB ya no sirve: hay que crear otra");
    if (r.status === 404) throw new Error("GitHub no lo encuentra: o el enlace está mal, o es privado");
    if (r.status === 403 || r.status === 429) throw new Error(token ? "GitHub pidió esperar: se intenta otra vez en la próxima hora" : "GitHub pidió esperar (sin llave deja leer poco): se arregla con el secreto LLAVE_GITHUB");
    if (!r.ok) throw new Error(`GitHub contestó ${r.status}`);
    const dato: unknown = await r.json();
    if (!Array.isArray(dato)) throw new Error("GitHub contestó algo que no se entiende");
    return dato;
  };
  const [commits, propuestas, issues, salidas] = await Promise.all([
    pedir("commits?per_page=60"), pedir("pulls?state=all&sort=updated&direction=desc&per_page=40"),
    pedir("issues?state=all&sort=updated&direction=desc&per_page=60"), pedir("deployments?per_page=20"),
  ]);
  const preguntar = salidas.filter((d) => !terminados.has(String(d.id))).slice(0, token ? 20 : MAX_ESTADOS_SIN_LLAVE);
  const estados = new Map(terminados);
  await Promise.all(
    preguntar.map(async (d) => {
      // Si justo este no contesta, el resto de la bitácora entra igual y se pregunta en la próxima.
      const [ultimo] = await pedir(`deployments/${Number(d.id)}/statuses?per_page=1`).catch(() => []);
      if (ultimo) estados.set(String(d.id), comoTermino(String(ultimo.state)));
    }),
  );
  return [
    ...commits
      .filter((c) => /^[0-9a-f]{40}$/.test(String(c.sha)))
      .map((c): Leido => ({ clase: "commit", ref: String(c.sha), titulo: titulo(c.commit?.message), estado: "", commit_ref: "", cuando: fecha(c.commit?.committer?.date) })),
    ...propuestas
      .filter((p) => Number.isInteger(p.number))
      .map((p): Leido => ({ clase: "propuesta", ref: String(p.number), titulo: titulo(p.title), estado: p.merged_at ? "unida" : p.state === "closed" ? "cerrada" : p.draft ? "borrador" : "abierta", commit_ref: "", cuando: fecha(p.merged_at ?? p.closed_at ?? p.updated_at) })),
    // GitHub mete las propuestas también en la lista de issues: aquí solo los que son issues de verdad.
    ...issues
      .filter((i) => Number.isInteger(i.number) && !i.pull_request)
      .map((i): Leido => ({ clase: "issue", ref: String(i.number), titulo: titulo(i.title), estado: i.state === "closed" ? "cerrado" : "abierto", commit_ref: "", cuando: fecha(i.closed_at ?? i.created_at) })),
    ...salidas
      .filter((d) => Number.isInteger(d.id) && /^[0-9a-f]{40}$/.test(String(d.sha)))
      .map((d): Leido => ({ clase: "despliegue", ref: String(d.id), titulo: titulo(d.environment), estado: estados.get(String(d.id)) ?? "", commit_ref: String(d.sha), cuando: fecha(d.created_at) })),
  ].filter((c) => c.cuando);
}

export class Repos {
  constructor(private readonly db: D1Database) {}

  async guardar(sistema: string, repo: string, cambios: readonly Leido[], cuando: string): Promise<void> {
    const pasos: D1PreparedStatement[] = [];
    for (const tanda of enTandas(cambios, 14))
      pasos.push(
        this.db
          .prepare(
            `INSERT INTO cambios_de_repo (sistema, clase, ref, titulo, estado, commit_ref, cuando) VALUES ${tanda.map(() => "(?, ?, ?, ?, ?, ?, ?)").join(", ")}
             ON CONFLICT (sistema, clase, ref) DO UPDATE SET titulo = excluded.titulo, estado = excluded.estado, cuando = excluded.cuando`,
          )
          .bind(...tanda.flatMap((c) => [sistema, c.clase, c.ref, c.titulo, c.estado, c.commit_ref, c.cuando])),
      );
    // Con esto, un commit que alguien cita como prueba se reconoce aunque el sistema no haya mandado su ficha.
    for (const tanda of enTandas(cambios.filter((c) => c.clase === "commit"), 20))
      pasos.push(
        this.db.prepare(`INSERT INTO commits_vistos (sistema, sha, fecha, visto) VALUES ${tanda.map(() => "(?, ?, ?, ?)").join(", ")} ON CONFLICT (sistema, sha) DO NOTHING`).bind(...tanda.flatMap((c) => [sistema, c.ref, c.cuando, cuando])),
      );
    for (const clase of CLASES_DE_CAMBIO)
      pasos.push(this.db.prepare("DELETE FROM cambios_de_repo WHERE sistema = ?1 AND clase = ?2 AND ref IN (SELECT ref FROM cambios_de_repo WHERE sistema = ?1 AND clase = ?2 ORDER BY cuando DESC LIMIT -1 OFFSET ?3)").bind(sistema, clase, POR_CLASE));
    // Si mientras se leía cambiaron el enlace, esto ya no es de ese repositorio.
    const sigue = await this.db.prepare("UPDATE sistemas SET repo_leido = ?, repo_fallo = '' WHERE id = ? AND repo = ? RETURNING id").bind(cuando, sistema, repo).first();
    if (sigue) await this.db.batch(pasos);
  }

  async fallo(sistema: string, repo: string, motivo: string): Promise<void> {
    await this.db.prepare("UPDATE sistemas SET repo_fallo = ? WHERE id = ? AND repo = ?").bind(motivo.slice(0, 200), sistema, repo).run();
  }

  /** Los despliegues de los que ya se sabe cómo acabaron. */
  async terminados(sistema: string): Promise<Map<string, string>> {
    const { results } = await this.db.prepare("SELECT ref, estado FROM cambios_de_repo WHERE sistema = ? AND clase = 'despliegue' AND estado NOT IN ('en_curso', '') LIMIT 500").bind(sistema).all<{ ref: string; estado: string }>();
    return new Map(results.map((r) => [r.ref, r.estado]));
  }

  async cambios(f: { sistema?: string; clase?: ClaseDeCambio; estados?: readonly string[]; q?: string; limite?: number } = {}): Promise<CambioDeRepo[]> {
    const donde: string[] = [];
    const v: Array<string | number> = [];
    if (f.sistema) (donde.push("sistema = ?"), v.push(f.sistema));
    if (f.clase) (donde.push("clase = ?"), v.push(f.clase));
    if (f.estados?.length) (donde.push(`estado IN (${f.estados.map(() => "?").join(",")})`), v.push(...f.estados));
    for (const palabra of (f.q ?? "").toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)) (donde.push("instr(lower(titulo), ?) > 0"), v.push(palabra));
    const { results } = await this.db
      .prepare(`SELECT * FROM cambios_de_repo ${donde.length ? `WHERE ${donde.join(" AND ")}` : ""} ORDER BY cuando DESC LIMIT ?`)
      .bind(...v, Math.min(200, Math.max(1, f.limite ?? 40)))
      .all<CambioDeRepo>();
    return results;
  }
}
