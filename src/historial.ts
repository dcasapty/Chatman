/**
 * El historial completo de los repositorios: cargarlo desde el primer cambio (por tandas, sin perder el lugar) y contestar
 * con él quién tocó una pieza, qué había en vivo un día y quién resolvió algo primero.
 *
 * Se guardan títulos, fechas, quién firmó y NOMBRES de archivo. El código no se guarda nunca, y la explicación larga de un
 * cambio se pide a GitHub en el momento.
 */
import { enTandas } from "./almacen";
import { diaDePanama, HORAS_DE_PANAMA } from "./chat";
import { limpiar } from "./limpiador";
import { Rechazo } from "./rechazo";
import { aLeido, CLASES_DE_CAMBIO, ErrorDeGithub, resultadoDe, SIN_LEER, type CambioDeRepo, type ClaseDeCambio, type Leido, type Pedir, type Repos } from "./repos";
import { tituloLlano } from "./texto";

/** Cuánto se lee en cada pasada, por sistema. GitHub deja 5000 lecturas por hora con llave y 60 sin ella. */
export interface Topes {
  paginas: number;
  estados: number;
  detalles: number;
}
export const CON_LLAVE: Topes = { paginas: 40, estados: 100, detalles: 150 };
export const SIN_LLAVE: Topes = { paginas: 2, estados: 0, detalles: 2 };
/** Cuántos a la vez: GitHub pide no atropellar. */
const A_LA_VEZ = 6;
/** Lo más que GitHub enseña de un solo cambio. */
export const MAX_ARCHIVOS = 3000;
const MAX_NOMBRES = 10;

interface Carga {
  vuelta: number;
  pagina: number;
  ancla: string;
  completo: string;
  cabeza: string;
}
export interface Archivo {
  ruta: string;
  pieza: string;
  que: "nuevo" | "cambiado" | "borrado" | "movido";
  antes: string;
}
export interface Cobertura {
  sistema: string;
  /** Se leyeron todos los cambios desde el primero. */
  completo: boolean;
  /** La fecha del cambio más viejo que se tiene. */
  desde: string;
  cambios: number;
  /** Cambios de los que falta saber qué archivos tocaron. */
  sinArchivos: number;
  /** Despliegues de los que falta saber si salieron bien. */
  desplieguesSinDato: number;
  /** Las otras listas que todavía no llegan al principio. */
  faltan: ClaseDeCambio[];
}
export interface Candidato {
  sistema: string;
  /** Lo que más se parece, lo más viejo primero. Vacío = no se vio nada parecido. */
  cambios: CambioDeRepo[];
}
export interface DiaEnVivo {
  dia: string;
  /** Lo que ya estaba en vivo al empezar el día. */
  alEmpezar?: CambioDeRepo;
  /** Lo que salió a producción ese día, en orden. */
  salieron: CambioDeRepo[];
  /** Despliegues hasta ese día de los que no se sabe si salieron bien. */
  sinDato: number;
  /** Lo que el propio sistema decía tener, si Chatman ya lo miraba. */
  visto?: { version: string; visto: string };
  titulos: Map<string, string>;
}

/** «19 dic» o «19 dic 2025», en hora de Panamá. */
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function fechaCorta(iso: string, ahora: Date): string {
  const [a, m, d] = diaDePanama(iso).split("-").map(Number);
  return `${d} ${MESES[m - 1]}${a === Number(diaDePanama(ahora).slice(0, 4)) ? "" : ` ${a}`}`;
}

/** Hasta dónde llega lo leído, en palabras. */
export function hastaDonde(c: Cobertura, ahora: Date): string {
  if (!c.cambios) return "Todavía no se ha leído nada de su repositorio.";
  const inicio = c.completo ? `Completo: ${c.cambios} cambios desde el primero (${fechaCorta(c.desde, ahora)}).` : `INCOMPLETO: ${c.cambios} cambios leídos, hasta el ${fechaCorta(c.desde, ahora)}. Falta lo anterior.`;
  const archivos = c.sinArchivos ? ` De ${c.sinArchivos} no se sabe todavía qué archivos tocaron.` : "";
  const otras = c.faltan.length ? ` Faltan ${c.faltan.map((x) => ({ commit: "cambios", propuesta: "propuestas", issue: "issues", despliegue: "despliegues" })[x]).join(", ")} viejos.` : "";
  const salidas = c.desplieguesSinDato ? ` De ${c.desplieguesSinDato} despliegues no se sabe si salieron bien.` : "";
  return `${inicio}${archivos}${otras}${salidas}`;
}

/** El módulo al que pertenece un archivo; fuera de `addons/`, la carpeta principal. */
export function piezaDe(ruta: string): string {
  const partes = ruta.split("/");
  return (partes[0] === "addons" && partes.length > 2 ? partes[1] : partes.length > 1 ? partes[0] : "(raíz)").toLowerCase();
}

const QUE_PASO: Record<string, Archivo["que"]> = { added: "nuevo", copied: "nuevo", removed: "borrado", renamed: "movido" };
function archivosDe(dato: any): Archivo[] {
  return (Array.isArray(dato?.files) ? dato.files : [])
    .filter((f: any) => typeof f?.filename === "string" && f.filename)
    .map((f: any): Archivo => {
      const ruta = limpiar(f.filename.slice(0, 300)).texto;
      return { ruta, pieza: piezaDe(ruta), que: QUE_PASO[String(f.status)] ?? "cambiado", antes: f.status === "renamed" && typeof f.previous_filename === "string" ? limpiar(f.previous_filename.slice(0, 300)).texto : "" };
    });
}

/** De un día de Panamá a su comienzo y su final en hora universal. */
export function limitesDelDia(dia: string): { desde: string; hasta: string } {
  const t = /^\d{4}-\d{2}-\d{2}$/.test(dia) ? Date.parse(`${dia}T00:00:00Z`) : NaN;
  if (Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== dia) throw new Rechazo("La fecha se escribe año-mes-día. Ejemplo: 2026-12-20.");
  const desde = t - HORAS_DE_PANAMA * 3600000;
  return { desde: new Date(desde).toISOString(), hasta: new Date(desde + 86400000).toISOString() };
}

/** Sin el plural: «entregas» encuentra también «entregado», y «choferes», «chofer». */
const raiz = (p: string): string => (p.length >= 7 && /[^aeiou]es$/.test(p) ? p.slice(0, -2) : p.length >= 5 && p.endsWith("s") ? p.slice(0, -1) : p);
/** Palabras que no distinguen un arreglo de otro. */
const VACIAS = new Set(["para", "como", "cuando", "donde", "desde", "hasta", "este", "esta", "estos", "estas", "sobre", "entre", "porque", "tiene", "tienen", "todo", "todos", "arregla", "arreglo", "arreglar", "falla", "skip"]);
const palabrasClave = (texto: string): string[] => [...new Set(tituloLlano(texto).split(" ").filter((p) => p.length >= 4 && !VACIAS.has(p)).map(raiz))].slice(0, 8);

export class Historial {
  constructor(private readonly db: D1Database, private readonly repos: Repos) {}

  // ------------------------------------------------------------------ Cargar

  private async carga(sistema: string, clase: ClaseDeCambio): Promise<Carga | null> {
    return this.db.prepare("SELECT vuelta, pagina, ancla, completo, cabeza FROM carga_de_repo WHERE sistema = ? AND clase = ?").bind(sistema, clase).first<Carga>();
  }

  /**
   * Avanza lo que pueda y deja dicho por dónde va. Si GitHub corta a la mitad, lanza el motivo: lo ya guardado se queda y
   * la próxima pasada sigue desde ahí.
   */
  async cargar(sistema: string, repo: string, pedir: Pedir, topes: Topes, ahora: Date): Promise<void> {
    const cuando = ahora.toISOString();
    const vigente = async (): Promise<void> => {
      if (!(await this.repos.sigueSiendo(sistema, repo))) throw new Error("el repositorio cambió mientras se leía");
    };
    let paginas = topes.paginas;
    paginas = await this.cargarCommits(sistema, pedir, paginas, cuando, vigente);
    for (const [clase, ruta] of [["propuesta", "pulls?state=all&sort=created&direction=asc"], ["issue", "issues?state=all&sort=created&direction=asc"], ["despliegue", "deployments?"]] as const)
      paginas = await this.cargarLista(sistema, clase, ruta, pedir, paginas, cuando, vigente);
    await this.cargarEstados(sistema, pedir, topes.estados);
    await this.copiarArchivosDeHermanas(sistema);
    await this.cargarArchivos(sistema, pedir, topes.detalles, vigente);
    await this.marcarEnVivo(sistema);
  }

  private async empezar(sistema: string, clase: ClaseDeCambio, ancla: string, vuelta: number): Promise<Carga> {
    await this.db
      .prepare(`INSERT INTO carga_de_repo (sistema, clase, vuelta, ancla) VALUES (?, ?, ?, ?)
                ON CONFLICT (sistema, clase) DO UPDATE SET vuelta = excluded.vuelta, ancla = excluded.ancla, pagina = 1, completo = '', cabeza = '' WHERE vuelta < excluded.vuelta`)
      .bind(sistema, clase, vuelta, ancla)
      .run();
    return (await this.carga(sistema, clase))!;
  }

  private async cargarCommits(sistema: string, pedir: Pedir, paginas: number, cuando: string, vigente: () => Promise<void>): Promise<number> {
    const [punta] = aLeido.commit((await pedir("commits?per_page=1")).dato);
    if (!punta) return paginas;
    let c = (await this.carga(sistema, "commit")) ?? (await this.empezar(sistema, "commit", punta.ref, 1));

    if (c.completo && c.cabeza !== punta.ref) {
      // Lo nuevo se pide como diferencia con lo último visto: así entran también los cambios con fecha vieja que trae una
      // unión, y se nota si alguien reescribió la rama.
      const nuevos = await this.desdeLaCabeza(pedir, c.cabeza, punta.ref);
      if (nuevos) {
        await vigente();
        await this.db.batch([...this.repos.pasos(sistema, nuevos, cuando, c.vuelta), this.db.prepare("UPDATE carga_de_repo SET cabeza = ? WHERE sistema = ? AND clase = 'commit' AND cabeza = ? AND vuelta = ?").bind(punta.ref, sistema, c.cabeza, c.vuelta)]);
      } else c = await this.empezar(sistema, "commit", punta.ref, c.vuelta + 1);
    }

    while (!c.completo && paginas > 0) {
      let hoja;
      try {
        hoja = await pedir(`commits?sha=${c.ancla}&per_page=100&page=${c.pagina}`);
      } catch (error) {
        // El ancla ya no existe: la rama se reescribió a mitad de la carga.
        if (!(error instanceof ErrorDeGithub) || (error.estado !== 404 && error.estado !== 422) || c.ancla === punta.ref) throw error;
        c = await this.empezar(sistema, "commit", punta.ref, c.vuelta + 1);
        paginas--;
        continue;
      }
      paginas--;
      await vigente();
      const avance = this.db
        .prepare("UPDATE carga_de_repo SET pagina = ?1 + 1, completo = ?2, cabeza = CASE WHEN ?2 = '' THEN cabeza ELSE ancla END WHERE sistema = ?3 AND clase = 'commit' AND vuelta = ?4 AND pagina = ?1 AND completo = ''")
        .bind(c.pagina, hoja.sigue ? "" : cuando, sistema, c.vuelta);
      // Con la vuelta completa, lo que no apareció en ella ya no está en la rama principal. No se borra: se marca.
      const cierre = hoja.sigue ? [] : [this.db.prepare("UPDATE cambios_de_repo SET fuera = ? WHERE sistema = ? AND clase = 'commit' AND vuelta < ? AND fuera = ''").bind(cuando, sistema, c.vuelta)];
      await this.db.batch([...this.repos.pasos(sistema, aLeido.commit(hoja.dato), cuando, c.vuelta), ...cierre, avance]);
      c = (await this.carga(sistema, "commit"))!;
    }
    return paginas;
  }

  /** Los cambios entre lo último visto y la punta. `null` = ya no hay un camino directo (se reescribió) o son demasiados. */
  private async desdeLaCabeza(pedir: Pedir, cabeza: string, punta: string): Promise<Leido[] | null> {
    const todo: Leido[] = [];
    try {
      for (let n = 1; n <= 10; n++) {
        const { dato } = await pedir(`compare/${cabeza}...${punta}?per_page=100&page=${n}`);
        if (dato?.status !== "ahead" && dato?.status !== "identical") return null;
        const hoja = aLeido.commit(dato.commits);
        todo.push(...hoja);
        if (todo.length >= Number(dato.total_commits)) return todo;
        if (!hoja.length) return null;
      }
    } catch (error) {
      if (error instanceof ErrorDeGithub && (error.estado === 404 || error.estado === 422)) return null;
      throw error;
    }
    return null;
  }

  private async cargarLista(sistema: string, clase: ClaseDeCambio, ruta: string, pedir: Pedir, paginas: number, cuando: string, vigente: () => Promise<void>): Promise<number> {
    let c = (await this.carga(sistema, clase)) ?? (await this.empezar(sistema, clase, "", 1));
    while (!c.completo && paginas > 0) {
      const hoja = await pedir(`${ruta}&per_page=100&page=${c.pagina}`.replace("?&", "?"));
      paginas--;
      await vigente();
      await this.db.batch([
        ...this.repos.pasos(sistema, aLeido[clase](hoja.dato), cuando, 1),
        this.db.prepare("UPDATE carga_de_repo SET pagina = ?1 + 1, completo = ?2 WHERE sistema = ?3 AND clase = ?4 AND pagina = ?1 AND completo = ''").bind(c.pagina, hoja.sigue ? "" : cuando, sistema, clase),
      ]);
      c = (await this.carga(sistema, clase))!;
    }
    return paginas;
  }

  /** Pregunta cómo acabaron los despliegues que faltan: primero los de producción. */
  private async cargarEstados(sistema: string, pedir: Pedir, tope: number): Promise<void> {
    if (!tope) return;
    const { results } = await this.db.prepare("SELECT ref FROM cambios_de_repo WHERE sistema = ? AND clase = 'despliegue' AND estado = '' ORDER BY lower(titulo) LIKE 'prod%' DESC, cuando DESC LIMIT ?").bind(sistema, tope).all<{ ref: string }>();
    await this.aLaVez(results, async ({ ref }) => {
      const estado = await resultadoDe(pedir, ref);
      return [this.db.prepare("UPDATE cambios_de_repo SET estado = ? WHERE sistema = ? AND clase = 'despliegue' AND ref = ? AND estado = ''").bind(estado, sistema, ref)];
    });
  }

  /** Dos hermanos que nacieron de una copia comparten cambios (el mismo sha es el mismo contenido): no se leen dos veces. */
  private async copiarArchivosDeHermanas(sistema: string): Promise<void> {
    const { results } = await this.db
      .prepare(`SELECT mio.ref, MIN(otro.sistema) AS de FROM cambios_de_repo mio JOIN cambios_de_repo otro ON otro.clase = 'commit' AND otro.ref = mio.ref AND otro.sistema <> mio.sistema AND otro.archivos >= 0
                 WHERE mio.sistema = ? AND mio.clase = 'commit' AND mio.archivos = ${SIN_LEER} GROUP BY mio.ref LIMIT 5000`)
      .bind(sistema)
      .all<{ ref: string; de: string }>();
    for (const tanda of enTandas(results, 40))
      await this.db.batch(
        tanda.flatMap(({ ref, de }) => [
          this.db.prepare("INSERT OR IGNORE INTO archivos_de_cambio (sistema, sha, ruta, pieza, que, antes) SELECT ?1, sha, ruta, pieza, que, antes FROM archivos_de_cambio WHERE sistema = ?2 AND sha = ?3").bind(sistema, de, ref),
          this.db.prepare(`UPDATE cambios_de_repo SET archivos = (SELECT archivos FROM cambios_de_repo WHERE sistema = ?2 AND clase = 'commit' AND ref = ?3) WHERE sistema = ?1 AND clase = 'commit' AND ref = ?3 AND archivos = ${SIN_LEER}`).bind(sistema, de, ref),
        ]),
      );
  }

  /** Qué archivos tocó cada cambio, de lo más nuevo a lo más viejo. Es una lectura por cambio. */
  private async cargarArchivos(sistema: string, pedir: Pedir, tope: number, vigente: () => Promise<void>): Promise<void> {
    const { results } = await this.db.prepare(`SELECT ref FROM cambios_de_repo WHERE sistema = ? AND clase = 'commit' AND archivos = ${SIN_LEER} AND fuera = '' AND vuelta > 0 ORDER BY cuando DESC LIMIT ?`).bind(sistema, tope).all<{ ref: string }>();
    if (results.length) await vigente();
    await this.aLaVez(results, async ({ ref }) => {
      const archivos: Archivo[] = [];
      for (let n = 1; ; n++) {
        const { dato, sigue } = await pedir(`commits/${ref}${n > 1 ? `?page=${n}` : ""}`);
        archivos.push(...archivosDe(dato));
        if (!sigue || archivos.length >= MAX_ARCHIVOS) break;
      }
      return this.pasosDeArchivos(sistema, ref, archivos);
    });
  }

  private pasosDeArchivos(sistema: string, sha: string, archivos: readonly Archivo[]): D1PreparedStatement[] {
    return [
      ...enTandas(archivos, 16).map((t) =>
        this.db.prepare(`INSERT OR IGNORE INTO archivos_de_cambio (sistema, sha, ruta, pieza, que, antes) VALUES ${t.map(() => "(?, ?, ?, ?, ?, ?)").join(", ")}`).bind(...t.flatMap((a) => [sistema, sha, a.ruta, a.pieza, a.que, a.antes])),
      ),
      this.db.prepare(`UPDATE cambios_de_repo SET archivos = ? WHERE sistema = ? AND clase = 'commit' AND ref = ? AND archivos = ${SIN_LEER}`).bind(archivos.length, sistema, sha),
    ];
  }

  /**
   * Unos pocos a la vez, y lo de todos se escribe junto: Cloudflare cuenta un lote como una sola consulta y deja 1000 por
   * tarea. Uno que falle por lo suyo no frena a los demás; si GitHub pide esperar, se guarda lo que llegó y se para.
   */
  private async aLaVez<T>(cosas: readonly T[], hacer: (cosa: T) => Promise<D1PreparedStatement[]>): Promise<void> {
    for (const tanda of enTandas(cosas, A_LA_VEZ)) {
      const r = await Promise.allSettled(tanda.map(hacer));
      const pasos = r.flatMap((x) => (x.status === "fulfilled" ? x.value : []));
      if (pasos.length) await this.db.batch(pasos);
      const corte = r.find((x): x is PromiseRejectedResult => x.status === "rejected" && !(x.reason instanceof ErrorDeGithub && (x.reason.estado === 404 || x.reason.estado === 422 || x.reason.estado >= 500)));
      if (corte) throw corte.reason;
    }
  }

  /**
   * Desde cuándo está en vivo cada cambio: el primer despliegue a producción, dado por bueno, que lo llevaba dentro. Se
   * sigue la cadena de «viene de» en vez de comparar fechas: un cambio viejo pudo unirse después de un despliegue.
   */
  async marcarEnVivo(sistema: string): Promise<void> {
    if (!(await this.carga(sistema, "commit"))?.completo) return;
    const [{ results: commits }, { results: salidas }] = await Promise.all([
      this.db.prepare("SELECT ref, padres, en_vivo FROM cambios_de_repo WHERE sistema = ? AND clase = 'commit' ORDER BY cuando DESC LIMIT 20000").bind(sistema).all<{ ref: string; padres: string; en_vivo: string }>(),
      this.db.prepare("SELECT commit_ref, cuando FROM cambios_de_repo WHERE sistema = ? AND clase = 'despliegue' AND estado = 'bien' AND lower(titulo) LIKE 'prod%' ORDER BY cuando LIMIT 5000").bind(sistema).all<{ commit_ref: string; cuando: string }>(),
    ]);
    const padres = new Map(commits.map((c) => [c.ref, c.padres]));
    const desde = new Map<string, string>();
    for (const s of salidas) {
      const cola = [s.commit_ref];
      while (cola.length) {
        const ref = cola.pop()!;
        if (desde.has(ref) || !padres.has(ref)) continue;
        desde.set(ref, s.cuando);
        cola.push(...padres.get(ref)!.split(" ").filter(Boolean));
      }
    }
    const porFecha = new Map<string, string[]>();
    for (const c of commits) {
      const nuevo = desde.get(c.ref) ?? "";
      if (nuevo !== c.en_vivo) porFecha.set(nuevo, [...(porFecha.get(nuevo) ?? []), c.ref]);
    }
    const pasos = [...porFecha].flatMap(([fecha, refs]) => enTandas(refs).map((t) => this.db.prepare(`UPDATE cambios_de_repo SET en_vivo = ? WHERE sistema = ? AND clase = 'commit' AND ref IN (${t.map(() => "?").join(", ")})`).bind(fecha, sistema, ...t)));
    if (pasos.length) await this.db.batch(pasos);
  }

  // ------------------------------------------------------------------ Preguntar

  /** Hasta dónde llega lo que se tiene de cada sistema. Va con toda respuesta: sin esto, «no hay nada» engaña. */
  async cobertura(sistemas: readonly string[]): Promise<Cobertura[]> {
    const [{ results: cuentas }, { results: cargas }] = await Promise.all([
      this.db
        .prepare(`SELECT sistema, SUM(clase = 'commit' AND fuera = '') AS cambios, SUM(clase = 'commit' AND fuera = '' AND archivos = ${SIN_LEER}) AS sin_archivos, SUM(clase = 'despliegue' AND estado = '') AS sin_dato,
                         MIN(CASE WHEN clase = 'commit' AND fuera = '' THEN cuando END) AS desde FROM cambios_de_repo GROUP BY sistema LIMIT 500`)
        .all<{ sistema: string; cambios: number; sin_archivos: number; sin_dato: number; desde: string | null }>(),
      this.db.prepare("SELECT sistema, clase FROM carga_de_repo WHERE completo <> '' LIMIT 2000").all<{ sistema: string; clase: ClaseDeCambio }>(),
    ]);
    return sistemas.map((sistema) => {
      const c = cuentas.find((x) => x.sistema === sistema);
      const listas = new Set(cargas.filter((x) => x.sistema === sistema).map((x) => x.clase));
      return {
        sistema, completo: listas.has("commit"), desde: c?.desde ?? "", cambios: c?.cambios ?? 0, sinArchivos: c?.sin_archivos ?? 0, desplieguesSinDato: c?.sin_dato ?? 0,
        faltan: CLASES_DE_CAMBIO.filter((x) => x !== "commit" && !listas.has(x)),
      };
    });
  }

  /** El nombre de una pieza y los que tuvo antes (si se le cambió el nombre a la carpeta) o tiene en otra hermana. */
  async nombresDePieza(pieza: string, alias: ReadonlyMap<string, string> = new Map()): Promise<string[]> {
    const canonico = alias.get(pieza) ?? pieza;
    const nombres = [...new Set([pieza, canonico, ...[...alias].filter(([, c]) => c === canonico).map(([n]) => n)])].slice(0, MAX_NOMBRES);
    for (let i = 0; i < nombres.length && nombres.length < MAX_NOMBRES; i++) {
      const { results } = await this.db.prepare("SELECT DISTINCT antes FROM archivos_de_cambio WHERE ruta = ? AND que = 'movido' LIMIT 5").bind(`addons/${nombres[i]}/__manifest__.py`).all<{ antes: string }>();
      for (const { antes } of results) if (antes.endsWith("/__manifest__.py") && !nombres.includes(piezaDe(antes))) nombres.push(piezaDe(antes));
    }
    return nombres;
  }

  /** Un archivo y las rutas que tuvo antes. */
  async rutasDeArchivo(ruta: string): Promise<string[]> {
    const rutas = [ruta];
    for (let i = 0; i < rutas.length && rutas.length < MAX_NOMBRES; i++) {
      const { results } = await this.db.prepare("SELECT DISTINCT antes FROM archivos_de_cambio WHERE ruta = ? AND que = 'movido' LIMIT 5").bind(rutas[i]).all<{ antes: string }>();
      for (const { antes } of results) if (antes && !rutas.includes(antes)) rutas.push(antes);
    }
    return rutas;
  }

  /** Las piezas que se tocaron alguna vez, para sugerir. */
  async piezasConocidas(): Promise<string[]> {
    return (await this.db.prepare("SELECT pieza FROM archivos_de_cambio GROUP BY pieza ORDER BY pieza LIMIT 500").all<{ pieza: string }>()).results.map((r) => r.pieza);
  }

  /** Un cambio por su identificador (con 7 letras o más). */
  async unCambio(sistema: string, commit: string): Promise<CambioDeRepo> {
    const ref = commit.trim().toLowerCase();
    if (!/^[0-9a-f]{7,40}$/.test(ref)) throw new Rechazo("«commit» son 7 a 40 letras y números, como sale en ver_bitacora. No lo inventes.");
    const { results } = await this.db.prepare("SELECT ref FROM cambios_de_repo WHERE sistema = ? AND clase = 'commit' AND ref >= ? AND ref < ? LIMIT 2").bind(sistema, ref, `${ref}g`).all<{ ref: string }>();
    if (!results.length) throw new Rechazo(`Chatman no conoce el commit ${ref} en «${sistema}»: puede ser de otro sistema, de una rama sin unir, o de una parte del historial que todavía no se ha leído. Búscalo con ver_bitacora.`);
    if (results.length > 1) throw new Rechazo(`Hay más de un commit que empieza por ${ref}. Escribe más letras.`);
    return (await this.db.prepare("SELECT sistema, clase, ref, titulo, estado, commit_ref, cuando, autor, propuesta, archivos, en_vivo, fuera FROM cambios_de_repo WHERE sistema = ? AND clase = 'commit' AND ref = ?").bind(sistema, results[0].ref).first<CambioDeRepo>())!;
  }

  async archivos(sistema: string, sha: string, limite: number): Promise<Archivo[]> {
    return (await this.db.prepare("SELECT ruta, pieza, que, antes FROM archivos_de_cambio WHERE sistema = ? AND sha = ? ORDER BY pieza, ruta LIMIT ?").bind(sistema, sha, limite).all<Archivo>()).results;
  }

  /** La propuesta con la que entró un commit, si se sabe. */
  async propuestaDe(c: CambioDeRepo): Promise<CambioDeRepo | null> {
    return this.db.prepare("SELECT * FROM cambios_de_repo WHERE sistema = ?1 AND clase = 'propuesta' AND (ref = ?2 OR commit_ref = ?3) ORDER BY commit_ref = ?3 DESC LIMIT 1").bind(c.sistema, c.propuesta || "-", c.ref).first<CambioDeRepo>();
  }

  /** La explicación entera de un cambio: se pide a GitHub, se limpia y no se guarda. */
  async explicacion(pedir: Pedir, sha: string): Promise<{ texto: string; quitados: number }> {
    const { dato } = await pedir(`commits/${sha}`);
    return limpiar(String(dato?.commit?.message ?? ""));
  }

  /** Los commits que están en más de un sistema: vienen de la misma copia, no los hizo cada uno. */
  async compartidos(refs: readonly string[]): Promise<Map<string, string[]>> {
    const mapa = new Map<string, string[]>();
    for (const tanda of enTandas([...new Set(refs)])) {
      const { results } = await this.db.prepare(`SELECT ref, sistema FROM cambios_de_repo WHERE clase = 'commit' AND ref IN (${tanda.map(() => "?").join(", ")}) ORDER BY sistema LIMIT 2000`).bind(...tanda).all<{ ref: string; sistema: string }>();
      for (const r of results) mapa.set(r.ref, [...(mapa.get(r.ref) ?? []), r.sistema]);
    }
    for (const [ref, quienes] of mapa) if (quienes.length < 2) mapa.delete(ref);
    return mapa;
  }

  /** Quién hizo primero algo parecido: por las palabras del título, por la pieza, o por las dos. Son candidatos, no pruebas. */
  async primero(sistemas: readonly string[], f: { que?: string; piezas?: readonly string[] }): Promise<Candidato[]> {
    const palabras = palabrasClave(f.que ?? "");
    if (f.que && !palabras.length) throw new Rechazo("Describe el arreglo con sus palabras propias (por ejemplo: «chofer entregas ruta»). Con palabras sueltas y cortas sale cualquier cosa.");
    if (!palabras.length && !f.piezas?.length) throw new Rechazo("Di qué buscas: las palabras del arreglo, la pieza, o las dos.");
    const puntos = palabras.length ? palabras.map(() => "(instr(' ' || llano, ' ' || ?) > 0)").join(" + ") : "1";
    const minimo = palabras.length ? Math.ceil(palabras.length * 0.6) : 1;
    const piezas = (f.piezas ?? []).slice(0, 20);
    const porPieza = piezas.length ? `AND ref IN (SELECT sha FROM archivos_de_cambio WHERE sistema = ? AND pieza IN (${piezas.map(() => "?").join(",")}))` : "";
    return Promise.all(
      sistemas.map(async (sistema) => ({
        sistema,
        cambios: (
          await this.db
            .prepare(`SELECT * FROM (SELECT sistema, clase, ref, titulo, estado, commit_ref, cuando, autor, propuesta, archivos, en_vivo, fuera, ${puntos} AS puntos FROM cambios_de_repo WHERE sistema = ? AND clase = 'commit' AND archivos <> -2 AND fuera = '' ${porPieza})
                       WHERE puntos >= ? ORDER BY puntos DESC, cuando LIMIT 3`)
            .bind(...palabras, sistema, ...(piezas.length ? [sistema, ...piezas] : []), minimo)
            .all<CambioDeRepo & { puntos: number }>()
        ).results.map(({ puntos: _p, ...c }) => c),
      })),
    );
  }

  /** Qué había en producción un día de Panamá, según los despliegues que GitHub anotó. */
  async enVivoElDia(sistema: string, dia: string, ahora: Date): Promise<DiaEnVivo> {
    const { desde, hasta } = limitesDelDia(dia);
    if (desde > ahora.toISOString()) throw new Rechazo("Ese día todavía no llega.");
    const prod = "sistema = ? AND clase = 'despliegue' AND lower(titulo) LIKE 'prod%'";
    const [alEmpezar, salieron, sinDato, visto] = await Promise.all([
      this.db.prepare(`SELECT * FROM cambios_de_repo WHERE ${prod} AND estado = 'bien' AND cuando < ? ORDER BY cuando DESC LIMIT 1`).bind(sistema, desde).first<CambioDeRepo>(),
      this.db.prepare(`SELECT * FROM cambios_de_repo WHERE ${prod} AND estado = 'bien' AND cuando >= ? AND cuando < ? ORDER BY cuando LIMIT 100`).bind(sistema, desde, hasta).all<CambioDeRepo>(),
      this.db.prepare(`SELECT COUNT(*) AS n FROM cambios_de_repo WHERE ${prod} AND estado IN ('', 'en_curso') AND cuando < ? AND cuando >= COALESCE((SELECT MAX(cuando) FROM cambios_de_repo WHERE ${prod} AND estado = 'bien' AND cuando < ?), '')`).bind(sistema, hasta, sistema, hasta).first<{ n: number }>(),
      this.db.prepare("SELECT version, visto FROM despliegues WHERE sistema = ? AND visto < ? ORDER BY id DESC LIMIT 1").bind(sistema, hasta).first<{ version: string; visto: string }>(),
    ]);
    const refs = [...new Set([alEmpezar, ...salieron.results].flatMap((d) => (d ? [d.commit_ref] : [])))];
    const titulos = new Map<string, string>();
    for (const t of enTandas(refs)) for (const r of (await this.db.prepare(`SELECT ref, titulo FROM cambios_de_repo WHERE sistema = ? AND clase = 'commit' AND ref IN (${t.map(() => "?").join(", ")})`).bind(sistema, ...t).all<{ ref: string; titulo: string }>()).results) titulos.set(r.ref, r.titulo);
    return { dia, alEmpezar: alEmpezar ?? undefined, salieron: salieron.results, sinDato: sinDato?.n ?? 0, visto: visto ?? undefined, titulos };
  }
}
