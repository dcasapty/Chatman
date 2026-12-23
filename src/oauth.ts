/**
 * La puerta de inicio de sesión para agentes (OAuth 2.1 con PKCE y registro dinámico), que es lo que piden claude.ai
 * y los clientes que no dejan pegar una llave. Reglas:
 *   - Una conexión NO crea una identidad: entra como un agente que ya existe, con su oficio y su sistema.
 *   - Solo una persona con rol de dueño la aprueba, mirando qué aplicación es y a dónde vuelve.
 *   - Nada se guarda en claro: de códigos y fichas solo queda la huella.
 *   - Todo es de un solo uso o de vida corta, y se puede cortar desde el panel.
 */
import { Rechazo } from "./rechazo";

export const PREFIJO_FICHA = "cho_";
export const VIDA_CODIGO_MS = 5 * 60 * 1000;
export const VIDA_ACCESO_MS = 60 * 60 * 1000;
export const VIDA_CONEXION_DIAS = 90;
export const MAX_CLIENTES = 2000;
export const MAX_REGISTROS_POR_HORA = 10;
/** Si una ficha de renovación ya usada vuelve a llegar pasado este rato, alguien más la tiene: se corta la conexión. */
const GRACIA_REINTENTO_MS = 60 * 1000;
export const ALCANCE = "chatman";

const codificador = new TextEncoder();

/** Un error con la forma que el estándar pide (`error` + `error_description`). */
export class ErrorOAuth extends Error {
  constructor(readonly codigo: string, mensaje: string, readonly status = 400) {
    super(mensaje);
  }
}

export interface ClienteOAuth {
  id: string;
  nombre: string;
  redirecciones: string[];
  creado: string;
}

export interface Conexion {
  id: number;
  cliente: string;
  cliente_nombre: string;
  agente_id: number;
  aprobo: string;
  creada: string;
  vence: string;
  cortada: string;
  ultimo_uso: string;
}

export interface Fichas {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token: string;
  scope: string;
}

function aBase64Url(bytes: Uint8Array): string {
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(texto: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", codificador.encode(texto)));
}

async function huella(texto: string): Promise<string> {
  return [...(await sha256(texto))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function azar(prefijo: string): string {
  return prefijo + aBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

const esLocal = (nombre: string): boolean => nombre === "localhost" || nombre === "127.0.0.1" || nombre === "[::1]";

/**
 * Una dirección de vuelta válida: https a un sitio de verdad, o http solo a la propia máquina (así entran los
 * programas de escritorio). Sin fragmento ni usuario. Devuelve la dirección normalizada o null.
 */
export function redireccionValida(crudo: unknown): string | null {
  if (typeof crudo !== "string" || crudo.length > 300) return null;
  let url: URL;
  try {
    url = new URL(crudo);
  } catch {
    return null;
  }
  if (url.hash || url.username || url.password) return null;
  const local = esLocal(url.hostname);
  if (url.protocol === "https:" ? !local && !url.hostname.includes(".") : !(url.protocol === "http:" && local)) return null;
  return url.toString();
}

/** ¿La dirección pedida es una de las registradas? Exacta; a la propia máquina se le perdona el puerto (cambia en cada arranque). */
export function mismaRedireccion(registradas: readonly string[], pedida: string): boolean {
  const limpia = redireccionValida(pedida);
  if (!limpia) return false;
  if (registradas.includes(limpia)) return true;
  const sinPuerto = (texto: string): string | null => {
    const u = new URL(texto);
    if (!esLocal(u.hostname)) return null;
    u.port = "";
    return u.toString();
  };
  const mia = sinPuerto(limpia);
  return mia !== null && registradas.some((r) => sinPuerto(r) === mia);
}

/** El nombre que la aplicación dice tener. Es texto ajeno: sin signos raros y corto. */
function nombreDeCliente(crudo: unknown): string {
  const texto = typeof crudo === "string" ? crudo.replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) : "";
  return texto || "Aplicación sin nombre";
}

/** El reto PKCE: la aplicación demuestra, al canjear, que es la misma que empezó. Solo S256. */
export async function retoDe(verificador: string): Promise<string> {
  return aBase64Url(await sha256(verificador));
}

function aConexion(f: Record<string, unknown>): Conexion {
  return {
    id: Number(f.id), cliente: String(f.cliente), cliente_nombre: String(f.cliente_nombre), agente_id: Number(f.agente_id), aprobo: String(f.aprobo),
    creada: String(f.creada), vence: String(f.vence), cortada: String(f.cortada), ultimo_uso: String(f.ultimo_uso),
  };
}

export class Puerta {
  constructor(private readonly db: D1Database) {}

  /** Registro dinámico: una aplicación se presenta. Cualquiera puede hacerlo, por eso lleva freno y no da ningún permiso. */
  async registrar(dato: unknown, origen: string, ahora: Date): Promise<ClienteOAuth> {
    if (typeof dato !== "object" || dato === null || Array.isArray(dato)) throw new ErrorOAuth("invalid_client_metadata", "Se espera un objeto JSON.");
    const d = dato as Record<string, unknown>;
    const pedidas = Array.isArray(d.redirect_uris) ? d.redirect_uris : [];
    if (!pedidas.length || pedidas.length > 5) throw new ErrorOAuth("invalid_redirect_uri", "Van de una a cinco direcciones en redirect_uris.");
    const redirecciones: string[] = [];
    for (const una of pedidas) {
      const limpia = redireccionValida(una);
      if (!limpia) throw new ErrorOAuth("invalid_redirect_uri", "Cada redirect_uri es https, o http solo a localhost; sin fragmento.");
      if (!redirecciones.includes(limpia)) redirecciones.push(limpia);
    }
    const metodo = d.token_endpoint_auth_method;
    if (metodo !== undefined && metodo !== "none") throw new ErrorOAuth("invalid_client_metadata", "Chatman solo admite clientes públicos: token_endpoint_auth_method «none» (con PKCE).");
    const cuando = ahora.toISOString();
    const marca = (await huella(`origen-chatman:${origen}`)).slice(0, 24);
    const haceUnaHora = new Date(ahora.getTime() - 3600000).toISOString();
    const [recientes, total] = await Promise.all([
      this.db.prepare("SELECT COUNT(*) AS n FROM oauth_clientes WHERE origen = ? AND creado > ?").bind(marca, haceUnaHora).first<{ n: number }>(),
      this.db.prepare("SELECT COUNT(*) AS n FROM oauth_clientes").first<{ n: number }>(),
    ]);
    if ((recientes?.n ?? 0) >= MAX_REGISTROS_POR_HORA) throw new ErrorOAuth("too_many_requests", "Demasiados registros desde el mismo lugar. Espera una hora.", 429);
    if ((total?.n ?? 0) >= MAX_CLIENTES) throw new ErrorOAuth("temporarily_unavailable", "Chatman no admite más aplicaciones por ahora.", 503);
    const cliente: ClienteOAuth = { id: azar("chc_"), nombre: nombreDeCliente(d.client_name), redirecciones, creado: cuando };
    await this.db.prepare("INSERT INTO oauth_clientes (id, nombre, redirecciones, creado, origen) VALUES (?, ?, ?, ?, ?)").bind(cliente.id, cliente.nombre, JSON.stringify(redirecciones), cuando, marca).run();
    return cliente;
  }

  async cliente(id: string): Promise<ClienteOAuth | null> {
    if (!id || id.length > 120) return null;
    const f = await this.db.prepare("SELECT id, nombre, redirecciones, creado FROM oauth_clientes WHERE id = ? LIMIT 1").bind(id).first<Record<string, string>>();
    if (!f) return null;
    let redirecciones: string[] = [];
    try {
      redirecciones = JSON.parse(f.redirecciones) as string[];
    } catch {
      redirecciones = [];
    }
    return { id: f.id, nombre: f.nombre, redirecciones, creado: f.creado };
  }

  /** La persona dueña dijo que sí: nace la conexión y su código de un solo uso (cinco minutos). */
  async aprobar(datos: { cliente: ClienteOAuth; agenteId: number; redireccion: string; reto: string; aprobo: string }, ahora: Date): Promise<string> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(datos.reto)) throw new Rechazo("La aplicación no mandó un reto PKCE válido (S256). No se aprobó nada.");
    if (!mismaRedireccion(datos.cliente.redirecciones, datos.redireccion)) throw new Rechazo("La dirección de vuelta no es la que la aplicación registró. No se aprobó nada.");
    const cuando = ahora.toISOString();
    const conexion = await this.db
      .prepare("INSERT INTO oauth_conexiones (cliente, cliente_nombre, agente_id, aprobo, creada, vence) VALUES (?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(datos.cliente.id, datos.cliente.nombre, datos.agenteId, datos.aprobo.slice(0, 60), cuando, new Date(ahora.getTime() + VIDA_CONEXION_DIAS * 86400000).toISOString())
      .first<{ id: number }>();
    const codigo = azar("chk_");
    await this.db
      .prepare("INSERT INTO oauth_codigos (hash, conexion, cliente, redireccion, reto, vence) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(await huella(codigo), conexion!.id, datos.cliente.id, redireccionValida(datos.redireccion)!, datos.reto, new Date(ahora.getTime() + VIDA_CODIGO_MS).toISOString())
      .run();
    return codigo;
  }

  private async fichasNuevas(conexion: number, ahora: Date): Promise<Fichas> {
    const acceso = azar(PREFIJO_FICHA);
    const renovar = azar("chr_");
    const fin = (await this.db.prepare("SELECT vence FROM oauth_conexiones WHERE id = ?").bind(conexion).first<{ vence: string }>())!.vence;
    await this.db.batch([
      this.db.prepare("INSERT INTO oauth_fichas (hash, conexion, clase, vence) VALUES (?, ?, 'acceso', ?)").bind(await huella(acceso), conexion, new Date(ahora.getTime() + VIDA_ACCESO_MS).toISOString()),
      // La ficha de renovación vive lo que viva la conexión.
      this.db.prepare("INSERT INTO oauth_fichas (hash, conexion, clase, vence) VALUES (?, ?, 'renovar', ?)").bind(await huella(renovar), conexion, fin),
    ]);
    return { access_token: acceso, token_type: "Bearer", expires_in: VIDA_ACCESO_MS / 1000, refresh_token: renovar, scope: ALCANCE };
  }

  private async viva(id: number, ahora: Date): Promise<Conexion | null> {
    const f = await this.db.prepare("SELECT * FROM oauth_conexiones WHERE id = ? LIMIT 1").bind(id).first<Record<string, unknown>>();
    if (!f) return null;
    const c = aConexion(f);
    return c.cortada || c.vence <= ahora.toISOString() ? null : c;
  }

  /** Cambia el código por las fichas. El código vale una vez: si llega dos veces, alguien lo copió y la conexión se corta. */
  async canjear(datos: { codigo: string; cliente: string; redireccion: string; verificador: string }, ahora: Date): Promise<Fichas> {
    const invalido = new ErrorOAuth("invalid_grant", "El código no es válido, ya se usó o venció. Vuelve a conectar desde tu aplicación.");
    if (!datos.codigo || datos.codigo.length > 200 || !/^[A-Za-z0-9._~-]{43,128}$/.test(datos.verificador)) throw invalido;
    const hash = await huella(datos.codigo);
    const f = await this.db.prepare("SELECT * FROM oauth_codigos WHERE hash = ? LIMIT 1").bind(hash).first<Record<string, string | number>>();
    if (!f) throw invalido;
    if (f.usado) {
      await this.cortar(Number(f.conexion), "Chatman", ahora);
      throw invalido;
    }
    const mismaVuelta = redireccionValida(datos.redireccion) === f.redireccion;
    if (f.cliente !== datos.cliente || !mismaVuelta || String(f.vence) <= ahora.toISOString() || (await retoDe(datos.verificador)) !== f.reto) throw invalido;
    // Con condición: de dos canjes a la vez entra uno solo.
    const mio = await this.db.prepare("UPDATE oauth_codigos SET usado = ? WHERE hash = ? AND usado = '' RETURNING hash").bind(ahora.toISOString(), hash).first();
    if (!mio || !(await this.viva(Number(f.conexion), ahora))) throw invalido;
    return this.fichasNuevas(Number(f.conexion), ahora);
  }

  /** Renueva: la ficha de renovación se gasta y nace otra. Reusar una gastada corta la conexión (salvo un reintento inmediato). */
  async renovar(datos: { ficha: string; cliente: string }, ahora: Date): Promise<Fichas> {
    const invalido = new ErrorOAuth("invalid_grant", "La conexión ya no es válida. Vuelve a conectar desde tu aplicación.");
    if (!datos.ficha || datos.ficha.length > 200) throw invalido;
    const hash = await huella(datos.ficha);
    const f = await this.db.prepare("SELECT * FROM oauth_fichas WHERE hash = ? AND clase = 'renovar' LIMIT 1").bind(hash).first<Record<string, string | number>>();
    if (!f) throw invalido;
    const conexion = await this.viva(Number(f.conexion), ahora);
    if (!conexion || conexion.cliente !== datos.cliente || String(f.vence) <= ahora.toISOString()) throw invalido;
    if (f.usada) {
      if (String(f.usada) < new Date(ahora.getTime() - GRACIA_REINTENTO_MS).toISOString()) await this.cortar(conexion.id, "Chatman", ahora);
      throw invalido;
    }
    const mia = await this.db.prepare("UPDATE oauth_fichas SET usada = ? WHERE hash = ? AND usada = '' RETURNING hash").bind(ahora.toISOString(), hash).first();
    if (!mia) throw invalido;
    return this.fichasNuevas(conexion.id, ahora);
  }

  /** ¿De qué agente es esta ficha de acceso? null si no existe, venció o su conexión se cortó. */
  async agenteDeFicha(ficha: string, ahora: Date, yaCalculada?: string): Promise<{ agenteId: number; conexion: Conexion } | null> {
    if (!ficha.startsWith(PREFIJO_FICHA) || ficha.length > 200) return null;
    const f = await this.db.prepare("SELECT conexion, vence FROM oauth_fichas WHERE hash = ? AND clase = 'acceso' LIMIT 1").bind(yaCalculada ?? (await huella(ficha))).first<{ conexion: number; vence: string }>();
    if (!f || f.vence <= ahora.toISOString()) return null;
    const conexion = await this.viva(f.conexion, ahora);
    if (!conexion) return null;
    if (conexion.ultimo_uso < new Date(ahora.getTime() - 300000).toISOString()) await this.db.prepare("UPDATE oauth_conexiones SET ultimo_uso = ? WHERE id = ?").bind(ahora.toISOString(), conexion.id).run();
    return { agenteId: conexion.agente_id, conexion };
  }

  /** Las conexiones vivas, para mostrarlas junto a cada agente. */
  async conexiones(ahora: Date): Promise<Conexion[]> {
    // El vencimiento se mira aquí: con la hora dentro de la consulta, nunca servía lo ya leído (src/base_rapida.ts).
    const { results } = await this.db.prepare("SELECT * FROM oauth_conexiones WHERE cortada = '' ORDER BY id DESC LIMIT 600").all<Record<string, unknown>>();
    const hasta = ahora.toISOString();
    return results.filter((f) => String(f.vence) > hasta).slice(0, 200).map(aConexion);
  }

  /** Corta una conexión: sus fichas dejan de servir en ese instante. Devuelve la conexión si de verdad se cortó ahora. */
  async cortar(id: number, quien: string, ahora: Date): Promise<Conexion | null> {
    const f = await this.db.prepare("UPDATE oauth_conexiones SET cortada = ? WHERE id = ? AND cortada = '' RETURNING *").bind(`${ahora.toISOString()} ${quien.slice(0, 60)}`, id).first<Record<string, unknown>>();
    if (!f) return null;
    await this.db.prepare("DELETE FROM oauth_fichas WHERE conexion = ?").bind(id).run();
    return aConexion(f);
  }

  /** Al quitarle el acceso a un agente, sus conexiones se cortan también. */
  async cortarLasDe(agenteId: number, quien: string, ahora: Date): Promise<number> {
    const { results } = await this.db.prepare("SELECT id FROM oauth_conexiones WHERE agente_id = ? AND cortada = '' LIMIT 200").bind(agenteId).all<{ id: number }>();
    for (const c of results) await this.cortar(c.id, quien, ahora);
    return results.length;
  }

  /** La limpieza de cada hora: fuera lo vencido y las aplicaciones que se registraron y nunca se aprobaron. */
  async limpieza(ahora: Date): Promise<void> {
    const cuando = ahora.toISOString();
    const haceDosDias = new Date(ahora.getTime() - 2 * 86400000).toISOString();
    await this.db.batch([
      this.db.prepare("DELETE FROM oauth_fichas WHERE vence < ? OR (usada <> '' AND usada < ?)").bind(cuando, haceDosDias),
      this.db.prepare("DELETE FROM oauth_codigos WHERE vence < ?").bind(haceDosDias),
      // Una conexión que nadie canjeó (se aprobó y la aplicación nunca volvió) se cierra sola.
      this.db.prepare("UPDATE oauth_conexiones SET cortada = ? WHERE cortada = '' AND creada < ? AND id NOT IN (SELECT conexion FROM oauth_fichas)").bind(`${cuando} Chatman`, haceDosDias),
      this.db.prepare("DELETE FROM oauth_clientes WHERE creado < ? AND id NOT IN (SELECT cliente FROM oauth_conexiones WHERE cortada = '')").bind(haceDosDias),
    ]);
  }
}
