/**
 * Las direcciones del inicio de sesión de los agentes (OAuth 2.1): lo que un cliente como claude.ai visita para
 * descubrir la puerta, presentarse, pedir permiso y cambiar su código por fichas. La lógica está en `oauth.ts`.
 */
import type { Chat } from "./chat";
import { ALCANCE, ErrorOAuth, mismaRedireccion, type Puerta } from "./oauth";
import { paginaEntrando } from "./paginas";
import type { Persona } from "./paginas_ajustes";
import { paginaAutorizar, paginaDeOAuth, paginaDeVuelta, type Pedido } from "./paginas_oauth";
import { Rechazo } from "./rechazo";
import { leerGalleta } from "./sesion";
import type { Sistema } from "./tipos";

export interface DepsPuerta {
  puerta: Puerta;
  chat: Chat;
  sistemas: readonly Sistema[];
  ahora: () => Date;
}

export const GALLETA_PEDIDO = "__Host-chatman_pedido";
const galletaDePedido = (valor: string, segundos: number): string => `${GALLETA_PEDIDO}=${valor}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${segundos}`;
export const GALLETA_PEDIDO_BORRADA = galletaDePedido("", 0);
const MAX_BYTES = 16 * 1024;

const ABIERTO = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization, MCP-Protocol-Version", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };

function json(dato: unknown, status = 200): Response {
  return new Response(JSON.stringify(dato), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", Pragma: "no-cache", "X-Content-Type-Options": "nosniff", ...ABIERTO } });
}

const falla = (e: ErrorOAuth): Response => json({ error: e.codigo, error_description: e.message }, e.status);

type Html = (cuerpo: string, status?: number, extra?: Record<string, string>) => Response;

/** Lo que cualquiera puede visitar sin sesión: el descubrimiento, el registro y el canje. Devuelve null si no es suyo. */
export async function oauthPublico(ruta: string, peticion: Request, url: URL, deps: DepsPuerta): Promise<Response | null> {
  const esSuya = ruta.startsWith("/.well-known/oauth-") || ruta === "/oauth/registrar" || ruta === "/oauth/token";
  if (!esSuya) return null;
  if (peticion.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...ABIERTO, "Access-Control-Max-Age": "86400" } });
  const origen = url.origin;

  if (ruta === "/.well-known/oauth-protected-resource" || ruta === "/.well-known/oauth-protected-resource/mcp") {
    return json({ resource: `${origen}/mcp`, authorization_servers: [origen], bearer_methods_supported: ["header"], scopes_supported: [ALCANCE], resource_name: "Chatman" });
  }
  if (ruta === "/.well-known/oauth-authorization-server" || ruta === "/.well-known/oauth-authorization-server/mcp") {
    return json({
      issuer: origen,
      authorization_endpoint: `${origen}/oauth/autorizar`,
      token_endpoint: `${origen}/oauth/token`,
      registration_endpoint: `${origen}/oauth/registrar`,
      response_types_supported: ["code"],
      response_modes_supported: ["query"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      scopes_supported: [ALCANCE],
    });
  }
  if (ruta.startsWith("/.well-known/")) return json({ error: "not_found" }, 404);

  if (peticion.method !== "POST") return json({ error: "invalid_request", error_description: "Se envía con POST." }, 405);
  if (Number(peticion.headers.get("Content-Length") ?? "0") > MAX_BYTES) return json({ error: "invalid_request", error_description: "La petición es demasiado grande." }, 413);
  const crudo = await peticion.text();
  if (crudo.length > MAX_BYTES) return json({ error: "invalid_request", error_description: "La petición es demasiado grande." }, 413);
  const ahora = deps.ahora();
  try {
    if (ruta === "/oauth/registrar") {
      let dato: unknown;
      try {
        dato = JSON.parse(crudo);
      } catch {
        throw new ErrorOAuth("invalid_client_metadata", "Se espera JSON.");
      }
      const cliente = await deps.puerta.registrar(dato, (peticion.headers.get("CF-Connecting-IP") ?? "desconocido").slice(0, 60), ahora);
      return json(
        {
          client_id: cliente.id, client_name: cliente.nombre, redirect_uris: cliente.redirecciones, token_endpoint_auth_method: "none",
          grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], scope: ALCANCE, client_id_issued_at: Math.floor(ahora.getTime() / 1000),
        },
        201,
      );
    }
    // El canje llega como formulario (así lo manda el estándar); se acepta también JSON.
    const c: Record<string, string> = {};
    if ((peticion.headers.get("Content-Type") ?? "").includes("json")) {
      try {
        for (const [k, v] of Object.entries(JSON.parse(crudo) as Record<string, unknown>)) if (typeof v === "string") c[k] = v;
      } catch {
        throw new ErrorOAuth("invalid_request", "Se espera un formulario.");
      }
    } else for (const [k, v] of new URLSearchParams(crudo)) c[k] = v;
    if (c.resource && !recursoValido(c.resource, origen)) throw new ErrorOAuth("invalid_target", "Estas fichas solo sirven para este Chatman.");
    if (c.grant_type === "authorization_code") {
      return json(await deps.puerta.canjear({ codigo: c.code ?? "", cliente: c.client_id ?? "", redireccion: c.redirect_uri ?? "", verificador: c.code_verifier ?? "" }, ahora));
    }
    if (c.grant_type === "refresh_token") return json(await deps.puerta.renovar({ ficha: c.refresh_token ?? "", cliente: c.client_id ?? "" }, ahora));
    throw new ErrorOAuth("unsupported_grant_type", "Chatman admite authorization_code y refresh_token.");
  } catch (error) {
    if (error instanceof ErrorOAuth) return falla(error);
    throw error;
  }
}

function recursoValido(recurso: string, origen: string): boolean {
  const limpio = recurso.replace(/\/+$/, "");
  return limpio === origen || limpio === `${origen}/mcp`;
}

/** Arma la dirección de vuelta a la aplicación con lo que haya que decirle. */
function vuelta(redireccion: string, datos: Record<string, string>): string {
  const u = new URL(redireccion);
  for (const [k, v] of Object.entries(datos)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

/**
 * La pantalla de permiso (GET) y la decisión (POST). `yo` es null si no hay sesión. Regla de oro: mientras no se sepa
 * que la aplicación y su dirección de vuelta son las registradas, NUNCA se redirige hacia ella.
 */
export async function autorizar(peticion: Request, url: URL, deps: DepsPuerta, yo: Persona | null, html: Html): Promise<Response> {
  const esEnvio = peticion.method === "POST";
  let p: Record<string, string> = {};
  if (esEnvio) {
    try {
      for (const [k, v] of (await peticion.formData()).entries()) if (typeof v === "string") p[k] = v;
    } catch {
      p = {};
    }
  } else if (peticion.method === "GET") p = Object.fromEntries(url.searchParams);
  else return html(paginaDeOAuth("No se pudo conectar", "Esa forma de llegar no es válida."), 405);

  const cliente = await deps.puerta.cliente(p.client_id ?? "");
  if (!cliente) return html(paginaDeOAuth("No se pudo conectar", "Chatman no conoce esa aplicación. Quita el conector en tu aplicación y agrégalo de nuevo."), 400);
  const redireccion = p.redirect_uri ?? "";
  if (!mismaRedireccion(cliente.redirecciones, redireccion)) return html(paginaDeOAuth("No se pudo conectar", "La dirección de vuelta no es la que esa aplicación registró. No se hizo nada."), 400);
  const estado = (p.state ?? "").slice(0, 500);
  const pedido: Pedido = { client_id: cliente.id, redirect_uri: redireccion, state: estado, code_challenge: p.code_challenge ?? "" };

  // De aquí en adelante la aplicación es la registrada: un pedido mal hecho ya se le puede devolver.
  const devolver = (codigo: string, detalle: string): Response => new Response(null, { status: 302, headers: { Location: vuelta(redireccion, { error: codigo, error_description: detalle, state: estado }), "Cache-Control": "no-store" } });
  if (!esEnvio) {
    if ((p.response_type ?? "") !== "code") return devolver("unsupported_response_type", "Chatman solo admite response_type=code.");
    if (!/^[A-Za-z0-9_-]{43}$/.test(pedido.code_challenge) || (p.code_challenge_method ?? "") !== "S256") return devolver("invalid_request", "Falta el reto PKCE con S256.");
    if (p.resource && !recursoValido(p.resource, url.origin)) return devolver("invalid_target", "Ese recurso no es este Chatman.");
  }

  if (!yo) {
    if (esEnvio) return html(paginaDeOAuth("Tu sesión se cerró", "Entra al panel y vuelve a conectar desde tu aplicación."), 401);
    // La sesión del panel es estricta y no viaja en una visita que empezó en otro sitio: se da un paso dentro del
    // propio Chatman y se mira otra vez.
    if (p.paso !== "2") {
      const otra = new URL(url);
      otra.searchParams.set("paso", "2");
      return html(paginaEntrando(otra.pathname + otra.search));
    }
    // De verdad no hay sesión: se guarda el pedido diez minutos y se manda a entrar; al entrar, vuelve aquí solo.
    const guardado = new URL(url);
    guardado.searchParams.delete("paso");
    const valor = encodeURIComponent(guardado.search);
    if (valor.length > 3000) return html(paginaDeOAuth("No se pudo conectar", "El pedido de la aplicación es demasiado largo."), 400);
    return new Response(null, { status: 303, headers: { Location: "/entrar", "Set-Cookie": galletaDePedido(valor, 600), "Cache-Control": "no-store" } });
  }

  if (yo.rol !== "dueno") return html(paginaDeOAuth("Eso lo aprueba la persona dueña", "Conectar una aplicación le da la identidad de un agente. Solo quien tiene rol de dueño puede aprobarlo."), 403, { "Set-Cookie": GALLETA_PEDIDO_BORRADA });
  const ahora = deps.ahora();
  const agentes = (await deps.chat.agentes()).filter((a) => a.activo);
  const pantalla = (error?: string): Response => html(paginaAutorizar({ cliente, pedido, agentes, sistemas: deps.sistemas, error }), error ? 400 : 200, { "Set-Cookie": GALLETA_PEDIDO_BORRADA });
  if (!esEnvio) return pantalla();

  if (p.decision !== "si") return html(paginaDeVuelta("No se conectó", `${cliente.nombre} no recibió ningún permiso.`, vuelta(redireccion, { error: "access_denied", state: estado })));
  const agente = agentes.find((a) => a.id === Number(p.agente));
  if (!agente) return pantalla("Elige con qué agente entra la aplicación.");
  let codigo: string;
  try {
    codigo = await deps.puerta.aprobar({ cliente, agenteId: agente.id, redireccion, reto: pedido.code_challenge, aprobo: yo.nombre }, ahora);
  } catch (error) {
    if (error instanceof Rechazo) return pantalla(error.message);
    throw error;
  }
  await deps.chat.anotarEvento(agente.nombre, `${yo.nombre} aprobó que «${cliente.nombre}» entre con su nombre (vuelve a ${new URL(redireccion).host}).`, ahora);
  return html(paginaDeVuelta("Conexión aprobada", `${cliente.nombre} ya puede entrar como ${agente.nombre}. Puedes cortarla cuando quieras en Agentes.`, vuelta(redireccion, { code: codigo, state: estado })));
}

/** Tras entrar al panel: si había un pedido de conexión esperando, se vuelve a él. */
export function pedidoPendiente(peticion: Request): string | null {
  const valor = leerGalleta(peticion.headers.get("Cookie"), GALLETA_PEDIDO);
  if (!valor) return null;
  try {
    const busqueda = decodeURIComponent(valor);
    return busqueda.startsWith("?") && busqueda.length < 3000 ? `/oauth/autorizar${busqueda}` : null;
  } catch {
    return null;
  }
}
