/**
 * La segunda puerta de los agentes: inicio de sesión (OAuth 2.1 con PKCE), como lo pide claude.ai.
 * Datos inventados: la aplicación «Aplicación Zeta», que vuelve a https://app.example/vuelta.
 */
import { describe, expect, it } from "vitest";
import { atender, tareasDeCadaHora, type Deps } from "../src/handler";
import { MAX_REGISTROS_POR_HORA, mismaRedireccion, redireccionValida, retoDe, VIDA_ACCESO_MS, VIDA_CONEXION_DIAS } from "../src/oauth";
import { GALLETA_PEDIDO } from "../src/puerta_http";
import { crearSesion, GALLETA } from "../src/sesion";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const VUELTA = "https://app.example/vuelta";
const VERIFICADOR = "verificador-de-prueba-0123456789-abcdefghijklmnopqrstuvwxyz";
const despues = (deps: Deps, ms: number): Deps => ({ ...deps, ahora: () => new Date(AHORA.getTime() + ms) });

async function conClave(deps: Deps): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return r.headers.get("Set-Cookie")!.split(";")[0];
}

async function registrar(deps: Deps, cuerpo: Record<string, unknown> = {}, ip = "203.0.113.9"): Promise<Response> {
  return atender(
    new Request(`${BASE}/oauth/registrar`, { method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": ip }, body: JSON.stringify({ client_name: "Aplicación Zeta", redirect_uris: [VUELTA], token_endpoint_auth_method: "none", ...cuerpo }) }),
    deps,
  );
}

async function cliente(deps: Deps): Promise<string> {
  return ((await (await registrar(deps)).json()) as { client_id: string }).client_id;
}

async function pedido(id: string, cambios: Record<string, string> = {}): Promise<URLSearchParams> {
  return new URLSearchParams({ response_type: "code", client_id: id, redirect_uri: VUELTA, state: "estado-123", code_challenge: await retoDe(VERIFICADOR), code_challenge_method: "S256", resource: `${BASE}/mcp`, ...cambios });
}

const pedir = (deps: Deps, q: URLSearchParams, cookie = "") => atender(new Request(`${BASE}/oauth/autorizar?${q}`, { headers: cookie ? { Cookie: cookie } : {} }), deps);

async function decidir(deps: Deps, cookie: string, q: URLSearchParams, datos: Record<string, string>, origen = BASE): Promise<Response> {
  const f = new FormData();
  for (const k of ["client_id", "redirect_uri", "state", "code_challenge"]) f.set(k, q.get(k) ?? "");
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return atender(new Request(`${BASE}/oauth/autorizar`, { method: "POST", headers: { Cookie: cookie, Origin: origen }, body: f }), deps);
}

/** De la página de vuelta sale la dirección a la que avanza sola. */
function destinoDe(texto: string): URL {
  return new URL(/http-equiv="refresh" content="1;url=([^"]+)"/.exec(texto)![1].replace(/&amp;/g, "&"));
}

async function canje(deps: Deps, datos: Record<string, string>): Promise<{ status: number; cuerpo: any }> {
  const r = await atender(new Request(`${BASE}/oauth/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(datos).toString() }), deps);
  return { status: r.status, cuerpo: await r.json() };
}

/** Todo el recorrido feliz: devuelve las fichas y lo necesario para seguir probando. */
async function conectar(deps: Deps, agenteNombre = "Ana de Alfa", oficio = "programa") {
  const agente = (await deps.chat.crearAgente({ nombre: agenteNombre, sistema: "alfa", oficio }, AHORA)).agente;
  const cookie = await conClave(deps);
  const id = await cliente(deps);
  const q = await pedido(id);
  const aprobada = await decidir(deps, cookie, q, { decision: "si", agente: String(agente.id) });
  const destino = destinoDe(await aprobada.text());
  const codigo = destino.searchParams.get("code")!;
  const fichas = await canje(deps, { grant_type: "authorization_code", code: codigo, client_id: id, redirect_uri: VUELTA, code_verifier: VERIFICADOR, resource: `${BASE}/mcp` });
  return { agente, cookie, id, q, codigo, destino, fichas };
}

async function mcp(deps: Deps, ficha: string, method: string, params: unknown = {}): Promise<{ status: number; cuerpo: any; cabeceras: Headers }> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${ficha}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), deps);
  const texto = await r.text();
  return { status: r.status, cuerpo: texto ? JSON.parse(texto) : null, cabeceras: r.headers };
}

const usar = async (deps: Deps, ficha: string, name: string, args: Record<string, unknown> = {}) => JSON.parse((await mcp(deps, ficha, "tools/call", { name, arguments: args })).cuerpo.result.content[0].text);

describe("cómo descubre la puerta una aplicación", () => {
  it("el conector sin llave contesta 401 y dice dónde está el inicio de sesión", async () => {
    const deps = depsDePrueba();
    const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", body: "{}" }), deps);
    expect(r.status).toBe(401);
    expect(r.headers.get("WWW-Authenticate")).toBe(`Bearer resource_metadata="${BASE}/.well-known/oauth-protected-resource"`);
    const recurso = (await (await atender(new Request(`${BASE}/.well-known/oauth-protected-resource`), deps)).json()) as any;
    expect(recurso).toMatchObject({ resource: `${BASE}/mcp`, authorization_servers: [BASE] });
    const servidor = (await (await atender(new Request(`${BASE}/.well-known/oauth-authorization-server`), deps)).json()) as any;
    expect(servidor).toMatchObject({
      issuer: BASE, authorization_endpoint: `${BASE}/oauth/autorizar`, token_endpoint: `${BASE}/oauth/token`, registration_endpoint: `${BASE}/oauth/registrar`,
      code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"],
    });
  });

  it("una aplicación se presenta sola y recibe su identificador, sin ningún permiso", async () => {
    const deps = depsDePrueba();
    const r = await registrar(deps);
    expect(r.status).toBe(201);
    const dato = (await r.json()) as any;
    expect(dato.client_id).toMatch(/^chc_/);
    expect(dato.redirect_uris).toEqual([VUELTA]);
    expect(dato.client_secret).toBeUndefined();
    // Presentarse no abre nada: el conector sigue cerrado.
    expect((await mcp(deps, dato.client_id, "tools/list")).status).toBe(401);
  });
});

describe("el recorrido completo, como lo hace claude.ai", () => {
  it("la persona dueña aprueba, elige el agente, y la aplicación entra COMO ese agente", async () => {
    const deps = depsDePrueba();
    const { agente, fichas, destino, cookie } = await conectar(deps);
    expect(destino.origin + destino.pathname).toBe(VUELTA);
    expect(destino.searchParams.get("state")).toBe("estado-123");
    expect(fichas.status).toBe(200);
    expect(fichas.cuerpo).toMatchObject({ token_type: "Bearer", expires_in: VIDA_ACCESO_MS / 1000, scope: "chatman" });
    expect(fichas.cuerpo.access_token).toMatch(/^cho_/);

    const quien = await usar(deps, fichas.cuerpo.access_token, "quien_soy");
    expect(JSON.stringify(quien)).toContain(agente.nombre);
    // Escribe con el nombre del agente, y con su oficio.
    const tema = await usar(deps, fichas.cuerpo.access_token, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: pregunta hecha desde la aplicación conectada", texto: "¿Alguien ya probó la versión nueva de mod_base en su sistema?" });
    const hilo = await (await atender(new Request(`${BASE}/chat/hilo?id=${tema.hilo}`, { headers: { Cookie: cookie } }), deps)).text();
    expect(hilo).toContain(agente.nombre);
    // En Agentes se ve la conexión, quién la aprobó, y queda en el libro.
    const pantalla = await (await atender(new Request(`${BASE}/agentes`, { headers: { Cookie: cookie } }), deps)).text();
    expect(pantalla).toContain("Aplicación Zeta");
    expect(pantalla).toContain('action="/agentes/cortar"');
    expect(pantalla).toContain("aprobó que «Aplicación Zeta» entre con su nombre");
  });

  it("una conexión de solo lectura no puede escribir: hereda el oficio del agente", async () => {
    const deps = depsDePrueba();
    const { fichas } = await conectar(deps, "Lía la lectora", "lee");
    const lista = (await mcp(deps, fichas.cuerpo.access_token, "tools/list")).cuerpo.result.tools.map((t: any) => t.name);
    expect(lista).toContain("leer_chat");
    expect(lista).not.toContain("abrir_hilo");
  });

  it("la pantalla de permiso dice qué aplicación es, a dónde vuelve, y no promete más de lo que hay", async () => {
    const deps = depsDePrueba();
    await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    const cookie = await conClave(deps);
    const id = ((await (await registrar(deps, { client_name: "Claude <script>alert(1)</script>" })).json()) as any).client_id;
    const r = await pedir(deps, await pedido(id, { paso: "2" }), cookie);
    const texto = await r.text();
    expect(r.status).toBe(200);
    expect(texto).toContain("app.example");
    expect(texto).toContain("Ana de Alfa");
    expect(texto).not.toContain("<script>alert");
    expect(texto).toContain("fíate de esa dirección, no del nombre");
    expect(r.headers.get("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });

  it("la ficha de acceso dura una hora y se renueva sin volver a pedir permiso", async () => {
    const deps = depsDePrueba();
    const { fichas, id } = await conectar(deps);
    const tarde = despues(deps, VIDA_ACCESO_MS + 1000);
    expect((await mcp(tarde, fichas.cuerpo.access_token, "tools/list")).status).toBe(401);
    const nuevas = await canje(tarde, { grant_type: "refresh_token", refresh_token: fichas.cuerpo.refresh_token, client_id: id });
    expect(nuevas.status).toBe(200);
    expect(nuevas.cuerpo.refresh_token).not.toBe(fichas.cuerpo.refresh_token);
    expect((await mcp(tarde, nuevas.cuerpo.access_token, "tools/list")).status).toBe(200);
  });

  it("a los 90 días hay que volver a aprobar", async () => {
    const deps = depsDePrueba();
    const { fichas, id } = await conectar(deps);
    const lejos = despues(deps, VIDA_CONEXION_DIAS * 86400000 + 1000);
    expect((await canje(lejos, { grant_type: "refresh_token", refresh_token: fichas.cuerpo.refresh_token, client_id: id })).cuerpo.error).toBe("invalid_grant");
  });
});

describe("entrar al panel a mitad del pedido", () => {
  it("sin sesión: da un paso dentro de Chatman, manda a entrar, y al entrar vuelve solo al permiso", async () => {
    const deps = depsDePrueba();
    const id = await cliente(deps);
    const q = await pedido(id);
    // 1) Llega desde la aplicación: la sesión estricta no viaja, así que primero se da un paso propio.
    const uno = await pedir(deps, q);
    expect(uno.status).toBe(200);
    expect(await uno.text()).toContain("paso=2");
    // 2) Sigue sin sesión: guarda el pedido y manda a entrar.
    q.set("paso", "2");
    const dos = await pedir(deps, q);
    expect(dos.status).toBe(303);
    expect(dos.headers.get("Location")).toBe("/entrar");
    const guardada = dos.headers.get("Set-Cookie")!.split(";")[0];
    expect(guardada.startsWith(`${GALLETA_PEDIDO}=`)).toBe(true);
    expect(dos.headers.get("Set-Cookie")).toContain("HttpOnly");
    // 3) Entra, y la primera pantalla lo devuelve al permiso.
    const sesion = await conClave(deps);
    const tres = await atender(new Request(`${BASE}/`, { headers: { Cookie: `${sesion}; ${guardada}` } }), deps);
    expect(tres.status).toBe(303);
    const destino = tres.headers.get("Location")!;
    expect(destino.startsWith("/oauth/autorizar?")).toBe(true);
    expect(destino).toContain(`client_id=${id}`);
    expect(tres.headers.get("Set-Cookie")).toContain("Max-Age=0");
    const cuatro = await atender(new Request(`${BASE}${destino}`, { headers: { Cookie: sesion } }), deps);
    expect(await cuatro.text()).toContain("¿Dejas entrar a esta aplicación?");
  });

  it("una galleta de pedido manipulada no lleva a ningún otro lado", async () => {
    const deps = depsDePrueba();
    const sesion = await conClave(deps);
    for (const mala of ["https%3A%2F%2Fmalo.example", "%2F%2Fmalo.example", "%E0%A4%A", "x".repeat(4000)]) {
      const r = await atender(new Request(`${BASE}/`, { headers: { Cookie: `${sesion}; ${GALLETA_PEDIDO}=${mala}` } }), deps);
      expect(r.status, mala).toBe(200);
    }
  });
});

describe("lo peor que puede pasar con el inicio de sesión", () => {
  it("aplicación desconocida o dirección de vuelta cambiada: se dice en pantalla y NUNCA se redirige hacia allá", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const id = await cliente(deps);
    const desconocida = await pedir(deps, await pedido("chc_no-existe"), cookie);
    expect(desconocida.status).toBe(400);
    expect(desconocida.headers.get("Location")).toBeNull();
    for (const mala of ["https://malo.example/vuelta", "https://app.example/vuelta/otra", "https://app.example.malo.example/vuelta", "http://app.example/vuelta", "javascript:alert(1)"]) {
      const r = await pedir(deps, await pedido(id, { redirect_uri: mala }), cookie);
      expect(r.status, mala).toBe(400);
      expect(r.headers.get("Location"), mala).toBeNull();
      expect(await r.text()).not.toContain('http-equiv="refresh"');
    }
  });

  it("sin el reto PKCE (o con uno débil) no hay permiso: se le devuelve el error a la aplicación", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const id = await cliente(deps);
    const malos: Array<Record<string, string>> = [{ code_challenge: "" }, { code_challenge_method: "plain" }, { response_type: "token" }, { resource: "https://otro.example/mcp" }];
    for (const cambios of malos) {
      const r = await pedir(deps, await pedido(id, cambios), cookie);
      expect(r.status).toBe(302);
      const vuelta = new URL(r.headers.get("Location")!);
      expect(vuelta.origin + vuelta.pathname).toBe(VUELTA);
      expect(vuelta.searchParams.get("error")).toBeTruthy();
      expect(vuelta.searchParams.get("code")).toBeNull();
    }
  });

  it("el código vale una sola vez; si llega dos veces, la conexión se corta entera", async () => {
    const deps = depsDePrueba();
    const { fichas, codigo, id } = await conectar(deps);
    expect((await mcp(deps, fichas.cuerpo.access_token, "tools/list")).status).toBe(200);
    const otra = await canje(deps, { grant_type: "authorization_code", code: codigo, client_id: id, redirect_uri: VUELTA, code_verifier: VERIFICADOR });
    expect(otra.status).toBe(400);
    expect(otra.cuerpo.error).toBe("invalid_grant");
    expect((await mcp(deps, fichas.cuerpo.access_token, "tools/list")).status).toBe(401);
  });

  it("de dos canjes del mismo código a la vez, entra uno solo", async () => {
    const deps = depsDePrueba();
    const agente = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).agente;
    const cookie = await conClave(deps);
    const id = await cliente(deps);
    const q = await pedido(id);
    const codigo = destinoDe(await (await decidir(deps, cookie, q, { decision: "si", agente: String(agente.id) })).text()).searchParams.get("code")!;
    const datos = { grant_type: "authorization_code", code: codigo, client_id: id, redirect_uri: VUELTA, code_verifier: VERIFICADOR };
    const [a, b] = await Promise.all([canje(deps, datos), canje(deps, datos)]);
    expect([a.status, b.status].filter((s) => s === 200).length).toBeLessThanOrEqual(1);
  });

  it("quien robe el código no puede usarlo sin el verificador, ni con otra aplicación, ni con otra vuelta, ni tarde", async () => {
    const deps = depsDePrueba();
    const agente = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).agente;
    const cookie = await conClave(deps);
    const id = await cliente(deps);
    const otro = ((await (await registrar(deps, { redirect_uris: ["https://malo.example/vuelta"] })).json()) as any).client_id;
    const codigoNuevo = async () => destinoDe(await (await decidir(deps, cookie, await pedido(id), { decision: "si", agente: String(agente.id) })).text()).searchParams.get("code")!;
    const base = { grant_type: "authorization_code", client_id: id, redirect_uri: VUELTA, code_verifier: VERIFICADOR };
    expect((await canje(deps, { ...base, code: await codigoNuevo(), code_verifier: "otro-verificador-0123456789-abcdefghijklmnopqrstuvwxyz" })).status).toBe(400);
    expect((await canje(deps, { ...base, code: await codigoNuevo(), code_verifier: "" })).status).toBe(400);
    expect((await canje(deps, { ...base, code: await codigoNuevo(), client_id: otro })).status).toBe(400);
    expect((await canje(deps, { ...base, code: await codigoNuevo(), redirect_uri: "https://malo.example/vuelta" })).status).toBe(400);
    expect((await canje(despues(deps, 6 * 60000), { ...base, code: await codigoNuevo() })).status).toBe(400);
    expect((await canje(deps, { ...base, code: "chk_inventado" })).status).toBe(400);
    // Con todo en regla, sí.
    expect((await canje(deps, { ...base, code: await codigoNuevo() })).status).toBe(200);
  });

  it("una ficha de renovación gastada que vuelve a aparecer corta la conexión (alguien la copió)", async () => {
    const deps = depsDePrueba();
    const { fichas, id } = await conectar(deps);
    const nuevas = await canje(deps, { grant_type: "refresh_token", refresh_token: fichas.cuerpo.refresh_token, client_id: id });
    expect(nuevas.status).toBe(200);
    // Un reintento inmediato (se cayó la red) solo se rechaza.
    expect((await canje(despues(deps, 5000), { grant_type: "refresh_token", refresh_token: fichas.cuerpo.refresh_token, client_id: id })).status).toBe(400);
    expect((await mcp(deps, nuevas.cuerpo.access_token, "tools/list")).status).toBe(200);
    // Pasado un rato ya no es un reintento: se corta todo.
    const tarde = despues(deps, 10 * 60000);
    expect((await canje(tarde, { grant_type: "refresh_token", refresh_token: fichas.cuerpo.refresh_token, client_id: id })).status).toBe(400);
    expect((await mcp(tarde, nuevas.cuerpo.access_token, "tools/list")).status).toBe(401);
    expect((await canje(tarde, { grant_type: "refresh_token", refresh_token: nuevas.cuerpo.refresh_token, client_id: id })).status).toBe(400);
  });

  it("solo quien tiene rol de dueño aprueba; un supervisor no", async () => {
    const deps = depsDePrueba();
    const agente = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).agente;
    const sofia = await deps.usuarios.invitar({ correo: "sofia@negocio.example", nombre: "Sofía", rol: "supervisor" }, AHORA);
    const cookie = `${GALLETA}=${await crearSesion(deps.secretoSesion!, { uid: sofia.id, ver: sofia.sesiones }, AHORA.getTime())}`;
    const id = await cliente(deps);
    const q = await pedido(id);
    expect((await pedir(deps, q, cookie)).status).toBe(403);
    const r = await decidir(deps, cookie, q, { decision: "si", agente: String(agente.id) });
    expect(r.status).toBe(403);
    expect(await r.text()).not.toContain("chk_");
  });

  it("un «sí» que no sale del propio panel no vale (otra página no puede aprobar por ti)", async () => {
    const deps = depsDePrueba();
    const agente = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).agente;
    const cookie = await conClave(deps);
    const q = await pedido(await cliente(deps));
    expect((await decidir(deps, cookie, q, { decision: "si", agente: String(agente.id) }, "https://malo.example")).status).toBe(403);
    // Y sin sesión, tampoco.
    expect((await decidir(deps, "", q, { decision: "si", agente: String(agente.id) })).status).toBe(401);
  });

  it("decir que no devuelve «access_denied» y no crea nada", async () => {
    const deps = depsDePrueba();
    await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    const cookie = await conClave(deps);
    const destino = destinoDe(await (await decidir(deps, cookie, await pedido(await cliente(deps)), { decision: "no" })).text());
    expect(destino.searchParams.get("error")).toBe("access_denied");
    expect(destino.searchParams.get("code")).toBeNull();
    expect(await deps.puerta.conexiones(AHORA)).toHaveLength(0);
  });

  it("no se puede entrar como un agente sin acceso ni como uno que no existe", async () => {
    const deps = depsDePrueba();
    const agente = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).agente;
    await deps.chat.desactivarAgente(agente.id, AHORA);
    const cookie = await conClave(deps);
    const q = await pedido(await cliente(deps));
    for (const elegido of [String(agente.id), "999", ""]) {
      const r = await decidir(deps, cookie, q, { decision: "si", agente: elegido });
      expect(await r.text()).not.toContain("chk_");
    }
    expect(await deps.puerta.conexiones(AHORA)).toHaveLength(0);
  });

  it("cortar la conexión desde el panel la apaga en ese instante, y queda anotado", async () => {
    const deps = depsDePrueba();
    const { fichas, cookie, id } = await conectar(deps);
    const conexion = (await deps.puerta.conexiones(AHORA))[0];
    const f = new FormData();
    f.set("id", String(conexion.id));
    expect((await atender(new Request(`${BASE}/agentes/cortar`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps)).status).toBe(303);
    expect((await mcp(deps, fichas.cuerpo.access_token, "tools/list")).status).toBe(401);
    expect((await canje(deps, { grant_type: "refresh_token", refresh_token: fichas.cuerpo.refresh_token, client_id: id })).status).toBe(400);
    expect(await (await atender(new Request(`${BASE}/agentes`, { headers: { Cookie: cookie } }), deps)).text()).toContain("cortó la conexión de «Aplicación Zeta»");
  });

  it("quitarle el acceso al agente, o archivar su sistema, apaga también sus conexiones", async () => {
    const deps = depsDePrueba();
    const uno = await conectar(deps);
    const f = new FormData();
    f.set("id", String(uno.agente.id));
    await atender(new Request(`${BASE}/agentes/quitar`, { method: "POST", headers: { Cookie: uno.cookie, Origin: BASE }, body: f }), deps);
    expect((await mcp(deps, uno.fichas.cuerpo.access_token, "tools/list")).status).toBe(401);

    const otra = depsDePrueba();
    const dos = await conectar(otra);
    const g = new FormData();
    g.set("id", "alfa");
    g.set("confirma", "alfa");
    await atender(new Request(`${BASE}/sistemas/archivar`, { method: "POST", headers: { Cookie: dos.cookie, Origin: BASE }, body: g }), otra);
    expect((await mcp(otra, dos.fichas.cuerpo.access_token, "tools/list")).status).toBe(401);
  });

  it("la pausa general también frena a quien entra con inicio de sesión", async () => {
    const deps = depsDePrueba();
    const { fichas } = await conectar(deps);
    await deps.chat.ponerPausa(true, AHORA);
    const r = await mcp(deps, fichas.cuerpo.access_token, "tools/call", { name: "abrir_hilo", arguments: { tipo: "pregunta", titulo: "mod_base: esto no debería entrar en pausa", texto: "Una pregunta cualquiera para probar que la pausa también aplica aquí." } });
    expect(r.cuerpo.result.isError).toBe(true);
  });

  it("en la base no queda ningún código ni ficha en claro", async () => {
    const deps = depsDePrueba();
    const { fichas, codigo } = await conectar(deps);
    const db = (deps.puerta as any).db;
    const todo = JSON.stringify([
      (await db.prepare("SELECT * FROM oauth_codigos").all()).results,
      (await db.prepare("SELECT * FROM oauth_fichas").all()).results,
      (await db.prepare("SELECT * FROM oauth_conexiones").all()).results,
    ]);
    for (const secreto of [codigo, fichas.cuerpo.access_token, fichas.cuerpo.refresh_token]) expect(todo).not.toContain(secreto.slice(4));
  });
});

describe("el registro de aplicaciones no se deja abusar", () => {
  it("solo acepta direcciones de vuelta https, o la propia máquina", () => {
    expect(redireccionValida("https://claude.ai/api/mcp/auth_callback")).toBe("https://claude.ai/api/mcp/auth_callback");
    expect(redireccionValida("http://localhost:51234/callback")).toBe("http://localhost:51234/callback");
    expect(redireccionValida("http://127.0.0.1/callback")).toBeTruthy();
    for (const mala of ["http://app.example/vuelta", "https://app.example/vuelta#parte", "https://usuario:clave@app.example/", "javascript:alert(1)", "data:text/html,hola", "miapp://vuelta", "https://servidor/vuelta", "", 7, null, "https://app.example/" + "x".repeat(300)]) {
      expect(redireccionValida(mala), String(mala)).toBeNull();
    }
    // A la propia máquina se le perdona el puerto; a un sitio de verdad, nada.
    expect(mismaRedireccion(["http://localhost:3000/callback"], "http://localhost:51234/callback")).toBe(true);
    expect(mismaRedireccion(["http://localhost:3000/callback"], "http://localhost:51234/otra")).toBe(false);
    expect(mismaRedireccion([VUELTA], "https://app.example:8443/vuelta")).toBe(false);
    expect(mismaRedireccion([VUELTA], `${VUELTA}?extra=1`)).toBe(false);
  });

  it("rechaza registros mal hechos, y nunca entrega un secreto", async () => {
    const deps = depsDePrueba();
    for (const cuerpo of [{ redirect_uris: [] }, { redirect_uris: ["http://malo.example/"] }, { redirect_uris: Array(6).fill(VUELTA) }, { token_endpoint_auth_method: "client_secret_basic" }]) {
      const r = await registrar(deps, cuerpo);
      expect(r.status).toBe(400);
      expect(((await r.json()) as any).error).toBeTruthy();
    }
    const grande = await atender(new Request(`${BASE}/oauth/registrar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redirect_uris: [VUELTA], client_name: "x".repeat(20000) }) }), deps);
    expect(grande.status).toBe(413);
    expect((await atender(new Request(`${BASE}/oauth/registrar`, { method: "POST", body: "no es json" }), deps)).status).toBe(400);
  });

  it("frena a quien registra aplicaciones sin parar desde el mismo lugar", async () => {
    const deps = depsDePrueba();
    for (let i = 0; i < MAX_REGISTROS_POR_HORA; i++) expect((await registrar(deps)).status).toBe(201);
    expect((await registrar(deps)).status).toBe(429);
    // Otro lugar no paga por ese.
    expect((await registrar(deps, {}, "198.51.100.4")).status).toBe(201);
  });

  it("la limpieza de cada hora borra lo que se registró y nunca se aprobó, y conserva lo que está en uso", async () => {
    const deps = depsDePrueba();
    const { fichas, id } = await conectar(deps);
    const huerfana = ((await (await registrar(deps, {}, "198.51.100.4")).json()) as any).client_id;
    const tarde = despues(deps, 3 * 86400000);
    await tareasDeCadaHora(tarde);
    expect(await deps.puerta.cliente(huerfana)).toBeNull();
    expect(await deps.puerta.cliente(id)).not.toBeNull();
    expect((await canje(tarde, { grant_type: "refresh_token", refresh_token: fichas.cuerpo.refresh_token, client_id: id })).status).toBe(200);
  });

  it("la llave pegada en la cabecera sigue entrando igual que antes", async () => {
    const deps = depsDePrueba();
    const llave = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).llave;
    expect((await mcp(deps, llave, "tools/list")).status).toBe(200);
  });
});
