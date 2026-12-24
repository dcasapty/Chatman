/** El perfil de quien entra al panel: su nombre y su foto, también si entra con la clave. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { Media } from "../src/media";
import { baseDePrueba } from "./d1";
import { AHORA, CLAVE, depositoDePrueba, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const entrar = async (deps: Deps): Promise<string> =>
  (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
function enviar(deps: Deps, cookie: string, ruta: string, datos: Record<string, string>, foto?: [string, Uint8Array]): Promise<Response> {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  if (foto) f.append("archivos", new File([foto[1]], foto[0]));
  return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
}
const ver = async (deps: Deps, cookie: string, ruta: string) => atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps);
const pagina = async (deps: Deps, cookie: string, ruta: string) => (await ver(deps, cookie, ruta)).text();
function escenario() {
  const deposito = depositoDePrueba();
  const deps = depsDePrueba({ media: new Media(baseDePrueba(), deposito) });
  return { deposito, deps };
}
const YO = { nombre: "Caro Ejemplo", tema: "auto" };

describe("quien entra con la clave", () => {
  it("se pone nombre: cambia también en lo que ya escribió, y @Dueño y @su nombre le llegan igual", async () => {
    const { deps } = escenario();
    const cookie = await entrar(deps);
    const { agente } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const ana = { nombre: agente.nombre, sistema: "alfa", oficio: "programa" as const };
    expect((await enviar(deps, cookie, "/chat/decir", { texto: "Primer mensaje mío.", envio: "a1" })).status).toBe(303);
    expect((await enviar(deps, cookie, "/ajustes/perfil", YO)).headers.get("Location")).toBe("/ajustes?guardado=1");
    const chat = await pagina(deps, cookie, "/chat");
    expect(chat).toContain('title="Caro Ejemplo"');
    expect(chat).not.toContain('title="Dueño"');
    // Sigue siendo mío: sale de mi lado.
    expect(chat).toMatch(/class="turno mio"/);
    for (const [i, a] of ["@Dueño", "@Caro Ejemplo"].entries())
      await deps.chat.abrirHilo(ana, { tipo: "pregunta", titulo: `Una duda distinta ${"abc"[i].repeat(9)}`, texto: `${a} ¿lo hago?` }, AHORA);
    expect(await deps.chat.menciones.paraPersona({ id: 0, rol: "dueno" })).toHaveLength(2);
    // En «Mencionar a alguien» sale una sola vez, con su nombre.
    expect((await pagina(deps, cookie, "/chat")).match(/value="persona:0"/g)).toHaveLength(1);
    // Y se puede volver a «Dueño».
    expect((await enviar(deps, cookie, "/ajustes/perfil", { ...YO, nombre: "Dueño" })).status).toBe(303);
    expect(await pagina(deps, cookie, "/chat")).toContain('title="Dueño"');
  });

  it("nadie más toma su nombre, ni toma el de otro", async () => {
    const { deps } = escenario();
    const cookie = await entrar(deps);
    await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    expect((await enviar(deps, cookie, "/ajustes/perfil", { ...YO, nombre: "ana" })).status).toBe(400);
    expect((await enviar(deps, cookie, "/ajustes/perfil", YO)).status).toBe(303);
    await expect(deps.chat.crearAgente({ nombre: "caro ejemplo", sistema: "alfa", oficio: "programa" }, AHORA)).rejects.toThrow("Ese nombre es el tuyo");
    await expect(deps.usuarios.invitar({ correo: "x@ejemplo.example", nombre: "Caro Ejemplo", rol: "lector" }, AHORA)).rejects.toThrow("no se repiten");
  });

  it("sube su foto: sale en el chat y en Ajustes, solo con sesión, y al quitarla se borra", async () => {
    const { deps, deposito } = escenario();
    const cookie = await entrar(deps);
    await enviar(deps, cookie, "/chat/decir", { texto: "Hola a todos por aquí.", envio: "a1" });
    expect(await pagina(deps, cookie, "/ajustes")).toMatch(/<form class="perfil"[^>]*enctype="multipart\/form-data"/);
    expect((await enviar(deps, cookie, "/ajustes/perfil", YO, ["yo.png", PNG])).status).toBe(303);
    for (const ruta of ["/chat", "/ajustes", "/"]) expect(await pagina(deps, cookie, ruta), ruta).toContain('<img src="/personas/foto?id=0&amp;v=');
    const foto = await ver(deps, cookie, "/personas/foto?id=0");
    expect(foto.headers.get("Content-Type")).toBe("image/png");
    expect(foto.headers.get("Content-Security-Policy")).toContain("sandbox");
    expect((await atender(new Request(`${BASE}/personas/foto?id=0`), deps)).status).not.toBe(200);
    // Lo que no es una imagen no cambia nada.
    expect((await enviar(deps, cookie, "/ajustes/perfil", { ...YO, nombre: "Otro Nombre" }, ["x.txt", new TextEncoder().encode("hola")])).status).toBe(400);
    expect(await pagina(deps, cookie, "/ajustes")).toContain("Caro Ejemplo");
    expect(deposito.objetos.size).toBe(1);
    await enviar(deps, cookie, "/ajustes/perfil", { ...YO, quitar_foto: "1" });
    expect(deposito.objetos.size).toBe(0);
    expect(await pagina(deps, cookie, "/chat")).not.toContain("/personas/foto");
  });
});

it("quien entra con Google también: al cambiar su nombre, cambia en lo que ya escribió", async () => {
  const { deps } = escenario();
  const u = await deps.usuarios.invitar({ correo: "leo@ejemplo.example", nombre: "Leo", rol: "supervisor" }, AHORA);
  const { hilo } = await deps.chat.abrirHilo({ nombre: "Leo", sistema: "", oficio: "dueno" }, { tipo: "novedad", titulo: "Algo nuevo por aquí", texto: "Texto." }, AHORA);
  await deps.usuarios.guardarPerfil(u.id, { nombre: "Leonor", tema: "auto", inicio: "/" });
  const r = (await deps.chat.hilo(hilo.id))!;
  expect([r.hilo.autor, r.mensajes[0].autor]).toEqual(["Leonor", "Leonor"]);
});

it("el icono va también en PNG y sin pedir clave: el iPhone no acepta el dibujo, y sin imagen inventa una letra", async () => {
  const { deps } = escenario();
  for (const [ruta, lado] of [["/apple-touch-icon.png", 180], ["/icono-512.png", 512]] as const) {
    const r = await atender(new Request(BASE + ruta), deps);
    expect([r.status, r.headers.get("Content-Type")], ruta).toEqual([200, "image/png"]);
    const datos = new DataView(await r.arrayBuffer());
    expect([datos.getUint32(1) >>> 8, datos.getUint32(16), datos.getUint32(20)], ruta).toEqual([0x504e47, lado, lado]);
  }
  const entrada = await (await atender(new Request(`${BASE}/entrar`), deps)).text();
  expect(entrada).toContain('<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">');
  expect(JSON.parse(await (await atender(new Request(`${BASE}/manifiesto.webmanifest`), deps)).text()).icons[0].src).toBe("/icono-512.png");
});

it("la barra lisa se pide por aparato, y se puede quitar", async () => {
  const { deps } = escenario();
  const cookie = await entrar(deps);
  expect(await pagina(deps, cookie, "/")).not.toContain('data-barra="lisa"');
  const puesta = (await enviar(deps, cookie, "/ajustes/perfil", { ...YO, barra_lisa: "1" })).headers.get("Set-Cookie")!;
  expect(puesta).toMatch(/^barra_chatman=lisa; .*Secure; SameSite=Strict/);
  const conEsta = `${cookie}; ${puesta.split(";")[0]}`;
  expect(await pagina(deps, conEsta, "/")).toContain('data-barra="lisa"');
  expect(await pagina(deps, conEsta, "/ajustes")).toContain('name="barra_lisa" value="1" checked');
  // En otro aparato, con la misma cuenta, sigue el agua.
  expect(await pagina(deps, cookie, "/")).not.toContain('data-barra="lisa"');
  expect((await enviar(deps, conEsta, "/ajustes/perfil", YO)).headers.get("Set-Cookie")).toContain("Max-Age=0");
});
