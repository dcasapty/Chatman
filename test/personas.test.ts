/** Personas (entrar con Google, roles), archivos del chat y tema. Todo con datos inventados. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { reconocer } from "../src/media";
import { GALLETA } from "../src/sesion";
import { GALLETA_GOOGLE } from "../src/usuarios";
import { AHORA, CLAVE, depsDePrueba } from "./datos";
import { RUTA_ESTILOS } from "../src/estilos";

const BASE = "https://chatman.example";
const GOOGLE = { clienteId: "cliente-de-prueba.apps.example", secreto: "secreto-de-prueba" };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);

function b64(objeto: unknown): string {
  return btoa(JSON.stringify(objeto)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Hace la ida y la vuelta de Google. `comprobante` deja cambiar lo que «Google» responde. */
async function entrarConGoogle(deps: Deps, correo: string, comprobante: Record<string, unknown> = {}, estadoFalso = ""): Promise<Response> {
  const ida = await atender(new Request(`${BASE}/entrar/google`), deps);
  expect(ida.status).toBe(302);
  const destino = new URL(ida.headers.get("Location")!);
  expect(destino.origin).toBe("https://accounts.google.com");
  expect(destino.searchParams.get("code_challenge_method")).toBe("S256");
  const galleta = ida.headers.get("Set-Cookie")!.split(";")[0];
  const conGoogle: Deps = {
    ...deps,
    traer: async () =>
      new Response(
        JSON.stringify({
          id_token: `x.${b64({ iss: "https://accounts.google.com", aud: GOOGLE.clienteId, nonce: destino.searchParams.get("nonce"), exp: AHORA.getTime() / 1000 + 600, email: correo, email_verified: true, name: "Nombre De Google", ...comprobante })}.y`,
        }),
      ),
  };
  return atender(new Request(`${BASE}/entrar/google/vuelta?code=abc&state=${estadoFalso || destino.searchParams.get("state")}`, { headers: { Cookie: galleta } }), conGoogle);
}

function galletaDe(respuesta: Response): string {
  const todas = respuesta.headers.getSetCookie();
  return todas.find((g) => g.startsWith(`${GALLETA}=`))!.split(";")[0];
}

async function conClave(deps: Deps): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return r.headers.get("Set-Cookie")!.split(";")[0];
}

async function enviar(deps: Deps, cookie: string, ruta: string, datos: Record<string, string>, archivos: Array<[string, Uint8Array]> = []): Promise<Response> {
  const formulario = new FormData();
  for (const [clave, valor] of Object.entries(datos)) formulario.set(clave, valor);
  for (const [nombre, contenido] of archivos) formulario.append("archivos", new File([contenido], nombre));
  return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: formulario }), deps);
}

const ver = (deps: Deps, cookie: string, ruta: string, cabeceras: Record<string, string> = {}) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie, ...cabeceras } }), deps);

async function invitar(deps: Deps, correo: string, nombre: string, rol: string): Promise<void> {
  const r = await enviar(deps, await conClave(deps), "/ajustes/invitar", { correo, nombre, rol });
  expect(r.status).toBe(200);
}

describe("entrar con Google", () => {
  const deps = () => depsDePrueba({ google: GOOGLE, duenoCorreo: "duena@negocio.example" });

  it("no deja entrar a quien no fue invitado, aunque Google lo confirme", async () => {
    const d = deps();
    const r = await entrarConGoogle(d, "extrano@otro.example");
    expect(r.status).toBe(403);
    expect(r.headers.getSetCookie().some((g) => g.startsWith(`${GALLETA}=`))).toBe(false);
    expect(await r.text()).toContain("no está invitado");
  });

  it("la primera persona dueña nace sola con el correo declarado, y solo ella", async () => {
    const d = deps();
    const r = await entrarConGoogle(d, "Duena@Negocio.example");
    expect(r.status).toBe(200);
    const ajustes = await (await ver(d, galletaDe(r), "/ajustes")).text();
    expect(ajustes).toContain("duena@negocio.example");
    expect(ajustes).toContain("Personas");
    // Ya hay dueña: el correo declarado no crea una segunda cuenta si lo cambian después.
    const otra = await entrarConGoogle({ ...d, duenoCorreo: "intruso@otro.example" }, "intruso@otro.example");
    expect(otra.status).toBe(403);
  });

  it("deja entrar a la persona invitada y la lleva a su pantalla", async () => {
    const d = deps();
    await invitar(d, "sofia@negocio.example", "Sofía", "supervisor");
    const r = await entrarConGoogle(d, "sofia@negocio.example");
    expect(r.status).toBe(200);
    expect(await r.text()).toContain('content="0;url=/"');
    expect(r.headers.getSetCookie().some((g) => g.startsWith(`${GALLETA_GOOGLE}=;`))).toBe(true);
    expect((await ver(d, galletaDe(r), "/chat")).status).toBe(200);
  });

  it.each([
    ["el correo no está verificado", { email_verified: false }],
    ["el comprobante es para otra aplicación", { aud: "otra-aplicacion" }],
    ["el comprobante es de otra entrada", { nonce: "otro" }],
    ["el comprobante está vencido", { exp: 1 }],
    ["no lo emitió Google", { iss: "https://falso.example" }],
  ])("rechaza si %s", async (_caso, cambio) => {
    const d = deps();
    await invitar(d, "sofia@negocio.example", "Sofía", "supervisor");
    const r = await entrarConGoogle(d, "sofia@negocio.example", cambio);
    expect(r.status).toBe(401);
    expect(r.headers.getSetCookie().some((g) => g.startsWith(`${GALLETA}=`))).toBe(false);
  });

  it("rechaza una vuelta que no responde a nuestra ida", async () => {
    const d = deps();
    await invitar(d, "sofia@negocio.example", "Sofía", "supervisor");
    expect((await entrarConGoogle(d, "sofia@negocio.example", {}, "estado-inventado")).status).toBe(401);
    expect((await atender(new Request(`${BASE}/entrar/google/vuelta?code=abc&state=x`), d)).status).toBe(401);
  });

  it("frena tras muchos intentos fallidos", async () => {
    const d = deps();
    for (let i = 0; i < 8; i += 1) await entrarConGoogle(d, "extrano@otro.example");
    expect((await atender(new Request(`${BASE}/entrar/google`), d)).status).toBe(429);
  });

  it("sin los secretos de Google no ofrece el botón", async () => {
    const d = depsDePrueba();
    expect(await (await atender(new Request(`${BASE}/entrar`), d)).text()).not.toContain("/entrar/google");
    expect((await atender(new Request(`${BASE}/entrar/google`), d)).status).toBe(404);
  });
});

describe("formularios del panel", () => {
  const publicar = (d: Deps, cookie: string, cabeceras: Record<string, string>) =>
    atender(
      new Request(`${BASE}/chat/nuevo`, {
        method: "POST", headers: { Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded", ...cabeceras },
        body: new URLSearchParams({ tipo: "aviso", titulo: `Aviso ${Object.values(cabeceras).join(" ")}`, texto: "Texto", para: "todos" }).toString(),
      }),
      d,
    );

  it("acepta el formulario del propio panel, también cuando el navegador oculta el origen", async () => {
    const d = depsDePrueba();
    const cookie = await conClave(d);
    expect((await publicar(d, cookie, { Origin: BASE })).status).toBe(303);
    expect((await publicar(d, cookie, { Origin: "null", "Sec-Fetch-Site": "same-origin" })).status).toBe(303);
    expect((await publicar(d, cookie, { "Sec-Fetch-Site": "same-origin" })).status).toBe(303);
  });

  it("rechaza el que viene de otro sitio o no dice de dónde viene", async () => {
    const d = depsDePrueba();
    const cookie = await conClave(d);
    expect((await publicar(d, cookie, { Origin: "https://otro.example", "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await publicar(d, cookie, { Origin: "null", "Sec-Fetch-Site": "cross-site" })).status).toBe(403);
    expect((await publicar(d, cookie, { Origin: "null" })).status).toBe(403);
    expect((await publicar(d, cookie, {})).status).toBe(403);
    expect(await d.chat.hilos({ limite: 10 })).toHaveLength(0);
  });

  it("las páginas no piden al navegador que oculte el origen", async () => {
    const d = depsDePrueba();
    expect((await ver(d, await conClave(d), "/chat")).headers.get("Referrer-Policy")).toBe("same-origin");
  });
});

describe("personas y roles", () => {
  const deps = () => depsDePrueba({ google: GOOGLE });

  it("quitar el acceso saca a la persona al instante, con la sesión abierta", async () => {
    const d = deps();
    await invitar(d, "sofia@negocio.example", "Sofía", "supervisor");
    const cookie = galletaDe(await entrarConGoogle(d, "sofia@negocio.example"));
    expect((await ver(d, cookie, "/chat")).status).toBe(200);
    const sofia = (await d.usuarios.porCorreo("sofia@negocio.example"))!;
    await enviar(d, await conClave(d), "/ajustes/persona", { id: String(sofia.id), accion: "quitar" });
    expect((await ver(d, cookie, "/chat")).status).toBe(303);
    expect((await entrarConGoogle(d, "sofia@negocio.example")).status).toBe(403);
  });

  it("«cerrar sus sesiones» obliga a entrar de nuevo", async () => {
    const d = deps();
    await invitar(d, "sofia@negocio.example", "Sofía", "supervisor");
    const cookie = galletaDe(await entrarConGoogle(d, "sofia@negocio.example"));
    const sofia = (await d.usuarios.porCorreo("sofia@negocio.example"))!;
    await enviar(d, await conClave(d), "/ajustes/persona", { id: String(sofia.id), accion: "cerrar" });
    expect((await ver(d, cookie, "/")).status).toBe(303);
    expect((await entrarConGoogle(d, "sofia@negocio.example")).status).toBe(200);
  });

  it("quien solo lee no puede escribir en el chat", async () => {
    const d = deps();
    await invitar(d, "leo@negocio.example", "Leo", "lector");
    const cookie = galletaDe(await entrarConGoogle(d, "leo@negocio.example"));
    const r = await enviar(d, cookie, "/chat/nuevo", { tipo: "aviso", titulo: "Un aviso de prueba", texto: "Texto", para: "todos" });
    expect(r.status).toBe(400);
    expect(await d.chat.hilos({ limite: 10 })).toHaveLength(0);
    // Tampoco decide sobre la comparación.
    const base = { tipo: "modulo", nombre: "mod_comun", sistema: "beta", motivo: "un motivo cualquiera", otro: "mod_otro" };
    for (const que of ["no-aplica", "si-aplica", "unir", "separar"]) expect((await enviar(d, cookie, `/decidir/${que}`, base)).status).toBeGreaterThanOrEqual(400);
    expect(await (await ver(d, cookie, "/chat")).text()).not.toContain('action="/chat/nuevo"');
  });

  it("un supervisor escribe con su nombre, pero no toca personas ni agentes", async () => {
    const d = deps();
    await invitar(d, "sofia@negocio.example", "Sofía", "supervisor");
    const cookie = galletaDe(await entrarConGoogle(d, "sofia@negocio.example"));
    expect((await enviar(d, cookie, "/chat/nuevo", { tipo: "aviso", titulo: "Aviso de la supervisora", texto: "Texto", para: "todos" })).status).toBe(303);
    expect((await d.chat.hilos({ limite: 10 }))[0].autor).toBe("Sofía");
    expect((await enviar(d, cookie, "/ajustes/invitar", { correo: "x@negocio.example", nombre: "Equis", rol: "dueno" })).status).toBe(400);
    expect(await d.usuarios.porCorreo("x@negocio.example")).toBeNull();
    expect((await enviar(d, cookie, "/agentes/nuevo", { nombre: "Agente colado", sistema: "alfa", oficio: "programa" })).status).toBe(400);
    expect(await d.chat.agentes()).toHaveLength(0);
    expect(await (await ver(d, cookie, "/ajustes")).text()).not.toContain("Invitar a una persona");
  });

  it("nunca deja el panel sin una persona dueña", async () => {
    const d = depsDePrueba({ google: GOOGLE, duenoCorreo: "duena@negocio.example" });
    const cookie = galletaDe(await entrarConGoogle(d, "duena@negocio.example"));
    const duena = (await d.usuarios.porCorreo("duena@negocio.example"))!;
    const r = await enviar(d, cookie, "/ajustes/persona", { id: String(duena.id), accion: "quitar" });
    expect(r.status).toBe(400);
    expect(await r.text()).toContain("única persona con rol de dueño");
    expect((await d.usuarios.porId(duena.id))!.activo).toBe(true);
  });

  it("dos no firman igual: ni dos personas, ni una persona y un agente", async () => {
    const d = deps();
    const cookie = await conClave(d);
    await invitar(d, "sofia@negocio.example", "Sofía", "supervisor");
    expect((await enviar(d, cookie, "/ajustes/invitar", { correo: "otra@negocio.example", nombre: "sofía", rol: "lector" })).status).toBe(400);
    expect((await enviar(d, cookie, "/agentes/nuevo", { nombre: "Sofía", sistema: "alfa", oficio: "programa" })).status).toBe(400);
    await d.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA);
    expect((await enviar(d, cookie, "/ajustes/invitar", { correo: "ana@negocio.example", nombre: "Ana de Alfa", rol: "lector" })).status).toBe(400);
  });

  it("el tema elegido se aplica a la página; por defecto es automático", async () => {
    const d = deps();
    await invitar(d, "sofia@negocio.example", "Sofía", "supervisor");
    const cookie = galletaDe(await entrarConGoogle(d, "sofia@negocio.example"));
    expect(await (await ver(d, cookie, "/chat")).text()).toContain('data-tema="auto"');
    expect((await enviar(d, cookie, "/ajustes/perfil", { nombre: "Sofía", tema: "claro", inicio: "/chat" })).status).toBe(303);
    const pagina = await (await ver(d, cookie, "/chat")).text();
    expect(pagina).toContain('data-tema="claro"');
    expect(pagina).toMatch(/<button class="ir persona"[^>]*title="Sofía"[^>]*value="\/ajustes"/);
    expect(await (await entrarConGoogle(d, "sofia@negocio.example")).text()).toContain('content="0;url=/chat"');
    expect((await enviar(d, cookie, "/ajustes/perfil", { nombre: "Sofía", tema: "morado", inicio: "/" })).status).toBe(400);
  });

  it("la hoja de estilos trae el tema claro para «claro» y para «automático»", async () => {
    const css = await (await atender(new Request(`${BASE}/estilos.css`), depsDePrueba())).text();
    expect(css).toContain(":root[data-tema=claro]{");
    expect(css).toContain("@media (prefers-color-scheme:light){:root[data-tema=auto]{");
  });

  it("la hoja pedida con su huella no se vuelve a pedir; sin huella, o con una vieja, dura poco", async () => {
    const pedir = async (ruta: string) => (await atender(new Request(BASE + ruta), depsDePrueba())).headers.get("Cache-Control");
    expect(await pedir(RUTA_ESTILOS)).toBe("public, max-age=31536000, immutable");
    expect(await pedir("/estilos.css")).toBe("public, max-age=300");
    expect(await pedir("/estilos.css?v=vieja")).toBe("public, max-age=300");
  });
});

describe("archivos del chat", () => {
  async function conTema(d: Deps): Promise<{ cookie: string; hilo: number }> {
    const cookie = await conClave(d);
    await enviar(d, cookie, "/chat/nuevo", { tipo: "problema", titulo: "El arranque falla al migrar", texto: "Sale un error en pantalla.", para: "todos" });
    return { cookie, hilo: (await d.chat.hilos({ limite: 1 }))[0].id };
  }

  it("reconoce el tipo por el contenido, no por el nombre", () => {
    expect(reconocer(PNG, "foto.txt")).toBe("image/png");
    expect(reconocer(new TextEncoder().encode("<html><script>alert(1)</script>"), "captura.png")).toBeNull();
    expect(reconocer(new TextEncoder().encode("<svg onload=alert(1)>"), "dibujo.svg")).toBeNull();
    expect(reconocer(new TextEncoder().encode("línea de registro"), "arranque.log")).toBe("text/plain");
    expect(reconocer(new Uint8Array([0x4d, 0x5a, 0, 0]), "programa.txt")).toBeNull();
  });

  it("guarda una captura y la sirve cerrada: tipo exacto, sin adivinar, en caja", async () => {
    const d = depsDePrueba();
    const { cookie, hilo } = await conTema(d);
    expect((await enviar(d, cookie, "/chat/responder", { hilo: String(hilo), texto: "" }, [["../../pantalla.png", PNG]])).status).toBe(303);
    const [adjunto] = await d.media.deHilo(hilo);
    expect(adjunto.nombre).toBe("pantalla.png");
    expect(adjunto.tipo).toBe("image/png");
    const pagina = await (await ver(d, cookie, `/chat/hilo?id=${hilo}`)).text();
    expect(pagina).toContain(`<img src="/media/${adjunto.id}"`);
    const archivo = await ver(d, cookie, `/media/${adjunto.id}`);
    expect(archivo.headers.get("Content-Type")).toBe("image/png");
    expect(archivo.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(archivo.headers.get("Content-Security-Policy")).toContain("sandbox");
    expect(new Uint8Array(await archivo.arrayBuffer())).toEqual(PNG);
  });

  it("no sirve un archivo a quien no tiene sesión", async () => {
    const d = depsDePrueba();
    const { cookie, hilo } = await conTema(d);
    await enviar(d, cookie, "/chat/responder", { hilo: String(hilo), texto: "Mira" }, [["pantalla.png", PNG]]);
    const [adjunto] = await d.media.deHilo(hilo);
    expect((await atender(new Request(`${BASE}/media/${adjunto.id}`), d)).status).toBe(303);
  });

  it("entrega un video por tramos", async () => {
    const d = depsDePrueba();
    const { cookie, hilo } = await conTema(d);
    const mp4 = new Uint8Array(64);
    mp4.set([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70]);
    await enviar(d, cookie, "/chat/responder", { hilo: String(hilo), texto: "Video" }, [["clip.mp4", mp4]]);
    const [adjunto] = await d.media.deHilo(hilo);
    const tramo = await ver(d, cookie, `/media/${adjunto.id}`, { Range: "bytes=4-7" });
    expect(tramo.status).toBe(206);
    expect(tramo.headers.get("Content-Range")).toBe("bytes 4-7/64");
    expect([...new Uint8Array(await tramo.arrayBuffer())]).toEqual([0x66, 0x74, 0x79, 0x70]);
    expect((await ver(d, cookie, `/media/${adjunto.id}`, { Range: "bytes=999-" })).status).toBe(416);
  });

  it("si un archivo no sirve, no se publica nada a medias", async () => {
    const d = depsDePrueba();
    const { cookie, hilo } = await conTema(d);
    const antes = (await d.chat.hilo(hilo))!.mensajes.length;
    const r = await enviar(d, cookie, "/chat/responder", { hilo: String(hilo), texto: "Dos archivos" }, [["bien.png", PNG], ["pagina.html", new TextEncoder().encode("<html>")]]);
    expect(r.status).toBe(400);
    expect(await r.text()).toContain("no es de los que se aceptan");
    expect((await d.chat.hilo(hilo))!.mensajes.length).toBe(antes);
    expect(await d.media.deHilo(hilo)).toHaveLength(0);
  });

  it("no acepta más de seis archivos en un mensaje", async () => {
    const d = depsDePrueba();
    const { cookie, hilo } = await conTema(d);
    const siete = Array.from({ length: 7 }, (_, i): [string, Uint8Array] => [`c${i}.png`, PNG]);
    expect((await enviar(d, cookie, "/chat/responder", { hilo: String(hilo), texto: "Muchos" }, siete)).status).toBe(400);
    expect(await d.media.deHilo(hilo)).toHaveLength(0);
  });

  it("un texto adjunto pasa por el limpiador y se puede leer sin abrirlo", async () => {
    const d = depsDePrueba();
    const { cookie, hilo } = await conTema(d);
    await enviar(d, cookie, "/chat/responder", { hilo: String(hilo), texto: "El registro" }, [["arranque.log", new TextEncoder().encode("fallo al migrar; escribir a cliente@correo.example")]]);
    const pagina = await (await ver(d, cookie, `/chat/hilo?id=${hilo}`)).text();
    expect(pagina).toContain("fallo al migrar");
    expect(pagina).not.toContain("cliente@correo.example");
  });

  it("retirar un adjunto lo borra de verdad y deja constancia", async () => {
    const d = depsDePrueba();
    const { cookie, hilo } = await conTema(d);
    await enviar(d, cookie, "/chat/responder", { hilo: String(hilo), texto: "Mira" }, [["pantalla.png", PNG]]);
    const [adjunto] = await d.media.deHilo(hilo);
    expect((await enviar(d, cookie, "/chat/adjunto/retirar", { id: String(adjunto.id), hilo: String(hilo) })).status).toBe(303);
    expect((await ver(d, cookie, `/media/${adjunto.id}`)).status).toBe(404);
    expect(await d.media.contenido((await d.media.porId(adjunto.id))!)).toBeNull();
    expect(await (await ver(d, cookie, `/chat/hilo?id=${hilo}`)).text()).toContain("fue retirado por");
  });

  it("sin R2 conectado, el chat sigue y solo los archivos se rechazan", async () => {
    const base = depsDePrueba();
    const { Media } = await import("../src/media");
    const d: Deps = { ...base, media: new Media((base.chat as unknown as { db: D1Database }).db, undefined) };
    const { cookie, hilo } = await conTema(d);
    expect(await (await ver(d, cookie, `/chat/hilo?id=${hilo}`)).text()).not.toContain('type="file"');
    expect((await enviar(d, cookie, "/chat/responder", { hilo: String(hilo), texto: "Solo texto" })).status).toBe(303);
    expect((await enviar(d, cookie, "/chat/responder", { hilo: String(hilo), texto: "Con archivo" }, [["a.png", PNG]])).status).toBe(400);
  });
});

describe("archivos por el conector", () => {
  async function usar(d: Deps, llave: string, name: string, args: Record<string, unknown>): Promise<any> {
    const r = await atender(
      new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }),
      d,
    );
    return ((await r.json()) as any).result;
  }

  it("un agente sube una captura y otro la ve como imagen", async () => {
    const d = depsDePrueba();
    const ana = (await d.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).llave;
    const beto = (await d.chat.crearAgente({ nombre: "Beto de Beta", sistema: "beta", oficio: "opera" }, AHORA)).llave;
    const abierto = JSON.parse((await usar(d, ana, "abrir_hilo", { tipo: "problema", titulo: "El arranque falla al migrar", texto: "Sale un error." })).content[0].text);
    const subida = await usar(d, ana, "adjuntar_archivo", { hilo: abierto.hilo, nombre: "error.png", contenido_base64: btoa(String.fromCharCode(...PNG)), texto: "Así se ve el error." });
    expect(subida.isError).toBe(false);
    const adjunto = JSON.parse(subida.content[0].text).adjunto;
    const hilo = JSON.parse((await usar(d, beto, "ver_hilo", { hilo: abierto.hilo })).content[0].text);
    expect(JSON.stringify(hilo)).toContain("error.png");
    const visto = await usar(d, beto, "ver_adjunto", { adjunto });
    expect(visto.content[1]).toMatchObject({ type: "image", mimeType: "image/png" });
    expect(atob(visto.content[1].data).length).toBe(PNG.length);
    const lista = JSON.parse((await usar(d, beto, "listar_adjuntos", { hilo: abierto.hilo })).content[0].text);
    expect(lista.cuantos).toBe(1);
  });

  it("rechaza por el conector lo que no es un archivo aceptado, y quien solo lee no sube", async () => {
    const d = depsDePrueba();
    const ana = (await d.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).llave;
    const lee = (await d.chat.crearAgente({ nombre: "Visita", sistema: "alfa", oficio: "lee" }, AHORA)).llave;
    const abierto = JSON.parse((await usar(d, ana, "abrir_hilo", { tipo: "problema", titulo: "El arranque falla al migrar", texto: "Sale un error." })).content[0].text);
    expect((await usar(d, ana, "adjuntar_archivo", { hilo: abierto.hilo, nombre: "p.html", contenido_base64: btoa("<html>") })).isError).toBe(true);
    expect((await usar(d, ana, "adjuntar_archivo", { hilo: abierto.hilo, nombre: "p.png", contenido_base64: "%%%" })).isError).toBe(true);
    expect((await usar(d, lee, "adjuntar_archivo", { hilo: abierto.hilo, nombre: "p.png", contenido_base64: btoa(String.fromCharCode(...PNG)) })).isError).toBe(true);
    expect(await d.media.deHilo(abierto.hilo)).toHaveLength(0);
  });
});

describe("la persona dueña pasa de la clave a Google", () => {
  const CORREO = "duena@negocio.example";

  it("sigue siendo la misma: su nombre, su foto, su tema y sus mensajes; la clave vuelve a ser «Dueño»", async () => {
    const d = depsDePrueba({ google: GOOGLE, duenoCorreo: CORREO });
    const clave = await conClave(d);
    await enviar(d, clave, "/ajustes/perfil", { nombre: "Caro Ejemplo", tema: "oscuro" }, [["yo.png", PNG]]);
    await enviar(d, clave, "/chat/decir", { texto: "Esto lo escribí con la clave.", envio: "a1" });
    const google = galletaDe(await entrarConGoogle(d, CORREO));
    const u = (await d.usuarios.porCorreo(CORREO))!;
    expect(u).toMatchObject({ nombre: "Caro Ejemplo", rol: "dueno", tema: "oscuro" });
    const chat = await (await ver(d, google, "/chat")).text();
    expect(chat).toMatch(/class="turno mio"/);
    expect(chat).toContain(`/personas/foto?id=${u.id}&amp;`);
    expect((await ver(d, google, `/personas/foto?id=${u.id}`)).headers.get("Content-Type")).toBe("image/png");
    // Puede volver a guardar su perfil con su propio nombre.
    expect((await enviar(d, google, "/ajustes/perfil", { nombre: "Caro Ejemplo", tema: "auto", inicio: "/" })).status).toBe(303);
    // La clave sigue abriendo, como entrada de emergencia, sin el nombre ni la foto de ella.
    expect(await d.usuarios.nombreDeClave()).toBe("Dueño");
    expect((await d.usuarios.caras()).map((c) => c.id)).toEqual([u.id]);
    expect((await ver(d, clave, "/")).status).toBe(200);
    // Lo que un agente pide con «@Dueño» le llega igual.
    const { agente } = await d.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    await d.chat.abrirHilo({ nombre: agente.nombre, sistema: "alfa", oficio: "programa" }, { tipo: "pregunta", titulo: "Una duda antes de seguir", texto: "@Dueño ¿lo hago?" }, AHORA);
    expect(await d.chat.menciones.paraPersona(u)).toHaveLength(1);
  });

  it("dos entradas a la vez crean una sola cuenta y no pierden la foto", async () => {
    const d = depsDePrueba({ google: GOOGLE, duenoCorreo: CORREO });
    await enviar(d, await conClave(d), "/ajustes/perfil", { nombre: "Caro Ejemplo", tema: "auto" }, [["yo.png", PNG]]);
    const dos = await Promise.all([1, 2].map(() => d.usuarios.primerDueno(CORREO, "Otro Nombre", AHORA)));
    expect(new Set(dos.map((x) => x!.id)).size).toBe(1);
    expect((await d.usuarios.caras()).map((c) => [c.id, c.nombre])).toEqual([[dos[0]!.id, "Caro Ejemplo"]]);
  });

  it("si nunca se puso nombre, usa el de Google", async () => {
    const d = depsDePrueba({ google: GOOGLE, duenoCorreo: CORREO });
    expect((await d.usuarios.primerDueno(CORREO, "Nombre De Google", AHORA))!.nombre).toBe("Nombre De Google");
    expect(await d.usuarios.nombreDeClave()).toBe("Dueño");
  });

  it("si no lo deja entrar, dice con qué cuenta entró y por qué", async () => {
    const d = depsDePrueba({ google: GOOGLE, duenoCorreo: CORREO });
    expect(await (await entrarConGoogle(d, "otra-cuenta@negocio.example")).text()).toContain("Entraste a Google como otra-cuenta@negocio.example.");
    // La cuenta principal ya nació con otro correo: se lo dice solo a quien tiene el correo declarado hoy.
    expect((await entrarConGoogle(d, CORREO)).status).toBe(200);
    const despues = { ...d, duenoCorreo: "nuevo@negocio.example" };
    const suya = await entrarConGoogle(despues, "nuevo@negocio.example");
    expect(suya.status).toBe(403);
    expect(await suya.text()).toContain("ya se creó con otro correo");
    expect(await (await entrarConGoogle(despues, "extrano@otro.example")).text()).not.toContain("cuenta principal");
  });

  it("aunque ya haya invitado a otra persona como dueño, entra ella con su perfil, y la otra se queda igual", async () => {
    const d = depsDePrueba({ google: GOOGLE, duenoCorreo: CORREO });
    await enviar(d, await conClave(d), "/ajustes/perfil", { nombre: "Caro Ejemplo", tema: "auto" }, [["yo.png", PNG]]);
    await d.usuarios.invitar({ correo: "socia@negocio.example", nombre: "Socia", rol: "dueno" }, AHORA);
    expect((await entrarConGoogle(d, CORREO)).status).toBe(200);
    const u = (await d.usuarios.porCorreo(CORREO))!;
    expect(u).toMatchObject({ nombre: "Caro Ejemplo", rol: "dueno", activo: true });
    expect((await d.usuarios.caras()).map((c) => c.id)).toEqual([u.id]);
    expect(await d.usuarios.porCorreo("socia@negocio.example")).toMatchObject({ nombre: "Socia", rol: "dueno", activo: true });
  });

  it("si a la persona declarada se le quitó el acceso, no vuelve a entrar por ser la declarada", async () => {
    const d = depsDePrueba({ google: GOOGLE, duenoCorreo: CORREO });
    await entrarConGoogle(d, CORREO);
    await d.usuarios.invitar({ correo: "socia@negocio.example", nombre: "Socia", rol: "dueno" }, AHORA);
    await d.usuarios.cambiar((await d.usuarios.porCorreo(CORREO))!.id, { activo: false });
    expect((await entrarConGoogle(d, CORREO)).status).toBe(403);
  });

  it("otro correo no se lleva el perfil", async () => {
    const d = depsDePrueba({ google: GOOGLE, duenoCorreo: CORREO });
    await enviar(d, await conClave(d), "/ajustes/perfil", { nombre: "Caro Ejemplo", tema: "auto" }, [["yo.png", PNG]]);
    expect((await entrarConGoogle(d, "intruso@otro.example")).status).toBe(403);
    expect(await d.usuarios.nombreDeClave()).toBe("Caro Ejemplo");
    expect((await d.usuarios.caras()).map((c) => c.id)).toEqual([0]);
  });
});
