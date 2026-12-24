/**
 * Las personas que entran al panel. Entran con su cuenta de Google, y solo si alguien con rol de dueño las invitó
 * antes con ese mismo correo: tener una cuenta de Google no basta.
 */
import { DONDE_FIRMA, tituloLlano } from "./chat";
import { Rechazo } from "./rechazo";
import { firmar, iguales } from "./sesion";

export const ROLES = ["dueno", "supervisor", "lector"] as const;
export const TEMAS = ["auto", "claro", "oscuro"] as const;
export const INICIOS = ["/", "/chat"] as const;
export type Rol = (typeof ROLES)[number];
export type Tema = (typeof TEMAS)[number];

export interface Usuario {
  id: number;
  correo: string;
  nombre: string;
  rol: Rol;
  activo: boolean;
  tema: Tema;
  inicio: string;
  creado: string;
  ultimo_ingreso: string;
  sesiones: number;
}

/** Quien entra con la clave de emergencia (CLAVE_PANEL): tiene rol de dueño y no es una fila de la tabla. */
export const NOMBRE_DE_CLAVE = "Dueño";
/** Para comprobar un nombre: «es el de quien entra con la clave», que no tiene fila en la tabla. */
const DE_CLAVE = -1;

/** La foto de una persona: dónde está guardada, de qué tipo es y con qué nombre firma. */
export interface Cara {
  id: number;
  nombre: string;
  clave: string;
  tipo: string;
}

/** Lo que una persona firma en el panel: lo mismo que un agente, pero en sus filas, y lo que decidió. */
const DONDE_FIRMA_UNA_PERSONA: ReadonlyArray<[tabla: string, columna: string, extra: string]> = [
  ...DONDE_FIRMA.map(([tabla, columna, extra]): [string, string, string] => [tabla, columna, extra.replace("<>", "=")]),
  ["propuestas", "decidio", ""], ["mejoras", "decidio", ""], ["lecciones", "retirada_por", ""],
];

function aUsuario(f: Record<string, unknown>): Usuario {
  return {
    id: Number(f.id), correo: String(f.correo), nombre: String(f.nombre), rol: f.rol as Rol, activo: Number(f.activo) === 1,
    tema: f.tema as Tema, inicio: String(f.inicio), creado: String(f.creado), ultimo_ingreso: String(f.ultimo_ingreso), sesiones: Number(f.sesiones),
  };
}

function correoLimpio(valor: string): string {
  const correo = valor.trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/.test(correo)) throw new Rechazo("Ese correo no parece un correo.");
  return correo;
}

function nombreLimpio(valor: string): string {
  const nombre = valor.trim().replace(/\s+/g, " ");
  if (nombre.length < 2 || nombre.length > 40) throw new Rechazo("El nombre va de 2 a 40 letras.");
  if (/[<>@]/.test(nombre)) throw new Rechazo("El nombre no lleva signos como < > o @.");
  return nombre;
}

export class Usuarios {
  constructor(private readonly db: D1Database) {}

  async lista(): Promise<Usuario[]> {
    const { results } = await this.db.prepare("SELECT * FROM usuarios ORDER BY activo DESC, rol, nombre").all<Record<string, unknown>>();
    return results.map(aUsuario);
  }

  async porId(id: number): Promise<Usuario | null> {
    const f = await this.db.prepare("SELECT * FROM usuarios WHERE id = ?").bind(id).first<Record<string, unknown>>();
    return f ? aUsuario(f) : null;
  }

  async porCorreo(correo: string): Promise<Usuario | null> {
    const f = await this.db.prepare("SELECT * FROM usuarios WHERE correo = ?").bind(correo.trim().toLowerCase()).first<Record<string, unknown>>();
    return f ? aUsuario(f) : null;
  }

  /** Nadie firma igual que otro: ni dos personas, ni una persona y un agente. */
  private async nombreLibre(nombre: string, salvoId = 0): Promise<void> {
    if (tituloLlano(nombre) === tituloLlano(NOMBRE_DE_CLAVE)) throw new Rechazo("Ese nombre está reservado para la entrada de emergencia.");
    const [persona, agente, deClave] = await Promise.all([
      this.db.prepare("SELECT 1 AS hay FROM usuarios WHERE lower(nombre) = lower(?) AND id <> ?").bind(nombre, salvoId).first(),
      this.db.prepare("SELECT 1 AS hay FROM agentes WHERE lower(nombre) = lower(?) OR instr(nombres_antes, ?) > 0").bind(nombre, `\n${nombre.toLowerCase()}\n`).first(),
      salvoId === DE_CLAVE ? null : this.nombreDeClave(),
    ]);
    if (persona || agente || (deClave && tituloLlano(deClave) === tituloLlano(nombre))) throw new Rechazo("Ya hay alguien (persona o agente) con ese nombre. Los nombres no se repiten, para saber siempre quién dijo qué.");
  }

  async invitar(datos: { correo: string; nombre: string; rol: string }, ahora: Date): Promise<Usuario> {
    const correo = correoLimpio(datos.correo);
    const nombre = nombreLimpio(datos.nombre);
    if (!(ROLES as readonly string[]).includes(datos.rol)) throw new Rechazo("El rol es dueño, supervisor o lector.");
    if (await this.porCorreo(correo)) throw new Rechazo("Ese correo ya está invitado.");
    await this.nombreLibre(nombre);
    await this.db.prepare("INSERT INTO usuarios (correo, nombre, rol, creado) VALUES (?, ?, ?, ?)").bind(correo, nombre, datos.rol, ahora.toISOString()).run();
    return (await this.porCorreo(correo))!;
  }

  /** Cambia el rol o el acceso. Nunca deja el panel sin un dueño activo. */
  async cambiar(id: number, cambios: { rol?: string; activo?: boolean }): Promise<void> {
    const usuario = await this.porId(id);
    if (!usuario) throw new Rechazo("Esa persona no existe.");
    const rol = cambios.rol ?? usuario.rol;
    if (!(ROLES as readonly string[]).includes(rol)) throw new Rechazo("El rol es dueño, supervisor o lector.");
    const activo = cambios.activo ?? usuario.activo;
    if (usuario.rol === "dueno" && usuario.activo && (rol !== "dueno" || !activo)) {
      const otros = await this.db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'dueno' AND activo = 1 AND id <> ?").bind(id).first<{ n: number }>();
      if (!otros?.n) throw new Rechazo("Es la única persona con rol de dueño. Nombra a otra antes de quitarle el rol o el acceso.");
    }
    // Al cambiar su rol o su acceso se cierran sus sesiones abiertas: lo nuevo vale desde ya.
    await this.db.prepare("UPDATE usuarios SET rol = ?, activo = ?, sesiones = sesiones + 1 WHERE id = ?").bind(rol, activo ? 1 : 0, id).run();
  }

  async cerrarSesiones(id: number): Promise<void> {
    await this.db.prepare("UPDATE usuarios SET sesiones = sesiones + 1 WHERE id = ?").bind(id).run();
  }

  async guardarPerfil(id: number, datos: { nombre: string; tema: string; inicio: string }): Promise<void> {
    const nombre = nombreLimpio(datos.nombre);
    if (!(TEMAS as readonly string[]).includes(datos.tema)) throw new Rechazo("El tema es automático, claro u oscuro.");
    if (!(INICIOS as readonly string[]).includes(datos.inicio)) throw new Rechazo("La pantalla de entrada es Inicio o Chat.");
    const antes = await this.porId(id);
    if (!antes) throw new Rechazo("Esa persona no existe.");
    if (nombre !== antes.nombre) await this.nombreLibre(nombre, id);
    const [r] = await this.db.batch([
      this.db.prepare("UPDATE usuarios SET nombre = ?, tema = ?, inicio = ? WHERE id = ? AND nombre = ?").bind(nombre, datos.tema, datos.inicio, id, antes.nombre),
      ...this.firmarIgualTodo(antes.nombre, nombre, "SELECT 1 FROM usuarios WHERE id = ? AND nombre = ?", [id, nombre]),
    ]);
    if (!r.meta.changes) throw new Rechazo("Tu nombre cambió desde otra pantalla mientras lo editabas. Vuelve a abrir Ajustes y revisa.");
  }

  /** El nombre es la firma: si cambia, cambia en todo lo que esa persona escribió. Si no, sus mensajes parecerían de otra. */
  private firmarIgualTodo(antes: string, nombre: string, siempreQue: string, datos: readonly unknown[]): D1PreparedStatement[] {
    if (antes === nombre) return [];
    return DONDE_FIRMA_UNA_PERSONA.map(([tabla, columna, extra]) =>
      this.db.prepare(`UPDATE OR REPLACE ${tabla} SET ${columna} = ? WHERE ${columna} = ?${extra} AND EXISTS (${siempreQue})`).bind(nombre, antes, ...datos),
    );
  }

  /** Cómo firma quien entra con la clave. Mientras no se ponga un nombre, firma «Dueño». */
  async nombreDeClave(): Promise<string> {
    return (await this.db.prepare("SELECT valor FROM ajustes WHERE clave = 'nombre_clave'").first<{ valor: string }>())?.valor || NOMBRE_DE_CLAVE;
  }

  /** Vacío o «Dueño» = volver a firmar «Dueño». */
  async guardarNombreDeClave(crudo: string): Promise<void> {
    const nombre = nombreLimpio(crudo.trim() || NOMBRE_DE_CLAVE);
    const antes = await this.nombreDeClave();
    if (nombre === antes) return;
    if (nombre !== NOMBRE_DE_CLAVE) await this.nombreLibre(nombre, DE_CLAVE);
    const [r] = await this.db.batch([
      this.db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('nombre_clave', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor WHERE valor = ?").bind(nombre, antes),
      ...this.firmarIgualTodo(antes, nombre, "SELECT 1 FROM ajustes WHERE clave = 'nombre_clave' AND valor = ?", [nombre]),
    ]);
    if (!r.meta.changes) throw new Rechazo("Tu nombre cambió desde otra pantalla mientras lo editabas. Vuelve a abrir Ajustes y revisa.");
  }

  /** Las personas que pusieron su foto. */
  async caras(): Promise<Cara[]> {
    const [fotos, personas, deClave] = await Promise.all([
      this.db.prepare("SELECT clave, valor FROM ajustes WHERE clave >= 'foto_persona_' AND clave < 'foto_persona`' AND valor <> '' LIMIT 200").all<{ clave: string; valor: string }>(),
      this.db.prepare("SELECT id, nombre FROM usuarios ORDER BY id LIMIT 200").all<{ id: number; nombre: string }>(),
      this.nombreDeClave(),
    ]);
    return fotos.results.flatMap((f) => {
      const id = Number(f.clave.slice("foto_persona_".length));
      const nombre = id === 0 ? deClave : personas.results.find((p) => p.id === id)?.nombre;
      const [tipo, clave] = f.valor.split(" ");
      return nombre && clave ? [{ id, nombre, clave, tipo }] : [];
    });
  }

  /** Pone (o quita, con la clave vacía) la foto de una persona. Devuelve la clave de la anterior, para borrarla del depósito. */
  async ponerFoto(id: number, foto: { clave: string; tipo: string }): Promise<string> {
    const donde = `foto_persona_${id}`;
    const antes = (await this.db.prepare("SELECT valor FROM ajustes WHERE clave = ?").bind(donde).first<{ valor: string }>())?.valor ?? "";
    const valor = foto.clave ? `${foto.tipo} ${foto.clave}` : "";
    if (valor === antes) return "";
    const r = await this.db.prepare("INSERT INTO ajustes (clave, valor) VALUES (?, ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor WHERE valor = ?").bind(donde, valor, antes).run();
    if (!r.meta.changes) throw new Rechazo("Tu foto cambió desde otra pantalla al mismo tiempo. Vuelve a abrir Ajustes y revisa.");
    return antes.split(" ")[1] ?? "";
  }

  async marcarIngreso(id: number, ahora: Date): Promise<void> {
    await this.db.prepare("UPDATE usuarios SET ultimo_ingreso = ? WHERE id = ?").bind(ahora.toISOString(), id).run();
  }

  /** La vuelta de la entrada de emergencia: al subirla se cierran todas las sesiones abiertas con la clave. */
  async vueltaDeClave(): Promise<number> {
    return Number((await this.db.prepare("SELECT valor FROM ajustes WHERE clave = 'vuelta_clave'").first<{ valor: string }>())?.valor ?? 0) || 0;
  }

  async cerrarSesionesDeClave(): Promise<void> {
    await this.db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('vuelta_clave', '1') ON CONFLICT (clave) DO UPDATE SET valor = CAST(valor AS INTEGER) + 1").run();
  }

  /** El tema de quien entra con la clave (no tiene fila propia). */
  async temaDeClave(): Promise<Tema> {
    const f = await this.db.prepare("SELECT valor FROM ajustes WHERE clave = 'tema_clave'").first<{ valor: string }>();
    return (TEMAS as readonly string[]).includes(f?.valor ?? "") ? (f!.valor as Tema) : "auto";
  }

  async guardarTemaDeClave(tema: string): Promise<void> {
    if (!(TEMAS as readonly string[]).includes(tema)) throw new Rechazo("El tema es automático, claro u oscuro.");
    await this.db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('tema_clave', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(tema).run();
  }

  /**
   * La primera persona dueña: quien entra con Google con el correo declarado en el secreto DUENO_CORREO. Es la única
   * cuenta que nace sin invitación, y nace UNA vez: queda apuntado con qué correo (`dueno_declarado`), así cambiar el
   * secreto después no crea otra. Que ya haya más personas con rol de dueño no la frena: las pudo invitar ella misma.
   *
   * Es la misma persona que hasta hoy entraba con la clave: se queda con el nombre, la foto y el tema que ya tenía, y la
   * entrada con la clave vuelve a llamarse «Dueño». Si no, tendría dos perfiles y no podría usar su propio nombre.
   */
  async primerDueno(correo: string, nombre: string, ahora: Date): Promise<Usuario | null> {
    // Dos entradas a la vez: la segunda encuentra la cuenta que creó la primera.
    if (await this.db.prepare("SELECT 1 AS hay FROM ajustes WHERE clave = 'dueno_declarado'").first()) return this.porCorreo(correo);
    const [deClave, tema] = await Promise.all([this.nombreDeClave(), this.temaDeClave()]);
    let firma = deClave;
    if (deClave === NOMBRE_DE_CLAVE) {
      firma = nombreLimpio(nombre.replace(/[<>@]/g, " ").slice(0, 40) || "Persona dueña");
      try {
        await this.nombreLibre(firma);
      } catch {
        firma = "Persona dueña";
      }
    }
    // Todo o nada. «OR IGNORE»: si dos entradas llegan a la vez, la segunda no revienta ni mueve nada otra vez.
    const suya = "SELECT id FROM usuarios WHERE correo = ? AND nombre = ?";
    await this.db.batch([
      this.db.prepare("INSERT OR IGNORE INTO ajustes (clave, valor) VALUES ('dueno_declarado', ?)").bind(correo),
      this.db
        .prepare("INSERT OR IGNORE INTO usuarios (correo, nombre, rol, tema, creado) SELECT ?, ?, 'dueno', ?, ? WHERE EXISTS (SELECT 1 FROM ajustes WHERE clave = 'dueno_declarado' AND valor = ?)")
        .bind(correo, firma, tema, ahora.toISOString(), correo),
      this.db
        .prepare(`INSERT OR IGNORE INTO ajustes (clave, valor) SELECT 'foto_persona_' || u.id, f.valor FROM usuarios u JOIN ajustes f ON f.clave = 'foto_persona_0' WHERE f.valor <> '' AND u.id = (${suya})`)
        .bind(correo, firma),
      this.db.prepare(`DELETE FROM ajustes WHERE (clave = 'foto_persona_0' OR (clave = 'nombre_clave' AND valor = ?)) AND EXISTS (${suya})`).bind(firma, correo, firma),
    ]);
    return this.porCorreo(correo);
  }
}

// ------------------------------------------------------------------ Entrar con Google

export const GALLETA_GOOGLE = "__Host-chatman-google";
export const PLAZO_GOOGLE_MS = 10 * 60 * 1000;
const EMISORES = ["https://accounts.google.com", "accounts.google.com"];

export interface Google {
  clienteId: string;
  secreto: string;
}

function azar(bytes = 24): string {
  let binario = "";
  for (const b of crypto.getRandomValues(new Uint8Array(bytes))) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function reto(verificador: string): Promise<string> {
  let binario = "";
  for (const b of new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verificador)))) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Arma la ida a Google y la galleta que permitirá reconocer la vuelta (dura 10 minutos y va firmada). */
export async function idaAGoogle(google: Google, origen: string, clavePanel: string, ahoraMs: number): Promise<{ direccion: string; galleta: string }> {
  const estado = azar();
  const unaVez = azar();
  const verificador = azar(40);
  const cuerpo = `${estado}.${unaVez}.${verificador}.${ahoraMs + PLAZO_GOOGLE_MS}`;
  const parametros = new URLSearchParams({
    client_id: google.clienteId, redirect_uri: `${origen}/entrar/google/vuelta`, response_type: "code", scope: "openid email profile",
    state: estado, nonce: unaVez, code_challenge: await reto(verificador), code_challenge_method: "S256", prompt: "select_account",
  });
  return {
    direccion: `https://accounts.google.com/o/oauth2/v2/auth?${parametros.toString()}`,
    // Lax, no Strict: la vuelta llega desde Google y tiene que traer esta galleta.
    galleta: `${GALLETA_GOOGLE}=${cuerpo}.${await firmar(clavePanel, `google-chatman:${cuerpo}`)}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${PLAZO_GOOGLE_MS / 1000}`,
  };
}

export const GALLETA_GOOGLE_BORRADA = `${GALLETA_GOOGLE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export interface Identidad {
  correo: string;
  nombre: string;
}

/** Un fallo al entrar con Google. El mensaje se le muestra a la persona. */
export class EntradaFallida extends Error {}

/**
 * La vuelta de Google: comprueba que la vuelta es la respuesta a NUESTRA ida, cambia el código por la identidad
 * hablando directo con Google, y devuelve el correo solo si Google dice que está verificado.
 */
export async function vueltaDeGoogle(
  d: { google: Google; origen: string; clavePanel: string; ahoraMs: number; traer: typeof fetch },
  parametros: URLSearchParams,
  galleta: string | undefined,
): Promise<Identidad> {
  const partes = (galleta ?? "").split(".");
  if (partes.length !== 5) throw new EntradaFallida("La entrada con Google caducó. Vuelve a intentarlo.");
  const [estado, unaVez, verificador, vence, firma] = partes;
  const cuerpo = `${estado}.${unaVez}.${verificador}.${vence}`;
  if (!(await iguales(firma, await firmar(d.clavePanel, `google-chatman:${cuerpo}`))) || !(Number(vence) > d.ahoraMs))
    throw new EntradaFallida("La entrada con Google caducó. Vuelve a intentarlo.");
  const codigo = parametros.get("code") ?? "";
  if (!codigo || !(await iguales(parametros.get("state") ?? "", estado))) throw new EntradaFallida("La respuesta de Google no corresponde a esta entrada. Vuelve a intentarlo.");

  let datos: { id_token?: unknown };
  try {
    const respuesta = await d.traer("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        code: codigo, client_id: d.google.clienteId, client_secret: d.google.secreto, redirect_uri: `${d.origen}/entrar/google/vuelta`,
        grant_type: "authorization_code", code_verifier: verificador,
      }).toString(),
      signal: AbortSignal.timeout(10000),
    });
    if (!respuesta.ok) throw new Error(`http ${respuesta.status}`);
    datos = (await respuesta.json()) as { id_token?: unknown };
  } catch {
    throw new EntradaFallida("Google no confirmó la entrada. Vuelve a intentarlo en un momento.");
  }
  // El comprobante llega directo de Google por un canal cifrado, así que su contenido es de fiar; igual se revisa
  // que sea para esta aplicación, de esta entrada, vigente y con el correo verificado.
  let c: Record<string, unknown>;
  try {
    const medio = String(datos.id_token).split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    c = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(medio), (x) => x.charCodeAt(0)))) as Record<string, unknown>;
  } catch {
    throw new EntradaFallida("Google no confirmó la entrada. Vuelve a intentarlo en un momento.");
  }
  const vigente = typeof c.exp === "number" && c.exp * 1000 > d.ahoraMs;
  if (!EMISORES.includes(String(c.iss)) || c.aud !== d.google.clienteId || c.nonce !== unaVez || !vigente)
    throw new EntradaFallida("La respuesta de Google no corresponde a esta entrada. Vuelve a intentarlo.");
  if (c.email_verified !== true || typeof c.email !== "string") throw new EntradaFallida("Google dice que ese correo no está verificado.");
  return { correo: c.email.trim().toLowerCase(), nombre: typeof c.name === "string" ? c.name : "" };
}
