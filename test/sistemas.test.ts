/**
 * Sumar un sistema (cliente nuevo) desde el panel, sin tocar la configuración. Datos inventados: «Tienda Gama».
 */
import { describe, expect, it } from "vitest";
import { Rechazo } from "../src/chat";
import { atender, revisarSalud, type Deps } from "../src/handler";
import { crearSesion, GALLETA } from "../src/sesion";
import { idDesdeNombre, MAX_SISTEMAS, saludValida } from "../src/sistemas";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, LLAVES, modulo } from "./datos";

const BASE = "https://chatman.example";

async function conClave(deps: Deps): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return r.headers.get("Set-Cookie")!.split(";")[0];
}

async function enviar(deps: Deps, cookie: string, ruta: string, datos: Record<string, string>): Promise<Response> {
  const formulario = new FormData();
  for (const [clave, valor] of Object.entries(datos)) formulario.set(clave, valor);
  return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: formulario }), deps);
}

const ver = async (deps: Deps, cookie: string, ruta: string) => {
  const r = await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps);
  return { status: r.status, texto: await r.text() };
};

const REPO = "https://github.com/cuenta-gama/tienda.git";

/** Crea «Tienda Gama» desde el panel y devuelve la llave que se muestra una sola vez. */
async function crearGama(deps: Deps, cookie: string, extra: Record<string, string> = {}): Promise<string> {
  const r = await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "Tienda Gama", repo: REPO, ...extra });
  expect(r.status).toBe(200);
  return /chs_[0-9a-f]{64}/.exec(await r.text())![0];
}

async function rpc(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(
    new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }),
    deps,
  );
  const cuerpo = (await r.json()) as any;
  return { error: cuerpo.result.isError, dato: JSON.parse(cuerpo.result.content[0].text) };
}

describe("sumar un sistema desde el panel", () => {
  it("lo crea, muestra su llave una sola vez y dice qué sigue con sus datos puestos", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const r = await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "Tienda Gama", salud_url: "https://gama.example/__edge/health", repo: "cuenta/repo1" });
    const texto = await r.text();
    expect(r.status).toBe(200);
    const llave = /chs_[0-9a-f]{64}/.exec(texto)![0];
    expect(texto).toContain("no se vuelve a mostrar");
    expect(texto).toContain("--sistema tienda_gama --repo . --enviar https://chatman.example/ingesta");
    expect(texto).toContain("CHATMAN_LLAVE");
    // La segunda vez que se abre la pantalla, la llave ya no está: solo sus últimas cuatro letras.
    const despues = (await ver(deps, cookie, "/sistemas")).texto;
    expect(despues).not.toContain(llave);
    expect(despues).toContain(llave.slice(-4));
    expect(despues).toContain("Esperando su primera ficha");
    // En la base queda la huella, nunca la llave.
    const fila = await (deps as any).registro.db.prepare("SELECT llave_hash FROM sistemas WHERE id = 'tienda_gama'").first();
    expect(fila.llave_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(fila.llave_hash).not.toContain(llave.slice(4, 20));
  });

  it("con su primera ficha aparece solo en Inicio, en la Matriz y en el conector", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const llave = await crearGama(deps, cookie);
    await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("mod_base", "1.0", { "a.py": "h1" }), modulo("mod_extra", "1.0", { "b.py": "h2" })])), deps);
    const r = await atender(enviarFicha(deps, "tienda_gama", ficha("tienda_gama", [modulo("mod_base", "1.0", { "a.py": "h1" })]), llave), deps);
    expect(r.status).toBe(200);
    expect((await ver(deps, cookie, "/")).texto).toContain("Tienda Gama");
    const matriz = (await ver(deps, cookie, "/matriz")).texto;
    expect(matriz).toContain("Tienda Gama");
    expect((await ver(deps, cookie, "/sistemas")).texto).toContain("Conectado");
    // Un agente del sistema nuevo ya puede preguntar qué le falta.
    const agente = (await deps.chat.crearAgente({ nombre: "Gala de Gama", sistema: "tienda_gama", oficio: "programa" }, AHORA)).llave;
    const falta = await rpc(deps, agente, "que_me_falta");
    expect(falta.error).toBeFalsy();
    expect(JSON.stringify(falta.dato)).toContain("mod_extra");
    const lista = await rpc(deps, agente, "listar_sistemas");
    expect(lista.dato.sistemas.map((s: any) => s.sistema ?? s.id)).toContain("tienda_gama");
  });

  it("la llave de un sistema no sirve para mandar la ficha de otro", async () => {
    const deps = depsDePrueba();
    const llave = await crearGama(deps, await conClave(deps));
    expect((await atender(enviarFicha(deps, "alfa", ficha("alfa", []), llave), deps)).status).toBe(401);
    expect((await atender(enviarFicha(deps, "tienda_gama", ficha("tienda_gama", []), LLAVES.alfa), deps)).status).toBe(401);
    expect((await atender(enviarFicha(deps, "tienda_gama", ficha("tienda_gama", []), "chs_" + "0".repeat(64)), deps)).status).toBe(401);
  });

  it("los sistemas de fábrica siguen aceptando su llave guardada como secreto", async () => {
    const deps = depsDePrueba();
    expect((await atender(enviarFicha(deps, "alfa", ficha("alfa", [])), deps)).status).toBe(200);
  });

  it("una llave nueva deja sin efecto la anterior en ese instante", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const vieja = await crearGama(deps, cookie);
    const r = await enviar(deps, cookie, "/sistemas/llave", { id: "tienda_gama", vista: deps.registro.todos.find((x) => x.id === "tienda_gama")!.pista });
    const nueva = /chs_[0-9a-f]{64}/.exec(await r.text())![0];
    expect(nueva).not.toBe(vieja);
    expect((await atender(enviarFicha(deps, "tienda_gama", ficha("tienda_gama", []), vieja), deps)).status).toBe(401);
    expect((await atender(enviarFicha(deps, "tienda_gama", ficha("tienda_gama", []), nueva), deps)).status).toBe(200);
  });
});

describe("lo peor que puede pasar al sumar un sistema", () => {
  it("no deja dos con el mismo identificador ni con el mismo nombre", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    await crearGama(deps, cookie);
    const repetido = await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "Otra", id: "tienda_gama", repo: "cuenta/repo2" });
    expect(repetido.status).toBe(400);
    expect(await repetido.text()).toContain("Ya hay un sistema con el identificador");
    const mismoNombre = await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "tienda  GAMA", id: "gama2", repo: "cuenta/repo3" });
    expect(await mismoNombre.text()).toContain("se confunden en el chat");
    const deFabrica = await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "Alfa nueva", id: "alfa", repo: "cuenta/repo4" });
    expect(deFabrica.status).toBe(400);
  });

  it("si dos personas crean el mismo a la vez, entra una sola", async () => {
    const deps = depsDePrueba();
    const [a, b] = await Promise.allSettled([
      deps.registro.crear({ nombre: "Tienda Gama", repo: "cuenta/repo5" }, "Uno", AHORA),
      deps.registro.crear({ nombre: "Tienda Gama", repo: "cuenta/repo6" }, "Dos", AHORA),
    ]);
    expect([a.status, b.status].sort()).toEqual(["fulfilled", "rejected"]);
    await deps.registro.cargar(AHORA);
    expect(deps.registro.todos.filter((s) => s.id === "tienda_gama")).toHaveLength(1);
  });

  it("rechaza identificadores raros o reservados y dice cómo escribirlo", async () => {
    const deps = depsDePrueba();
    for (const id of ["Con Espacios", "1empieza", "a", "todos", "x".repeat(31), "<b>"]) {
      await expect(deps.registro.crear({ nombre: "Tienda Rara", id, repo: "cuenta/repo7" }, "Dueña", AHORA)).rejects.toBeInstanceOf(Rechazo);
    }
    await expect(deps.registro.crear({ nombre: "¡¡¡", repo: "cuenta/repo8" }, "Dueña", AHORA)).rejects.toBeInstanceOf(Rechazo);
    expect(idDesdeNombre("Tienda Ñandú 2 (Colón)")).toBe("tienda_nandu_2_colon");
    expect(idDesdeNombre("3 Hermanos")).toBe("hermanos");
  });

  it("la dirección de salud solo puede ser una dirección pública con https", () => {
    expect(saludValida("")).toBe("");
    expect(saludValida(" https://gama.example/__edge/health ")).toBe("https://gama.example/__edge/health");
    for (const mala of ["http://gama.example/salud", "https://localhost/salud", "https://10.0.0.8/salud", "https://[::1]/salud", "https://gama.example:8443/salud", "https://usuario:clave@gama.example/", "https://servidor/salud", "https://cosa.internal/salud", "javascript:alert(1)", "nada"]) {
      expect(() => saludValida(mala), mala).toThrow(Rechazo);
    }
  });

  it("el nombre se escapa en todas las pantallas", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "Gama <script>alert(1)</script>", id: "gama", repo: "cuenta/repo9" });
    for (const ruta of ["/sistemas", "/", "/agentes", "/chat", "/temas", "/mejoras", "/versiones"]) expect((await ver(deps, cookie, ruta)).texto, ruta).not.toContain("<script>alert(1)");
  });

  it("hay un tope de sistemas activos", async () => {
    const deps = depsDePrueba();
    await deps.registro.cargar(AHORA);
    for (let i = deps.registro.activos.length; i < MAX_SISTEMAS; i++) await deps.registro.crear({ nombre: `Tienda número ${i}`, id: `tienda_${i}`, repo: `cuenta/repo_${i}` }, "Dueña", AHORA);
    await expect(deps.registro.crear({ nombre: "Una más", repo: "cuenta/repo11" }, "Dueña", AHORA)).rejects.toThrow("tope");
  });

  it("solo quien tiene rol de dueño suma, cambia o archiva", async () => {
    const deps = depsDePrueba();
    const sofia = await deps.usuarios.invitar({ correo: "sofia@negocio.example", nombre: "Sofía", rol: "supervisor" }, AHORA);
    const cookie = `${GALLETA}=${await crearSesion(deps.secretoSesion!, { uid: sofia.id, ver: sofia.sesiones }, AHORA.getTime())}`;
    const pantalla = await ver(deps, cookie, "/sistemas");
    expect(pantalla.status).toBe(200);
    expect(pantalla.texto).not.toContain('action="/sistemas/nuevo"');
    for (const [ruta, datos] of [["/sistemas/nuevo", { nombre: "Tienda Gama", repo: "cuenta/repo12" }], ["/sistemas/archivar", { id: "alfa", confirma: "alfa" }], ["/sistemas/llave", { id: "alfa" }], ["/sistemas/editar", { id: "alfa", nombre: "Otro", salud_url: "" }]] as const) {
      expect((await enviar(deps, cookie, ruta, datos)).status, ruta).toBe(400);
    }
    await deps.registro.cargar(AHORA);
    expect(deps.registro.activos.map((s) => s.id)).toEqual(["alfa", "beta", "zeta"]);
    expect(deps.registro.activos[0].pista).toBe("");
  });

  it("un formulario que no viene del panel no crea nada", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const formulario = new FormData();
    formulario.set("nombre", "Tienda Gama");
    const r = await atender(new Request(`${BASE}/sistemas/nuevo`, { method: "POST", headers: { Cookie: cookie, Origin: "https://otro.example" }, body: formulario }), deps);
    expect(r.status).toBe(403);
  });
});

describe("cambiar y archivar un sistema", () => {
  it("cambia el nombre y la dirección, y queda anotado quién lo hizo; el identificador no cambia", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    await crearGama(deps, cookie);
    expect((await enviar(deps, cookie, "/sistemas/editar", { id: "tienda_gama", nombre: "Gama Hogar", salud_url: "https://gama.example/salud" })).status).toBe(303);
    const texto = (await ver(deps, cookie, "/sistemas")).texto;
    expect(texto).toContain("Gama Hogar");
    expect(texto).toContain("tienda_gama");
    expect(texto).toContain("nombre: «Tienda Gama» → «Gama Hogar»");
    const mala = await enviar(deps, cookie, "/sistemas/editar", { id: "tienda_gama", nombre: "Gama Hogar", salud_url: "http://10.0.0.1/" });
    expect(mala.status).toBe(400);
  });

  it("la salud en vivo visita también al sistema creado en el panel", async () => {
    const visitadas: string[] = [];
    const deps = depsDePrueba({ traer: async (entrada) => (visitadas.push(String(entrada)), new Response('{"odoo":"ok"}')) });
    await crearGama(deps, await conClave(deps), { salud_url: "https://gama.example/__edge/health" });
    await deps.registro.cargar(AHORA);
    await revisarSalud({ ...deps, sistemas: deps.registro.activos });
    expect(visitadas).toContain("https://gama.example/__edge/health");
  });

  it("archivar pide escribir el identificador; si no coincide, no pasa nada", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    await crearGama(deps, cookie);
    const r = await enviar(deps, cookie, "/sistemas/archivar", { id: "tienda_gama", confirma: "gama" });
    expect(r.status).toBe(400);
    expect(await r.text()).toContain("No se archivó nada");
    await deps.registro.cargar(AHORA);
    expect(deps.registro.ids()).toContain("tienda_gama");
  });

  it("archivado: deja de compararse, su llave y sus agentes dejan de entrar, y su historial se queda", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const llave = await crearGama(deps, cookie);
    await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("mod_base", "1.0", { "a.py": "h1" })])), deps);
    await atender(enviarFicha(deps, "tienda_gama", ficha("tienda_gama", [modulo("mod_base", "1.0", { "a.py": "h1" })]), llave), deps);
    const gala = (await deps.chat.crearAgente({ nombre: "Gala de Gama", sistema: "tienda_gama", oficio: "programa" }, AHORA)).llave;
    const ana = (await deps.chat.crearAgente({ nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" }, AHORA)).llave;
    const tema = await rpc(deps, gala, "abrir_hilo", { tipo: "pregunta", titulo: "mod_base: duda de Gama antes de archivar", texto: "¿Alguien cambió el arranque de mod_base esta semana?" });
    expect(tema.error).toBeFalsy();

    expect((await enviar(deps, cookie, "/sistemas/archivar", { id: "tienda_gama", confirma: "tienda_gama" })).status).toBe(303);

    // Su llave de fichas y sus agentes ya no entran.
    expect((await atender(enviarFicha(deps, "tienda_gama", ficha("tienda_gama", []), llave), deps)).status).toBe(401);
    const sinAcceso = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${gala}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) }), deps);
    expect(sinAcceso.status).toBe(401);
    // Ya no sale en la comparación ni se le puede escribir.
    expect((await ver(deps, cookie, "/matriz")).texto).not.toContain("Tienda Gama");
    const para = await rpc(deps, ana, "abrir_hilo", { tipo: "aviso", titulo: "mod_base: aviso para un sistema archivado", texto: "Esto no debería poder mandarse a un sistema archivado.", para: "tienda_gama" });
    expect(para.error).toBe(true);
    // Lo que escribió sigue ahí, con su nombre.
    const hilo = (await ver(deps, cookie, `/chat/hilo?id=${tema.dato.hilo}`)).texto;
    expect(hilo).toContain("duda de Gama");
    const pantalla = (await ver(deps, cookie, "/sistemas")).texto;
    expect(pantalla).toContain("Archivados");
    expect(pantalla).toContain("Se archivó");
    // Crear otro con el mismo identificador no se permite: se devuelve el que ya existe.
    const otra = await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "Gama otra vez", id: "tienda_gama", repo: "cuenta/repo13" });
    expect(await otra.text()).toContain("está archivado");

    // Devolverlo lo reactiva, pero sin llave: hay que crearle una nueva.
    expect((await enviar(deps, cookie, "/sistemas/devolver", { id: "tienda_gama" })).status).toBe(303);
    expect((await atender(enviarFicha(deps, "tienda_gama", ficha("tienda_gama", []), llave), deps)).status).toBe(401);
    expect((await ver(deps, cookie, "/sistemas")).texto).toContain("Falta su llave");
    expect((await ver(deps, cookie, "/matriz")).texto).toContain("Tienda Gama");
  });

  it("un sistema de fábrica archivado no vuelve solo en la siguiente visita", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    await enviar(deps, cookie, "/sistemas/archivar", { id: "zeta", confirma: "zeta" });
    await ver(deps, cookie, "/");
    await deps.registro.cargar(AHORA);
    expect(deps.registro.ids()).toEqual(["alfa", "beta"]);
  });
});

describe("la llave de fichas, pegada donde no era", () => {
  const mandar = async (deps: Deps, llave: string) => {
    const r = await atender(enviarFicha(deps, "tienda_gama", ficha("tienda_gama", []), llave), deps);
    return { estado: r.status, error: ((await r.json()) as { error?: string }).error ?? "" };
  };

  it("recargar la página no mata la llave que se acaba de copiar", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const primera = await crearGama(deps, cookie);
    const vista = primera.slice(-4);
    const segunda = /chs_[0-9a-f]{64}/.exec(await (await enviar(deps, cookie, "/sistemas/llave", { id: "tienda_gama", vista })).text())![0];
    // El navegador repite el mismo envío.
    const repetida = await enviar(deps, cookie, "/sistemas/llave", { id: "tienda_gama", vista });
    expect(repetida.status).toBe(400);
    const texto = await repetida.text();
    expect(texto).toContain("ya tiene una llave recién creada");
    expect(texto).toContain(segunda.slice(-4));
    expect(texto).not.toMatch(/chs_[0-9a-f]{64}/);
    expect((await mandar(deps, segunda)).estado).toBe(200);
  });

  it("dice qué pasó, sin contar nada que quien la mandó no sepa ya", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const vieja = await crearGama(deps, cookie);
    const { llave: deAgente } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const { llave: deAlfa } = await deps.registro.renovarLlave("alfa", "Dueño", AHORA);
    await deps.registro.renovarLlave("tienda_gama", "Dueño", AHORA);
    expect(await mandar(deps, deAgente)).toMatchObject({ estado: 401, error: expect.stringContaining("la llave de un agente") });
    expect(await mandar(deps, deAlfa)).toMatchObject({ estado: 401, error: expect.stringContaining("cada negocio lleva la suya") });
    expect(await mandar(deps, vieja)).toMatchObject({ estado: 401, error: expect.stringContaining("no es la vigente") });
    expect(await mandar(deps, "x".repeat(40))).toEqual({ estado: 401, error: "Llave no válida." });
  });
});
