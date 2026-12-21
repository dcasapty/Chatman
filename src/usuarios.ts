/**
 * Las personas que entran al panel. Entran con su cuenta de Google, y solo si alguien con rol de dueño las invitó
 * antes con ese mismo correo: tener una cuenta de Google no basta.
 */
import { tituloLlano } from "./chat";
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
    const [persona, agente] = await Promise.all([
      this.db.prepare("SELECT 1 AS hay FROM usuarios WHERE lower(nombre) = lower(?) AND id <> ?").bind(nombre, salvoId).first(),
      this.db.prepare("SELECT 1 AS hay FROM agentes WHERE lower(nombre) = lower(?)").bind(nombre).first(),
    ]);
    if (persona || agente) throw new Rechazo("Ya hay alguien (persona o agente) con ese nombre. Los nombres no se repiten, para saber siempre quién dijo qué.");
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
    await this.nombreLibre(nombre, id);
    await this.db.prepare("UPDATE usuarios SET nombre = ?, tema = ?, inicio = ? WHERE id = ?").bind(nombre, datos.tema, datos.inicio, id).run();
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

  /** El tema de quien entra con la clave de emergencia (no tiene fila propia). */
  async temaDeClave(): Promise<Tema> {
    const f = await this.db.prepare("SELECT valor FROM ajustes WHERE clave = 'tema_clave'").first<{ valor: string }>();
    return (TEMAS as readonly string[]).includes(f?.valor ?? "") ? (f!.valor as Tema) : "auto";
  }

  async guardarTemaDeClave(tema: string): Promise<void> {
    if (!(TEMAS as readonly string[]).includes(tema)) throw new Rechazo("El tema es automático, claro u oscuro.");
    await this.db.prepare("INSERT INTO ajustes (clave, valor) VALUES ('tema_clave', ?) ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor").bind(tema).run();
  }

  /**
   * La primera persona dueña: si todavía no hay ninguna y quien entra con Google es el correo declarado en el
   * secreto DUENO_CORREO, se crea sola. Es la única cuenta que nace sin invitación.
   */
  async primerDueno(correo: string, nombre: string, ahora: Date): Promise<Usuario | null> {
    const hay = await this.db.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE rol = 'dueno'").first<{ n: number }>();
    if (hay?.n) return null;
    let firma = nombreLimpio(nombre.replace(/[<>@]/g, " ").slice(0, 40) || "Persona dueña");
    try {
      await this.nombreLibre(firma);
    } catch {
      firma = "Persona dueña";
    }
    // «OR IGNORE»: si dos entradas llegan a la vez, la segunda no revienta.
    await this.db.prepare("INSERT OR IGNORE INTO usuarios (correo, nombre, rol, creado) VALUES (?, ?, 'dueno', ?)").bind(correo, firma, ahora.toISOString()).run();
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
