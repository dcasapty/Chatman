/**
 * Las ramas de cada repositorio: cuáles ya entraron a la principal, cuáles esperan, cuáles se quedaron quietas; y las
 * versiones estables que cada negocio apuntó. Se lee de GitHub y solo se lee: aquí nada une ni borra una rama.
 *
 * Contar cambios no alcanza para saber si una rama ya entró: al unir, GitHub suele juntar todos sus cambios en uno nuevo, y
 * la rama sigue pareciendo «adelante» para siempre. Por eso se le pregunta en qué propuesta unida va su último cambio.
 */
import { enTandas } from "./almacen";
import { Rechazo } from "./chat";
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
  /** Los nombres de las pruebas que fallan, como los pone GitHub («» = ninguna, o no se sabe). */
  falla: string;
  choca: number;
  /** Cuántos archivos cambia de verdad frente a la principal. -1 = no se ha contado. */
  archivos: number;
  /** 1 = todo lo que cambia son documentos. */
  notas: number;
  /** 1 = su contenido ya está en la principal: cada archivo que cambia está hoy igual en la punta de la principal. No hay trabajo pendiente. */
  ya_entro: number;
  /** El agente de Chatman que la lleva («» = nadie). No es `autor`, que es la cuenta de GitHub que firmó el último cambio. */
  responsable: string;
  /** Cómo se supo: «dicho» (lo declaró con llevar_rama), «chat» (habló de ella) o «suelta» (la dejó). */
  responsable_por: "" | "dicho" | "chat" | "suelta";
  responsable_desde: string;
  /** A quién relevó o, si está suelta, quién la dejó. */
  responsable_antes: string;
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
/** GitHub da como mucho 300 archivos en una comparación: con esa cuenta la lista puede venir incompleta. */
const MAX_ARCHIVOS_DE_GITHUB = 300;
/** Cada archivo de un commit con la huella de su contenido. `null`: GitHub no lo dio entero (un repositorio enorme) o no existe. */
async function arbolDe(sha: string, pedir: Pedir): Promise<Map<string, string> | null> {
  const dato = (await siEsta(pedir(`git/trees/${sha}?recursive=1`)))?.dato;
  if (!dato || dato.truncated || !Array.isArray(dato.tree)) return null;
  return new Map(dato.tree.filter((x: any) => x?.type === "blob" && typeof x.path === "string" && typeof x.sha === "string").map((x: any) => [x.path as string, x.sha as string]));
}
const siEsta = async (p: Promise<Pagina>): Promise<Pagina | null> => p.catch((e) => (noEsta(e) ? null : Promise.reject(e)));

/** Cómo salieron las pruebas del último cambio de una rama. */
export function resumenDePruebas(dato: unknown): Rama["pruebas"] {
  const corridas = lista((dato as any)?.check_runs);
  if (corridas.some((c) => c.conclusion === "failure" || c.conclusion === "timed_out")) return "mal";
  if (corridas.some((c) => c.status !== "completed")) return "corren";
  return corridas.some((c) => c.conclusion === "success") ? "bien" : "";
}

/** Cuáles pruebas fallaron, por su nombre en GitHub. Nada se corta en silencio: si no caben todas, dice cuántas más son. */
export const MAX_FALLAS = 5;
export function fallasDePruebas(dato: unknown): string {
  const nombres = [...new Set(lista((dato as any)?.check_runs).filter((c) => c.conclusion === "failure" || c.conclusion === "timed_out").map((c) => limpiar(String(c.name ?? "").slice(0, 60)).texto.replace(/[\s,]+/g, " ").trim()).filter(Boolean))];
  return nombres.length > MAX_FALLAS ? `${nombres.slice(0, MAX_FALLAS).join(", ")} y ${nombres.length - MAX_FALLAS} más` : nombres.join(", ");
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
    // Los archivos de la punta de la principal, para comprobar el contenido de cada rama. Se piden una vez por lectura, y solo si hacen falta.
    let pedido: Promise<Map<string, string> | null> | undefined;
    const arbol = (): Promise<Map<string, string> | null> => (pedido ??= arbolDe(punta.sha, pedir));
    let corte: PromiseRejectedResult | undefined;
    for (const tanda of enTandas(porMirar, A_LA_VEZ)) {
      const r = await Promise.allSettled(tanda.map((b) => this.mirar(sistema, repo, { nombre: principal, sha: punta.sha }, b, antes.get(b.nombre), pedir, arbol)));
      const cambiaron = r.flatMap((x) => (x.status === "fulfilled" && !igual(x.value, antes.get(x.value.nombre)) ? [x.value] : []));
      if (cambiaron.length) await this.db.batch(cambiaron.map((x) => this.guardar(x)));
      corte = r.find((x): x is PromiseRejectedResult => x.status === "rejected");
      if (corte) break;
    }
    // Aunque GitHub haya cortado: quién lleva cada una sale del chat, no de GitHub.
    await this.deducirResponsables(sistema);
    if (corte) throw corte.reason;
  }

  // ------------------------------------------------------------------ Quién la lleva

  /**
   * A la rama que nadie declaró se le pone quien habló de ella en el chat: citó un commit suyo, escribió su nombre o el número de
   * su pull request. Gana lo más reciente. Se hace aquí, una vez por hora, y no en cada visita: mirar la pantalla no cuesta nada.
   * Nunca pisa lo que un agente declaró con `llevar_rama`, y si ya no encuentra a nadie deja lo que había.
   */
  async deducirResponsables(sistema: string): Promise<void> {
    const ramas = (await this.ramasDe(sistema)).filter((r) => r.responsable_por !== "dicho" && !esDeRobot(r.nombre));
    if (!ramas.length) return;
    const { results: mensajes } = await this.db
      .prepare(
        `SELECT m.autor, m.texto, m.commit_ref FROM mensajes m JOIN hilos h ON h.id = m.hilo
         WHERE m.clase = 'mensaje' AND m.autor_oficio IN ('programa', 'opera') AND (m.autor_sistema = ? OR h.para = ?) ORDER BY m.id DESC LIMIT ${MENSAJES_PARA_DEDUCIR}`,
      )
      .bind(sistema, sistema)
      .all<{ autor: string; texto: string; commit_ref: string }>();
    if (!mensajes.length) return;
    const leidos = mensajes.map((m) => ({ autor: m.autor, texto: m.texto, commit: m.commit_ref.toLowerCase(), propuestas: new Set([...m.texto.matchAll(CITA_DE_PROPUESTA)].map((x) => x[1])) }));
    const pasos: D1PreparedStatement[] = [];
    for (const r of ramas) {
      // En una que nadie tiene declarada, «antes» es quien la soltó: a ese no se le vuelve a poner sola.
      const solta = r.responsable_antes;
      const quien = leidos.find((m) => m.autor !== solta && ((m.commit.length >= 7 && r.sha.startsWith(m.commit)) || (!!r.propuesta && !r.dentro && m.propuestas.has(r.propuesta)) || nombra(m.texto, r.nombre)))?.autor;
      if (!quien || (quien === r.responsable && r.responsable_por === "chat")) continue;
      pasos.push(this.db.prepare("UPDATE ramas SET responsable = ?, responsable_por = 'chat', responsable_desde = '' WHERE sistema = ? AND nombre = ? AND responsable_por <> 'dicho'").bind(quien, sistema, r.nombre));
    }
    for (const t of enTandas(pasos, 50)) await this.db.batch(t);
  }

  /**
   * «Esta la llevo yo», o «la dejo». Si otro la tenía declarada, gana el último que lo dice y queda anotado a quién relevó.
   * Una rama recién creada que Chatman todavía no leyó se apunta igual: la próxima lectura la completa, o la quita si no existe.
   */
  async llevar(quien: { nombre: string }, sistema: string, rama: string, soltar: boolean, ahora: Date): Promise<{ rama: Rama; relevo: string; yaEra: boolean; nueva: boolean }> {
    const nombre = rama.trim();
    if (!nombre) throw new Rechazo("Falta «rama»: su nombre tal cual está en GitHub. Los nombres salen en ver_ramas.");
    const leer = (): Promise<Rama | null> => this.db.prepare("SELECT * FROM ramas WHERE sistema = ? AND nombre = ?").bind(sistema, nombre).first<Rama>();
    for (let intento = 0; intento < 3; intento++) {
      const r = await leer();
      if (soltar) {
        if (!r || r.responsable !== quien.nombre || r.responsable_por === "suelta") throw new Rechazo(r?.responsable && r.responsable_por !== "suelta" ? `Esa rama no la llevas tú: la lleva ${r.responsable}. No hay nada que soltar.` : "Esa rama no la llevas tú: no hay nada que soltar. Mira quién lleva cada una en ver_ramas.");
        const e = await this.db.prepare("UPDATE ramas SET responsable = '', responsable_por = 'suelta', responsable_desde = ?, responsable_antes = ? WHERE sistema = ? AND nombre = ? AND responsable = ? AND responsable_por = ?").bind(ahora.toISOString(), quien.nombre, sistema, nombre, r.responsable, r.responsable_por).run();
        if (e.meta.changes) return { rama: (await leer())!, relevo: "", yaEra: false, nueva: false };
        continue;
      }
      if (!r) {
        const principal = await this.db.prepare("SELECT principal FROM ramas_leidas WHERE sistema = ?").bind(sistema).first<{ principal: string }>();
        if (principal?.principal === nombre) throw new Rechazo("Esa es la rama principal: no la lleva nadie, es de todos. Declara la rama donde trabajas.");
        if (nombre.length > 250 || !NOMBRE_DE_RAMA.test(nombre) || limpiar(nombre).texto !== nombre) throw new Rechazo("Ese no parece el nombre de una rama. Escríbelo tal cual está en GitHub (ejemplo: tarea/arreglo-del-arranque); los que Chatman conoce salen en ver_ramas.");
        const sinLeer = await this.db.prepare("SELECT COUNT(*) AS n FROM ramas WHERE sistema = ? AND sha = ''").bind(sistema).first<{ n: number }>();
        if ((sinLeer?.n ?? 0) >= MAX_SIN_LEER) throw new Rechazo(`Ya hay ${MAX_SIN_LEER} ramas apuntadas que Chatman todavía no ha visto en GitHub. Espera a la próxima lectura (es cada hora) y vuelve a declararla.`);
        const e = await this.db.prepare("INSERT OR IGNORE INTO ramas (sistema, nombre, sha, responsable, responsable_por, responsable_desde) VALUES (?, ?, '', ?, 'dicho', ?)").bind(sistema, nombre, quien.nombre, ahora.toISOString()).run();
        if (e.meta.changes) return { rama: (await leer())!, relevo: "", yaEra: false, nueva: true };
        continue;
      }
      if (r.responsable === quien.nombre && r.responsable_por === "dicho") return { rama: r, relevo: "", yaEra: true, nueva: false };
      // Solo se anota un relevo cuando el otro también lo había declarado: a quien se le puso por el chat no se le quita nada.
      const relevo = r.responsable_por === "dicho" && r.responsable !== quien.nombre ? r.responsable : "";
      const e = await this.db
        .prepare("UPDATE ramas SET responsable = ?, responsable_por = 'dicho', responsable_desde = ?, responsable_antes = ? WHERE sistema = ? AND nombre = ? AND responsable = ? AND responsable_por = ?")
        .bind(quien.nombre, ahora.toISOString(), relevo, sistema, nombre, r.responsable, r.responsable_por)
        .run();
      if (e.meta.changes) return { rama: (await leer())!, relevo, yaEra: false, nueva: false };
    }
    throw new Rechazo("Otro agente la estaba cambiando en este mismo momento. Mira cómo quedó con ver_ramas y, si hace falta, vuelve a llamar.");
  }

  private async mirar(sistema: string, repo: string, principal: { nombre: string; sha: string }, b: { nombre: string; sha: string }, antes: Rama | undefined, pedir: Pedir, arbol: () => Promise<Map<string, string> | null> = async () => null): Promise<Rama> {
    const r: Rama = { sistema, nombre: b.nombre, sha: b.sha, titulo: "", autor: "", cuando: "", estado: "suelta", propuesta: "", dentro: 0, borrador: 0, pruebas: "", falla: "", choca: 0, archivos: -1, notas: 0, ya_entro: 0, ...deQuien(antes) };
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
    // Qué archivos cambia frente a la base común. Se pregunta cada vez: la principal se mueve, y lo que ayer faltaba hoy pudo entrar.
    const archivos = (await siEsta(pedir(`compare/${principal.sha}...${b.sha}?per_page=1`)))?.dato?.files;
    if (Array.isArray(archivos)) {
      Object.assign(r, { archivos: archivos.length, notas: archivos.length && archivos.every((a) => /\.(md|txt)$/i.test(String(a?.filename))) ? 1 : 0 });
      // Seguir después de unirse suele ser solo ponerse al día con la principal: si no cambia ningún archivo, no hay nada que unir.
      if (!abierta && r.archivos === 0) return { ...r, estado: "unida" };
      // Contar cambios no dice si el trabajo ya entró por otro camino (otro pull request, un cambio directo): se compara el
      // CONTENIDO. Si cada archivo que toca está hoy igual en la punta de la principal, no le queda nada por entrar.
      if (archivos.length > 0 && archivos.length < MAX_ARCHIVOS_DE_GITHUB) {
        const enPrincipal = await arbol();
        const igual = (a: Record<string, any>): boolean =>
          typeof a?.filename === "string" && (a.status === "removed" ? !enPrincipal!.has(a.filename) : typeof a.sha === "string" && enPrincipal!.get(a.filename) === a.sha && (a.status !== "renamed" || !enPrincipal!.has(String(a.previous_filename))));
        if (enPrincipal && archivos.every(igual)) {
          r.ya_entro = 1;
          // Sin pull request abierto no queda nada que hacer con ella: es una rama ya unida. Con uno abierto, falta cerrarlo.
          if (!abierta) return { ...r, estado: "unida" };
        }
      }
    }
    const corridas = (await siEsta(pedir(`commits/${b.sha}/check-runs?per_page=100`)))?.dato;
    r.pruebas = resumenDePruebas(corridas);
    if (r.pruebas === "mal") r.falla = fallasDePruebas(corridas);
    return r;
  }

  private guardar(r: Rama): D1PreparedStatement {
    return this.db
      .prepare(
        `INSERT INTO ramas (sistema, nombre, sha, titulo, autor, cuando, estado, propuesta, dentro, borrador, pruebas, falla, choca, archivos, notas, ya_entro) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (sistema, nombre) DO UPDATE SET sha = excluded.sha, titulo = excluded.titulo, autor = excluded.autor, cuando = excluded.cuando, estado = excluded.estado, propuesta = excluded.propuesta,
           dentro = excluded.dentro, borrador = excluded.borrador, pruebas = excluded.pruebas, falla = excluded.falla, choca = excluded.choca, archivos = excluded.archivos, notas = excluded.notas, ya_entro = excluded.ya_entro`,
      )
      .bind(r.sistema, r.nombre, r.sha, r.titulo, r.autor, r.cuando, r.estado, r.propuesta, r.dentro, r.borrador, r.pruebas, r.falla, r.choca, r.archivos, r.notas, r.ya_entro);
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

/** Lo de quién la lleva no sale de GitHub: una lectura lo deja como estaba. */
const deQuien = (r: Rama | undefined): Pick<Rama, "responsable" | "responsable_por" | "responsable_desde" | "responsable_antes"> => ({ responsable: r?.responsable ?? "", responsable_por: r?.responsable_por ?? "", responsable_desde: r?.responsable_desde ?? "", responsable_antes: r?.responsable_antes ?? "" });
/** Los últimos mensajes de un negocio que se miran para saber quién habló de cada rama. */
const MENSAJES_PARA_DEDUCIR = 500;
/** Cuántas ramas se pueden apuntar antes de que Chatman las vea en GitHub. */
export const MAX_SIN_LEER = 20;
const NOMBRE_DE_RAMA = /^[\w.][\w./@+-]*$/;
/** «pull request 12», «PR #12», «…/pull/12». Un «#12» suelto no cuenta: en el chat ese es un tema. */
const CITA_DE_PROPUESTA = /(?:pull\s*request|\bpr|\/pull\/)\s*(?:n[úu]mero\s*)?#?\s*(\d{1,6})(?!\d)/gi;
const PARTE_DE_NOMBRE = /[\w./@+-]/;
/** Si el texto trae el nombre de la rama entero (no como pedazo de otro más largo). Los muy cortos no cuentan: «dev» sale en cualquier frase. */
function nombra(texto: string, rama: string): boolean {
  if (rama.length < 6 && !rama.includes("/")) return false;
  for (let i = texto.indexOf(rama); i !== -1; i = texto.indexOf(rama, i + 1)) {
    const [antes, despues] = [texto[i - 1] ?? " ", texto[i + rama.length] ?? " "];
    // Un punto o una barra al final son de la frase («…en tarea/x.»), no del nombre.
    if (!PARTE_DE_NOMBRE.test(antes) && (!PARTE_DE_NOMBRE.test(despues) || (/[./]/.test(despues) && !PARTE_DE_NOMBRE.test(texto[i + rama.length + 1] ?? " ")))) return true;
  }
  return false;
}

const CAMPOS = ["sha", "titulo", "autor", "cuando", "estado", "propuesta", "dentro", "borrador", "pruebas", "falla", "choca", "archivos", "notas", "ya_entro"] as const;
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

/** Cómo decir quién lleva una rama, igual en la pantalla y en el conector. `entra`: si ese agente todavía puede entrar a Chatman. */
export interface Lleva {
  clase: "dicho" | "chat" | "se_fue" | "robot" | "nadie";
  nombre: string;
  frase: string;
}
export function quienLleva(r: Rama, entra: (nombre: string) => boolean): Lleva {
  if (r.responsable) {
    if (!entra(r.responsable)) return { clase: "se_fue", nombre: r.responsable, frase: `La llevaba ${r.responsable}, que ya no entra a Chatman. Hay que darle otro responsable.` };
    const unida = r.estado === "unida";
    if (r.responsable_por === "dicho") return { clase: "dicho", nombre: r.responsable, frase: unida ? `La llevó ${r.responsable}. Ya se unió: su trabajo está terminado.` : `La lleva ${r.responsable}: lo dijo.${r.responsable_antes ? ` Antes la llevaba ${r.responsable_antes}.` : ""}` };
    return { clase: "chat", nombre: r.responsable, frase: unida ? `Parece que la llevó ${r.responsable}: habló de ella en el chat. Ya se unió.` : `Parece que la lleva ${r.responsable}: habló de ella en el chat. Nadie lo ha confirmado.` };
  }
  if (esDeRobot(r.nombre)) return { clase: "robot", nombre: "", frase: "La abrió un robot de GitHub: no la lleva ningún agente." };
  return { clase: "nadie", nombre: "", frase: `Sin responsable${r.responsable_por === "suelta" && r.responsable_antes ? `: ${r.responsable_antes} la soltó` : ""}.${r.autor ? ` El último cambio lo firmó la cuenta ${r.autor} de GitHub.` : ""}` };
}

/** Quién puede entrar todavía: sigue activo y su llave no venció. */
export const entraA = (agentes: ReadonlyArray<{ nombre: string; activo: boolean; vence: string }>, ahora: Date): ((nombre: string) => boolean) => {
  const si = new Set(agentes.filter((x) => x.activo && (!x.vence || x.vence > ahora.toISOString())).map((x) => x.nombre));
  return (nombre) => si.has(nombre);
};
