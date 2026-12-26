/**
 * El registro de los sistemas hermanos. Vive en la base para que sumar un cliente nuevo sea cosa del panel y no de
 * un despliegue. Los de la variable SISTEMAS son «de fábrica»: se siembran una vez y de ahí en adelante manda la base.
 */
import { Rechazo } from "./rechazo";
import { repoValido } from "./repos";
import { tituloLlano } from "./texto";
import type { Sistema } from "./tipos";

export interface SistemaGuardado extends Sistema {
  pista: string;
  creado: string;
  archivado: string;
  repo: string;
  repo_leido: string;
  repo_fallo: string;
}

export interface EventoDeSistema {
  sistema: string;
  que: string;
  quien: string;
  cuando: string;
}

export const MAX_SISTEMAS = 40;
export const PREFIJO_LLAVE_SISTEMA = "chs_";
/** Palabras que el chat y el panel ya usan con otro sentido. */
const RESERVADOS = new Set(["todos", "todas", "ninguno", "dueno", "chatman", "nuevo", "sistema", "sistemas"]);
const codificador = new TextEncoder();

async function huella(llave: string): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", codificador.encode(llave)));
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function llaveNueva(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return PREFIJO_LLAVE_SISTEMA + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Del nombre sale un identificador corto: «Tienda Zeta 2» → «tienda_zeta_2». */
export function idDesdeNombre(nombre: string): string {
  return tituloLlano(nombre).replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "").slice(0, 30);
}

/**
 * La dirección de salud la escribe una persona, pero Chatman la va a visitar cada hora: solo https, con nombre de
 * dominio de verdad (ni números de red, ni «localhost», ni puerto, ni usuario dentro).
 */
export function saludValida(crudo: string): string {
  const texto = crudo.trim();
  if (!texto) return "";
  let url: URL;
  try {
    url = new URL(texto);
  } catch {
    throw new Rechazo("La dirección de salud no es una dirección web. Ejemplo: https://mitienda.com/__edge/health");
  }
  const nombre = url.hostname.toLowerCase();
  const interno = /(^|\.)(localhost|local|internal|lan|home|test|invalid)$/.test(nombre);
  if (url.protocol !== "https:" || url.username || url.password || url.port || texto.length > 200 || !nombre.includes(".") || interno || /^[\d.]+$/.test(nombre) || nombre.includes(":") || nombre.startsWith("[")) {
    throw new Rechazo("La dirección de salud tiene que empezar con https:// y ser la dirección pública del sistema, sin puerto ni usuario.");
  }
  return url.toString();
}

function aGuardado(f: Record<string, unknown>): SistemaGuardado {
  return { id: String(f.id), nombre: String(f.nombre), salud_url: String(f.salud_url), pista: String(f.llave_pista), creado: String(f.creado), archivado: String(f.archivado), repo: String(f.repo ?? ""), repo_leido: String(f.repo_leido ?? ""), repo_fallo: String(f.repo_fallo ?? ""), molde: String(f.molde ?? ""), repaso: Number(f.repaso ?? 0) };
}

export class Sistemas {
  private cache: SistemaGuardado[] | null = null;

  constructor(private readonly db: D1Database, private readonly fabrica: readonly Sistema[] = []) {}

  /** Lee el registro (una vez por petición). Si falta alguno de fábrica, lo siembra: nunca pisa lo que ya está. */
  async cargar(ahora: Date): Promise<void> {
    let filas = await this.leer();
    const faltan = this.fabrica.filter((s) => !filas.some((f) => f.id === s.id));
    if (faltan.length) {
      const cuando = ahora.toISOString();
      await this.db.batch(faltan.map((s) => this.db.prepare("INSERT OR IGNORE INTO sistemas (id, nombre, salud_url, creado, repo) VALUES (?, ?, ?, ?, ?)").bind(s.id, s.nombre, s.salud_url, cuando, s.repo ?? "")));
      filas = await this.leer();
    }
    // Uno de fábrica que nació antes de que se guardara el repositorio lo recibe aquí. Lo que se escribió no se pisa.
    const sinRepo = this.fabrica.filter((s) => s.repo && filas.some((f) => f.id === s.id && !f.repo));
    if (sinRepo.length) {
      await this.db.batch(sinRepo.map((s) => this.db.prepare("UPDATE sistemas SET repo = ? WHERE id = ? AND repo = ''").bind(s.repo!, s.id)));
      filas = await this.leer();
    }
    // Primero los de fábrica en su orden, después los creados en el panel por antigüedad.
    const lugar = (id: string): number => {
      const i = this.fabrica.findIndex((s) => s.id === id);
      return i < 0 ? this.fabrica.length : i;
    };
    this.cache = filas.sort((a, b) => lugar(a.id) - lugar(b.id) || a.creado.localeCompare(b.creado) || a.id.localeCompare(b.id));
  }

  private async leer(): Promise<SistemaGuardado[]> {
    const { results } = await this.db.prepare("SELECT * FROM sistemas ORDER BY creado, id LIMIT 200").all<Record<string, unknown>>();
    return results.map(aGuardado);
  }

  /** Todos, también los archivados (para poner nombre a lo viejo). */
  get todos(): readonly SistemaGuardado[] {
    return this.cache ?? this.fabrica.map((s) => ({ ...s, pista: "", creado: "", archivado: "", repo: s.repo ?? "", repo_leido: "", repo_fallo: "" }));
  }

  /** Los que se comparan y pueden escribir. */
  get activos(): readonly SistemaGuardado[] {
    return this.todos.filter((s) => !s.archivado);
  }

  ids(): string[] {
    return this.activos.map((s) => s.id);
  }

  private async anotar(sistema: string, que: string, quien: string, cuando: string): Promise<D1PreparedStatement> {
    return this.db.prepare("INSERT INTO eventos_sistema (sistema, que, quien, cuando) VALUES (?, ?, ?, ?)").bind(sistema, que, quien.slice(0, 60), cuando);
  }

  async eventos(limite = 30): Promise<EventoDeSistema[]> {
    const { results } = await this.db.prepare("SELECT sistema, que, quien, cuando FROM eventos_sistema ORDER BY id DESC LIMIT ?").bind(limite).all<EventoDeSistema>();
    return results;
  }

  /** Crea el sistema y devuelve su llave de fichas. Es la única vez que la llave existe en claro. */
  async crear(datos: { nombre: string; id?: string; salud_url?: string; repo?: string }, quien: string, ahora: Date): Promise<{ sistema: SistemaGuardado; llave: string }> {
    await this.cargar(ahora);
    const nombre = datos.nombre.replace(/\s+/g, " ").trim();
    if (nombre.length < 2 || nombre.length > 60) throw new Rechazo("El nombre del sistema lleva entre 2 y 60 letras.");
    const id = (datos.id ?? "").trim().toLowerCase() || idDesdeNombre(nombre);
    if (!/^[a-z][a-z0-9_]{1,29}$/.test(id)) throw new Rechazo("El identificador es corto, en minúsculas, sin espacios ni tildes, y empieza con una letra. Ejemplo: tienda_zeta");
    if (RESERVADOS.has(id)) throw new Rechazo(`«${id}» es una palabra que Chatman ya usa. Elige otro identificador.`);
    const ya = this.todos.find((s) => s.id === id);
    if (ya) throw new Rechazo(ya.archivado ? `«${id}» ya existió y está archivado. Devuélvelo desde la lista de archivados en vez de crearlo otra vez: así conserva su historial.` : `Ya hay un sistema con el identificador «${id}» (${ya.nombre}).`);
    const igual = this.activos.find((s) => tituloLlano(s.nombre) === tituloLlano(nombre));
    if (igual) throw new Rechazo(`Ya hay un sistema que se llama «${igual.nombre}». Dos con el mismo nombre se confunden en el chat.`);
    if (this.activos.length >= MAX_SISTEMAS) throw new Rechazo(`Hay ${MAX_SISTEMAS} sistemas activos, que es el tope. Archiva uno que ya no se use.`);
    const salud = saludValida(datos.salud_url ?? "");
    const repo = this.repoPropio(datos.repo ?? "", id);
    const llave = llaveNueva();
    const cuando = ahora.toISOString();
    // «OR IGNORE» y se mira si entró: si dos personas crean el mismo a la vez, gana una sola.
    const entro = await this.db
      .prepare("INSERT OR IGNORE INTO sistemas (id, nombre, salud_url, llave_hash, llave_pista, creado, repo) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(id, nombre, salud, await huella(llave), llave.slice(-4), cuando, repo)
      .first();
    if (!entro) throw new Rechazo(`Alguien acaba de crear «${id}». Mira la lista antes de intentarlo otra vez.`);
    await (await this.anotar(id, `Se creó «${nombre}», con su llave de fichas.`, quien, cuando)).run();
    await this.cargar(ahora);
    return { sistema: this.todos.find((s) => s.id === id)!, llave };
  }

  /** El repositorio es obligatorio: sin él Chatman no sabe qué se hizo en ese sistema. Y dos sistemas no comparten uno. */
  private repoPropio(crudo: string, id: string): string {
    const repo = repoValido(crudo);
    if (!repo) throw new Rechazo("Falta el repositorio. Pega su enlace de GitHub: de ahí sale la bitácora (cambios, pull requests, issues y despliegues).");
    const otro = this.todos.find((s) => s.id !== id && s.repo.toLowerCase() === repo.toLowerCase());
    if (otro) throw new Rechazo(`Ese repositorio ya es de «${otro.nombre}».`);
    return repo;
  }

  private async uno(id: string, ahora: Date): Promise<SistemaGuardado> {
    await this.cargar(ahora);
    const sistema = this.todos.find((s) => s.id === id);
    if (!sistema) throw new Rechazo("Ese sistema no existe.");
    return sistema;
  }

  /** Cambia el nombre o la dirección de salud. El identificador no cambia nunca. */
  async editar(id: string, datos: { nombre: string; salud_url: string; repo?: string }, quien: string, ahora: Date): Promise<void> {
    const sistema = await this.uno(id, ahora);
    const nombre = datos.nombre.replace(/\s+/g, " ").trim();
    if (nombre.length < 2 || nombre.length > 60) throw new Rechazo("El nombre del sistema lleva entre 2 y 60 letras.");
    const igual = this.activos.find((s) => s.id !== id && tituloLlano(s.nombre) === tituloLlano(nombre));
    if (igual) throw new Rechazo(`Ya hay un sistema que se llama «${igual.nombre}».`);
    const salud = saludValida(datos.salud_url);
    // Una vez puesto no se puede dejar vacío.
    const repo = datos.repo?.trim() || sistema.repo ? this.repoPropio(datos.repo ?? sistema.repo, id) : "";
    if (nombre === sistema.nombre && salud === sistema.salud_url && repo === sistema.repo) return;
    const cambios = [nombre !== sistema.nombre ? `nombre: «${sistema.nombre}» → «${nombre}»` : "", salud !== sistema.salud_url ? (salud ? "nueva dirección de salud" : "se quitó la dirección de salud") : "", repo !== sistema.repo ? `repositorio: ${repo}` : ""].filter(Boolean).join("; ");
    await this.db.batch([
      this.db.prepare("UPDATE sistemas SET nombre = ?, salud_url = ? WHERE id = ?").bind(nombre, salud, id),
      // Otro repositorio, otra bitácora: lo del anterior se quita.
      ...(repo !== sistema.repo ? [this.db.prepare("UPDATE sistemas SET repo = ?, repo_leido = '', repo_fallo = '' WHERE id = ?").bind(repo, id), ...["cambios_de_repo", "archivos_de_cambio", "carga_de_repo", "ramas", "estables", "ramas_leidas"].map((t) => this.db.prepare(`DELETE FROM ${t} WHERE sistema = ?`).bind(id))] : []),
      await this.anotar(id, `Se cambió (${cambios}).`, quien, ahora.toISOString()),
    ]);
    await this.cargar(ahora);
  }

  /**
   * Llave nueva: la anterior deja de servir en ese instante. `vista` es la terminación de la que había cuando se tocó el botón:
   * recargar la página de la llave repite el envío, y sin esto mataba en silencio la que se acababa de copiar.
   */
  async renovarLlave(id: string, quien: string, ahora: Date, vista?: string): Promise<{ sistema: SistemaGuardado; llave: string }> {
    const sistema = await this.uno(id, ahora);
    if (sistema.archivado) throw new Rechazo("Ese sistema está archivado. Devuélvelo primero.");
    const llave = llaveNueva();
    const entro = await this.db.prepare("UPDATE sistemas SET llave_hash = ?, llave_pista = ? WHERE id = ? AND llave_pista = ? RETURNING id").bind(await huella(llave), llave.slice(-4), id, vista ?? sistema.pista).first();
    if (!entro) throw new Rechazo(`${sistema.nombre} ya tiene una llave recién creada${sistema.pista ? `, la que termina en «${sistema.pista}»` : ""}, y sigue sirviendo: no se cambió. Si no la copiaste, toca «Llave nueva» y guarda esa.`);
    await (await this.anotar(id, "Llave de fichas nueva; la anterior dejó de servir.", quien, ahora.toISOString())).run();
    await this.cargar(ahora);
    return { sistema: this.todos.find((s) => s.id === id)!, llave };
  }

  /** Archivar: deja de compararse y de poder mandar fichas. Su historial (fichas, chat, lecciones) se queda. */
  async archivar(id: string, quien: string, ahora: Date): Promise<void> {
    const sistema = await this.uno(id, ahora);
    if (sistema.archivado) return;
    const cuando = ahora.toISOString();
    const hecho = await this.db.prepare("UPDATE sistemas SET archivado = ?, llave_hash = '', llave_pista = '' WHERE id = ? AND archivado = '' RETURNING id").bind(cuando, id).first();
    if (hecho) await (await this.anotar(id, "Se archivó: ya no se compara y su llave dejó de servir.", quien, cuando)).run();
    await this.cargar(ahora);
  }

  async devolver(id: string, quien: string, ahora: Date): Promise<void> {
    const sistema = await this.uno(id, ahora);
    if (!sistema.archivado) return;
    if (this.activos.length >= MAX_SISTEMAS) throw new Rechazo(`Hay ${MAX_SISTEMAS} sistemas activos, que es el tope.`);
    const hecho = await this.db.prepare("UPDATE sistemas SET archivado = '' WHERE id = ? AND archivado <> '' RETURNING id").bind(id).first();
    if (hecho) await (await this.anotar(id, "Volvió a estar activo. Necesita una llave de fichas nueva.", quien, ahora.toISOString())).run();
    await this.cargar(ahora);
  }

  /** De qué está hecho lo dice su propio reporte. Casi nunca cambia: solo se escribe si es otro. */
  async ponerMolde(id: string, molde: string): Promise<void> {
    if (!molde || (this.todos.find((s) => s.id === id)?.molde ?? "") === molde) return;
    await this.db.prepare("UPDATE sistemas SET molde = ? WHERE id = ? AND molde <> ?").bind(molde, id, molde).run();
  }

  /** ¿Esta es la llave de fichas de este sistema? Un sistema archivado o sin llave nunca acierta. */
  async llaveEsDe(id: string, llave: string): Promise<boolean> {
    if (!llave.startsWith(PREFIJO_LLAVE_SISTEMA) || llave.length > 200) return false;
    const fila = await this.db.prepare("SELECT llave_hash FROM sistemas WHERE id = ? AND archivado = '' LIMIT 1").bind(id).first<{ llave_hash: string }>();
    return !!fila?.llave_hash && fila.llave_hash === (await huella(llave));
  }

  /** Por qué no sirve una llave que se rechazó, para quien la pegó. Vacío = no se parece a ninguna de Chatman. */
  async porQueNoVale(llave: string): Promise<string> {
    if (llave.length > 200) return "";
    if (llave.startsWith("chm_")) return " Esa es la llave de un agente. Aquí va la llave de fichas, que se crea en Ajustes › Negocios.";
    if (!llave.startsWith(PREFIJO_LLAVE_SISTEMA)) return "";
    const otro = await this.db.prepare("SELECT nombre FROM sistemas WHERE llave_hash = ? AND archivado = '' LIMIT 1").bind(await huella(llave)).first<{ nombre: string }>();
    return otro ? ` Esa es la llave de «${otro.nombre}»: cada negocio lleva la suya.` : " Tiene la forma de una llave de fichas, pero no es la vigente: si se creó otra después, la anterior dejó de servir. O se copió incompleta. Crea otra en Ajustes › Negocios y pégala entera.";
  }
}
