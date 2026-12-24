/**
 * Las ramas de cada repositorio: cuáles ya entraron a la principal, cuáles esperan, cuáles se quedaron quietas; y las
 * versiones estables que cada negocio apuntó. Se lee de GitHub y solo se lee: aquí nada une ni borra una rama.
 *
 * Contar cambios no alcanza para saber si una rama ya entró: al unir, GitHub suele juntar todos sus cambios en uno nuevo, y
 * la rama sigue pareciendo «adelante» para siempre. Por eso se le pregunta en qué propuesta unida va su último cambio.
 */
import { enTandas } from "./almacen";
import { limpiar } from "./limpiador";
import { aLeido, ErrorDeGithub, type Pagina, type Pedir } from "./repos";

export const ESTADOS_DE_RAMA = ["por_mirar", "espera", "siguio", "suelta", "cerrada", "unida", "estable"] as const;
export type EstadoDeRama = (typeof ESTADOS_DE_RAMA)[number];
/** Las que tienen trabajo que todavía no está en la principal. */
export const SIN_UNIR: readonly EstadoDeRama[] = ["espera", "siguio", "suelta"];

export interface Rama {
  sistema: string;
  nombre: string;
  sha: string;
  titulo: string;
  autor: string;
  cuando: string;
  estado: EstadoDeRama;
  propuesta: string;
  dentro: number;
  borrador: number;
  pruebas: "" | "bien" | "mal" | "corren";
  choca: number;
  /** Cuántos archivos cambia de verdad frente a la principal. -1 = no se ha contado. */
  archivos: number;
  /** 1 = todo lo que cambia son documentos. */
  notas: number;
}
export interface Estable {
  sistema: string;
  nombre: string;
  commit_ref: string;
  fecha: string;
  que_trae: string;
  propia: number;
}
/** Una versión que estuvo en producción, y hasta cuándo (vacío = es la de ahora). */
export interface Salida {
  commit: string;
  titulo: string;
  desde: string;
  hasta: string;
}
export interface RamasDe {
  sistema: string;
  /** Vacío = todavía no se ha leído. */
  principal: string;
  leido: string;
  ramas: Rama[];
  estables: Estable[];
}

/** Días sin moverse para decir que una rama con trabajo sin unir se quedó quieta. */
export const DIAS_QUIETA = 7;
export const quieta = (r: Rama, ahora: Date): boolean => SIN_UNIR.includes(r.estado) && !!r.cuando && ahora.getTime() - Date.parse(r.cuando) >= DIAS_QUIETA * 86400000;
/** Las abre un robot que pone al día piezas ajenas. */
export const esDeRobot = (nombre: string): boolean => /^(dependabot|renovate)\//.test(nombre);
const esEstable = (nombre: string): boolean => /(^|[/_-])(estable|stable)([/_-]|$)/i.test(nombre);

/** Cuántas ramas se miran por negocio en cada lectura: cada una son varias preguntas a GitHub. */
export const RAMAS_POR_LECTURA = { con: 40, sin: 2 };
const A_LA_VEZ = 6;
const MAX_PAGINAS = 10;
const LISTA_DE_ESTABLES = ".github/versiones_estables.json";
const SHA = /^[0-9a-f]{40}$/;

const lista = (dato: unknown): Array<Record<string, any>> => (Array.isArray(dato) ? dato : []);
const noEsta = (e: unknown): boolean => e instanceof ErrorDeGithub && (e.estado === 404 || e.estado === 422);
/** `null` si GitHub dice que eso no existe. Lo demás (que pida esperar, que falle) corta la lectura. */
const siEsta = async (p: Promise<Pagina>): Promise<Pagina | null> => p.catch((e) => (noEsta(e) ? null : Promise.reject(e)));

/** Cómo salieron las pruebas del último cambio de una rama. */
export function resumenDePruebas(dato: unknown): Rama["pruebas"] {
  const corridas = lista((dato as any)?.check_runs);
  if (corridas.some((c) => c.conclusion === "failure" || c.conclusion === "timed_out")) return "mal";
  if (corridas.some((c) => c.status !== "completed")) return "corren";
  return corridas.some((c) => c.conclusion === "success") ? "bien" : "";
}

/** Lee la lista que un negocio guarda en su repositorio. Lo que no trae un commit completo (un «PENDIENTE») no cuenta. */
export function leerEstables(contenido: string): Array<Omit<Estable, "sistema" | "propia">> {
  let dato: unknown;
  try {
    dato = JSON.parse(contenido);
  } catch {
    return [];
  }
  if (!dato || typeof dato !== "object" || Array.isArray(dato)) return [];
  return Object.entries(dato as Record<string, any>)
    .filter(([, v]) => SHA.test(String(v?.app_version)))
    .slice(0, 50)
    .map(([nombre, v]) => {
      const trae = limpiar(String(v.que_trae ?? "")).texto.trim();
      return { nombre: limpiar(nombre.slice(0, 60)).texto, commit_ref: String(v.app_version), fecha: /\d{4}-\d{2}-\d{2}/.exec(String(v.desde ?? ""))?.[0] ?? "", que_trae: trae.length > 800 ? `${trae.slice(0, 799)}…` : trae };
    });
}

export class Ramas {
  constructor(private readonly db: D1Database) {}

  /** Una lectura. Lo que se alcanzó a mirar se guarda aunque GitHub corte a la mitad: la próxima sigue desde ahí. */
  async leer(sistema: string, repo: string, pedir: Pedir, tope: number, ahora: Date): Promise<void> {
    const principal = String((await pedir("")).dato?.default_branch ?? "");
    const vistas: Array<{ nombre: string; sha: string }> = [];
    let enteras = false;
    for (let n = 1; n <= MAX_PAGINAS && !enteras; n++) {
      const { dato, sigue } = await pedir(`branches?per_page=100&page=${n}`);
      vistas.push(...lista(dato).filter((b) => typeof b.name === "string" && b.name.length <= 250 && SHA.test(String(b.commit?.sha))).map((b) => ({ nombre: b.name as string, sha: b.commit.sha as string })));
      enteras = !sigue;
    }
    const punta = vistas.find((b) => b.nombre === principal);
    if (!punta) return;
    // Si mientras se leía cambiaron el enlace, lo leído ya no es de este negocio.
    if (!(await this.db.prepare("SELECT id FROM sistemas WHERE id = ? AND repo = ?").bind(sistema, repo).first())) return;

    const antes = new Map((await this.ramasDe(sistema)).map((r) => [r.nombre, r]));
    const actuales = vistas.filter((b) => b !== punta);
    const hay = new Set(actuales.map((b) => b.nombre));
    const pasos: D1PreparedStatement[] = [];
    // Solo se quita lo que GitHub ya no trae, y solo si la lista llegó entera.
    if (enteras) for (const t of enTandas([...antes.keys()].filter((n) => !hay.has(n)))) pasos.push(this.db.prepare(`DELETE FROM ramas WHERE sistema = ? AND nombre IN (${t.map(() => "?").join(", ")})`).bind(sistema, ...t));
    const nuevas = actuales.filter((b) => !antes.has(b.nombre));
    for (const t of enTandas(nuevas, 25)) pasos.push(this.db.prepare(`INSERT OR IGNORE INTO ramas (sistema, nombre, sha) VALUES ${t.map(() => "(?, ?, ?)").join(", ")}`).bind(...t.flatMap((b) => [sistema, b.nombre, b.sha])));
    pasos.push(this.db.prepare("INSERT INTO ramas_leidas (sistema, principal, leido) VALUES (?, ?, ?) ON CONFLICT (sistema) DO UPDATE SET principal = excluded.principal, leido = excluded.leido").bind(sistema, principal, ahora.toISOString()));
    await this.db.batch(pasos);

    await this.leerEstables(sistema, principal, pedir);

    // Una ya unida no cambia mientras no le agreguen nada: no se vuelve a preguntar por ella. Las demás se turnan.
    const movidas = actuales.filter((b) => { const a = antes.get(b.nombre); return !a || a.sha !== b.sha || a.estado === "por_mirar"; });
    const vivas = actuales.filter((b) => !movidas.includes(b) && SIN_UNIR.includes(antes.get(b.nombre)!.estado));
    const corrida = vivas.length ? (Math.floor(ahora.getTime() / 3600000) * tope) % vivas.length : 0;
    const porMirar = [...movidas, ...vivas.slice(corrida), ...vivas.slice(0, corrida)].slice(0, tope);
    for (const tanda of enTandas(porMirar, A_LA_VEZ)) {
      const r = await Promise.allSettled(tanda.map((b) => this.mirar(sistema, repo, { nombre: principal, sha: punta.sha }, b, antes.get(b.nombre), pedir)));
      const cambiaron = r.flatMap((x) => (x.status === "fulfilled" && !igual(x.value, antes.get(x.value.nombre)) ? [x.value] : []));
      if (cambiaron.length) await this.db.batch(cambiaron.map((x) => this.guardar(x)));
      const corte = r.find((x): x is PromiseRejectedResult => x.status === "rejected");
      if (corte) throw corte.reason;
    }
  }

  private async mirar(sistema: string, repo: string, principal: { nombre: string; sha: string }, b: { nombre: string; sha: string }, antes: Rama | undefined, pedir: Pedir): Promise<Rama> {
    const r: Rama = { sistema, nombre: b.nombre, sha: b.sha, titulo: "", autor: "", cuando: "", estado: "suelta", propuesta: "", dentro: 0, borrador: 0, pruebas: "", choca: 0, archivos: -1, notas: 0 };
    if (antes?.sha === b.sha && antes.cuando) Object.assign(r, { titulo: antes.titulo, autor: antes.autor, cuando: antes.cuando });
    else {
      const [ultimo] = aLeido.commit((await pedir(`commits?sha=${b.sha}&per_page=1`)).dato);
      if (ultimo) Object.assign(r, { titulo: ultimo.titulo, autor: ultimo.autor, cuando: ultimo.cuando });
    }
    if (esEstable(b.nombre)) return { ...r, estado: "estable" };
    // La página 2 trae las cuentas sin la lista de archivos, que puede pesar muchísimo. Sin historia en común, GitHub dice que no existe.
    const cuenta = await siEsta(pedir(`compare/${principal.sha}...${b.sha}?per_page=1&page=2`));
    if (cuenta?.dato?.ahead_by === 0) return { ...r, estado: "unida" };

    const aPrincipal = (p: Record<string, any>): boolean => p.base?.ref === principal.nombre;
    const conEsto = lista((await siEsta(pedir(`commits/${b.sha}/pulls?per_page=50`)))?.dato).filter(aPrincipal);
    const llego = conEsto.find((p) => p.merged_at);
    if (llego) return { ...r, estado: "unida", propuesta: String(llego.number) };
    const suya = (p: Record<string, any>): boolean => p.head?.ref === b.nombre;
    let abierta = conEsto.find((p) => p.state === "open" && suya(p)) ?? conEsto.find((p) => p.state === "open");
    if (!abierta) {
      const propias = lista((await pedir(`pulls?state=all&head=${encodeURIComponent(`${repo.split("/")[0]}:${b.nombre}`)}&per_page=30`)).dato).filter((p) => aPrincipal(p) && suya(p));
      abierta = propias.find((p) => p.state === "open");
      const unida = propias.find((p) => p.merged_at);
      const cerrada = propias.find((p) => p.state === "closed" && !p.merged_at);
      if (!abierta && unida) Object.assign(r, { estado: "siguio", propuesta: String(unida.number) });
      else if (!abierta && cerrada) {
        r.propuesta = String(cerrada.number);
        if (cerrada.head?.sha === b.sha) return { ...r, estado: "cerrada" };
      }
    }
    if (abierta) {
      const [conTitulo] = aLeido.propuesta([abierta]);
      Object.assign(r, { estado: "espera", propuesta: String(abierta.number), dentro: suya(abierta) ? 0 : 1, borrador: abierta.draft ? 1 : 0 });
      if (!r.dentro && conTitulo) r.titulo = conTitulo.titulo;
      r.choca = (await siEsta(pedir(`pulls/${Number(abierta.number)}`)))?.dato?.mergeable_state === "dirty" ? 1 : 0;
    }
    else {
      // Seguir después de unirse suele ser solo ponerse al día con la principal: si no cambia ningún archivo, no hay nada que unir.
      if (antes?.sha === b.sha && antes.archivos >= 0) Object.assign(r, { archivos: antes.archivos, notas: antes.notas });
      else {
        const archivos = (await siEsta(pedir(`compare/${principal.sha}...${b.sha}?per_page=1`)))?.dato?.files;
        if (Array.isArray(archivos)) Object.assign(r, { archivos: archivos.length, notas: archivos.length && archivos.every((a) => /\.(md|txt)$/i.test(String(a?.filename))) ? 1 : 0 });
      }
      if (r.archivos === 0) return { ...r, estado: "unida" };
    }
    r.pruebas = resumenDePruebas((await siEsta(pedir(`commits/${b.sha}/check-runs?per_page=100`)))?.dato);
    return r;
  }

  private guardar(r: Rama): D1PreparedStatement {
    return this.db
      .prepare(
        `INSERT INTO ramas (sistema, nombre, sha, titulo, autor, cuando, estado, propuesta, dentro, borrador, pruebas, choca, archivos, notas) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (sistema, nombre) DO UPDATE SET sha = excluded.sha, titulo = excluded.titulo, autor = excluded.autor, cuando = excluded.cuando, estado = excluded.estado, propuesta = excluded.propuesta,
           dentro = excluded.dentro, borrador = excluded.borrador, pruebas = excluded.pruebas, choca = excluded.choca, archivos = excluded.archivos, notas = excluded.notas`,
      )
      .bind(r.sistema, r.nombre, r.sha, r.titulo, r.autor, r.cuando, r.estado, r.propuesta, r.dentro, r.borrador, r.pruebas, r.choca, r.archivos, r.notas);
  }

  /** La lista del repositorio y las etiquetas que se llaman «estable». Se comprueba que ese código sí esté en él. */
  private async leerEstables(sistema: string, principal: string, pedir: Pedir): Promise<void> {
    const archivo = await siEsta(pedir(`contents/${LISTA_DE_ESTABLES}?ref=${encodeURIComponent(principal)}`));
    const texto = typeof archivo?.dato?.content === "string" ? new TextDecoder().decode(Uint8Array.from(atob(archivo.dato.content.replace(/\s/g, "")), (c) => c.charCodeAt(0))) : "";
    const leidas = leerEstables(texto);
    for (const t of lista((await pedir("tags?per_page=100")).dato))
      if (esEstable(String(t.name)) && SHA.test(String(t.commit?.sha)) && !leidas.some((e) => e.nombre === t.name)) leidas.push({ nombre: limpiar(String(t.name).slice(0, 60)).texto, commit_ref: t.commit.sha, fecha: "", que_trae: "" });
    const { results: antes } = await this.db.prepare("SELECT * FROM estables WHERE sistema = ? ORDER BY nombre LIMIT 200").bind(sistema).all<Estable>();
    const ahora: Estable[] = [];
    for (const e of leidas.sort((a, b) => (a.nombre < b.nombre ? -1 : 1))) {
      const conocida = antes.find((x) => x.nombre === e.nombre && x.commit_ref === e.commit_ref);
      if (conocida) ahora.push({ sistema, ...e, fecha: e.fecha || conocida.fecha, propia: conocida.propia });
      else {
        const [commit] = aLeido.commit((await siEsta(pedir(`commits?sha=${e.commit_ref}&per_page=1`)))?.dato ?? []);
        ahora.push({ sistema, ...e, fecha: e.fecha || (commit?.cuando.slice(0, 10) ?? ""), propia: commit ? 1 : 0 });
      }
    }
    const llano = (l: readonly Estable[]): string => JSON.stringify(l.map((e) => [e.nombre, e.commit_ref, e.fecha, e.que_trae, e.propia]));
    if (llano(antes) === llano(ahora)) return;
    await this.db.batch([
      this.db.prepare("DELETE FROM estables WHERE sistema = ?").bind(sistema),
      ...ahora.map((e) => this.db.prepare("INSERT OR REPLACE INTO estables (sistema, nombre, commit_ref, fecha, que_trae, propia) VALUES (?, ?, ?, ?, ?, ?)").bind(sistema, e.nombre, e.commit_ref, e.fecha, e.que_trae, e.propia)),
    ]);
  }

  // ------------------------------------------------------------------ Preguntar

  private async ramasDe(sistema: string): Promise<Rama[]> {
    return (await this.db.prepare("SELECT * FROM ramas WHERE sistema = ? ORDER BY cuando DESC, nombre LIMIT 1000").bind(sistema).all<Rama>()).results;
  }

  /** Lo de cada negocio, en el orden en que se piden. */
  async de(sistemas: readonly string[]): Promise<RamasDe[]> {
    const [{ results: leidas }, { results: estables }, ...ramas] = await Promise.all([
      this.db.prepare("SELECT * FROM ramas_leidas LIMIT 200").all<{ sistema: string; principal: string; leido: string }>(),
      this.db.prepare("SELECT * FROM estables ORDER BY fecha DESC, nombre DESC LIMIT 1000").all<Estable>(),
      ...sistemas.map((s) => this.ramasDe(s)),
    ]);
    return sistemas.map((sistema, i) => {
      const l = leidas.find((x) => x.sistema === sistema);
      return { sistema, principal: l?.principal ?? "", leido: l?.leido ?? "", ramas: ramas[i], estables: estables.filter((e) => e.sistema === sistema) };
    });
  }

  /** Las últimas versiones que estuvieron en producción según GitHub, la de ahora primero. Volver a sacar la misma no cuenta como otra. */
  async salidas(sistema: string, cuantas = 6): Promise<Salida[]> {
    const { results } = await this.db
      .prepare(
        `SELECT d.commit_ref AS sha, d.cuando AS desde, COALESCE(c.titulo, '') AS titulo FROM cambios_de_repo d LEFT JOIN cambios_de_repo c ON c.sistema = d.sistema AND c.clase = 'commit' AND c.ref = d.commit_ref
         WHERE d.sistema = ? AND d.clase = 'despliegue' AND d.estado = 'bien' AND lower(d.titulo) LIKE 'prod%' ORDER BY d.cuando DESC LIMIT 100`,
      )
      .bind(sistema)
      .all<{ sha: string; desde: string; titulo: string }>();
    const todas: Salida[] = [];
    let siguiente = "";
    for (const r of results) {
      const ultima = todas.at(-1);
      if (ultima?.commit === r.sha) ultima.desde = r.desde;
      else todas.push({ commit: r.sha, titulo: r.titulo, desde: r.desde, hasta: siguiente });
      siguiente = r.desde;
    }
    return todas.slice(0, cuantas);
  }
}

const CAMPOS = ["sha", "titulo", "autor", "cuando", "estado", "propuesta", "dentro", "borrador", "pruebas", "choca", "archivos", "notas"] as const;
const igual = (a: Rama, b: Rama | undefined): boolean => !!b && CAMPOS.every((c) => a[c] === b[c]);

/** Las ramas de un negocio, repartidas en lo que hay que hacer con ellas. */
export function repartir(ramas: readonly Rama[], ahora: Date): { esperan: Rama[]; robot: Rama[]; sinUnir: Rama[]; quietas: Rama[]; unidas: Rama[]; cerradas: Rama[]; guardadas: Rama[]; porMirar: Rama[] } {
  const de = (...e: EstadoDeRama[]): Rama[] => ramas.filter((r) => e.includes(r.estado));
  const sueltas = de("siguio", "suelta");
  return {
    esperan: de("espera").filter((r) => !esDeRobot(r.nombre)), robot: de("espera").filter((r) => esDeRobot(r.nombre)), sinUnir: sueltas.filter((r) => !quieta(r, ahora)), quietas: sueltas.filter((r) => quieta(r, ahora)),
    unidas: de("unida"), cerradas: de("cerrada"), guardadas: de("estable"), porMirar: de("por_mirar"),
  };
}
