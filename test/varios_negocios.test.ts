/**
 * Comparar varios negocios a la vez, sumar uno que no es Odoo y poner en su negocio a un agente que llegó suelto. Datos inventados.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { porMolde } from "../src/comparar";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, herramienta, LLAVES, modulo } from "./datos";

const BASE = "https://chatman.example";
const conClave = async (deps: Deps): Promise<string> =>
  (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
const ver = async (deps: Deps, cookie: string, ruta: string): Promise<string> => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps)).text();
async function enviar(deps: Deps, cookie: string, ruta: string, datos: Record<string, string>): Promise<Response> {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
}
async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  return JSON.parse(((await r.json()) as any).result.content[0].text);
}

/** Dos tiendas de Odoo y «Oficina Gama», que es otra clase de aplicación. */
async function escenario() {
  const deps = depsDePrueba();
  const cookie = await conClave(deps);
  const llave = /chs_[0-9a-f]{64}/.exec(await (await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "Oficina Gama", repo: "cuenta-gama/oficina" })).text())![0];
  await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("mod_base", "1.0", { "a.py": "h1" }), modulo("mod_extra", "1.0", { "b.py": "h2" })], [herramienta("cotizar", "aaaaaaaa")])), deps);
  await atender(enviarFicha(deps, "beta", ficha("beta", [modulo("mod_base", "1.0", { "a.py": "h1" })])), deps);
  const r = await atender(enviarFicha(deps, "oficina_gama", { ...ficha("oficina_gama", [modulo("src.panel", "", { "a.js": "h9" })], [herramienta("ver_tareas", "bbbbbbbb")]), molde: "otro" }, llave), deps);
  expect(r.status).toBe(200);
  return { deps, cookie };
}

describe("uno que no es Odoo", () => {
  it("no ensucia la comparación de las tiendas: ni les falta lo suyo, ni a él lo de ellas", async () => {
    const { deps, cookie } = await escenario();
    const todo = await ver(deps, cookie, "/matriz");
    expect(todo).toContain("Está hecho de otra manera, no con Odoo");
    expect(todo).not.toContain("Le falta a Alfa, Beta");
    expect(todo).not.toMatch(/Le falta a [^<]*Oficina Gama/);
    // En Inicio no se le pone un porcentaje contra nadie, y el de las tiendas no cambia por él.
    const inicio = await ver(deps, cookie, "/");
    expect(inicio).toContain("Hecho de otra manera: no se compara con las tiendas.");
    // Una pieza de Odoo no dice que a la oficina le falte.
    expect(await ver(deps, cookie, "/elemento?tipo=modulo&nombre=mod_extra")).not.toContain("Oficina Gama");
    const agente = (await deps.chat.crearAgente({ nombre: "Gala", sistema: "oficina_gama", oficio: "programa" }, AHORA)).llave;
    const falta = await usar(deps, agente, "que_me_falta");
    expect(falta.no_hay_con_quien).toContain("no le «faltan»");
    const deBeta = (await deps.chat.crearAgente({ nombre: "Bea", sistema: "beta", oficio: "programa" }, AHORA)).llave;
    expect((await usar(deps, deBeta, "que_me_falta")).no_tiene).toEqual(["mod_extra"]);
  });

  it("agrupa por molde; el que no lo ha dicho se toma por Odoo", () => {
    expect(porMolde([{ id: 1, molde: "" }, { id: 2, molde: "otro" }, { id: 3, molde: "odoo" }, { id: 4 }]).map((g) => g.map((x: any) => x.id))).toEqual([[1, 3, 4], [2]]);
  });
});

describe("comparar varios a la vez", () => {
  it("un toque pone y otro quita, y la página trae solo los escogidos", async () => {
    const { deps, cookie } = await escenario();
    const todos = await ver(deps, cookie, "/matriz");
    expect(todos).toContain('href="/matriz?con=alfa"');
    const dos = await ver(deps, cookie, "/matriz?con=alfa&con=oficina_gama");
    const lado = dos.slice(dos.indexOf("Lado a lado"), dos.indexOf("Quién tiene qué"));
    expect(lado).toContain("Alfa");
    expect(lado).toContain("Oficina Gama");
    expect(lado).not.toContain("Beta");
    // Quitar uno deja el otro; poner el tercero conserva los dos.
    expect(dos).toContain('href="/matriz?con=oficina_gama"');
    expect(dos).toContain('href="/matriz?con=alfa&amp;con=beta&amp;con=oficina_gama"');
    // Al mirar un tipo o filtrar, lo escogido no se pierde.
    expect(dos).toContain('href="/matriz?tipo=herramienta&amp;con=alfa&amp;con=oficina_gama"');
    expect(await ver(deps, cookie, "/matriz?tipo=herramienta&con=alfa&con=oficina_gama")).toContain('<input type="hidden" name="con" value="oficina_gama">');
  });

  it("lo que no se sabe no sale como cero, y un nombre inventado en la dirección no rompe nada", async () => {
    const { deps, cookie } = await escenario();
    const p = await ver(deps, cookie, "/matriz?con=zeta");
    expect(p).toContain("sin reporte todavía");
    expect(p).toContain("todavía no manda su reporte");
    expect(await ver(deps, cookie, "/matriz?con=no_existe&con=%3Cb%3E")).toContain("Lado a lado");
  });

  it("un agente también puede comparar tres de una vez", async () => {
    const { deps } = await escenario();
    const ana = (await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA)).llave;
    const r = await usar(deps, ana, "comparar_sistemas", { a: "alfa", b: "beta", y_tambien: "oficina_gama, zeta" });
    expect(r.comparados).toEqual(["alfa", "beta", "oficina_gama"]);
    expect(r.sin_reporte).toEqual(["zeta"]);
    expect(r.ojo_molde).toBeTruthy();
    expect(r.no_iguales.find((x: any) => x.nombre === "mod_extra")).toMatchObject({ la_tienen: ["alfa"], no_la_tienen: ["beta", "oficina_gama"] });
    expect(JSON.stringify(await usar(deps, ana, "comparar_sistemas", { a: "alfa", b: "beta", y_tambien: "inventado" }))).toContain("no es un sistema");
  });
});

describe("un agente que llegó sin negocio", () => {
  it("se pone en el suyo una sola vez, y sigue siendo el mismo", async () => {
    const { deps, cookie } = await escenario();
    const { agente, llave } = await deps.chat.crearAgente({ nombre: "Dima", sistema: "", oficio: "programa" }, AHORA);
    expect(await ver(deps, cookie, "/sistemas")).toContain("no tiene negocio");
    expect((await enviar(deps, cookie, "/sistemas/agente", { agente: String(agente.id), id: "oficina_gama" })).status).toBe(303);
    expect(await deps.chat.agente(agente.id)).toMatchObject({ nombre: "Dima", sistema: "oficina_gama" });
    expect((await usar(deps, llave, "quien_soy")).sistema ?? "").toContain("oficina_gama");
    expect(await ver(deps, cookie, "/sistemas")).not.toContain("no tiene negocio");
    // Ya con negocio no se muda: lo que escribió lo dijo por ese.
    const otra = await enviar(deps, cookie, "/sistemas/agente", { agente: String(agente.id), id: "alfa" });
    expect(otra.status).toBe(400);
    expect(await otra.text()).toContain("ya trabaja para un negocio");
  });

  it("se puede crear su negocio y ponerlo ahí en el mismo paso", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const { agente } = await deps.chat.crearAgente({ nombre: "Dima", sistema: "", oficio: "programa" }, AHORA);
    const r = await (await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "Taller Delta", repo: "cuenta-delta/taller", agente: String(agente.id) })).text();
    expect((await deps.chat.agente(agente.id))!.sistema).toBe("taller_delta");
    // Los pasos llevan directo a la página exacta de SU repositorio.
    expect(r).toContain("https://github.com/cuenta-delta/taller/settings/secrets/actions/new");
    expect(r).toContain("https://github.com/cuenta-delta/taller/settings/variables/actions/new");
  });

  it("solo quien es dueño lo mueve", async () => {
    const deps = depsDePrueba();
    const { agente } = await deps.chat.crearAgente({ nombre: "Dima", sistema: "", oficio: "programa" }, AHORA);
    const r = await atender(new Request(`${BASE}/sistemas/agente`, { method: "POST", headers: { Origin: BASE }, body: new URLSearchParams({ agente: String(agente.id), id: "alfa" }) }), deps);
    expect(r.status).not.toBe(200);
    expect((await deps.chat.agente(agente.id))!.sistema).toBe("");
  });
});

describe("la migración que le pone negocio y voz a DIMITRI", () => {
  const sql = readFileSync("migrations/0035_molde_y_agents_office.sql", "utf8").replace(/^ALTER .*$/m, "").replace(/^--.*$/gm, "");
  const correr = async (deps: Deps): Promise<void> => {
    for (const orden of sql.split(/;\s*\n/).map((x) => x.trim()).filter(Boolean)) await (deps as any).registro.db.prepare(orden).run();
  };

  it("crea su negocio, lo pone ahí y le da voz; en una base sin él no hace nada, y repetirla tampoco", async () => {
    const deps = depsDePrueba();
    await correr(deps);
    await deps.registro.cargar(AHORA);
    expect(deps.registro.ids()).not.toContain("agents_office");
    const { agente } = await deps.chat.crearAgente({ nombre: "DIMITRI", sistema: "", oficio: "programa" }, AHORA);
    await correr(deps);
    await correr(deps);
    await deps.registro.cargar(AHORA);
    expect(deps.registro.activos.filter((s) => s.repo === "abrinay1997-stack/Agents-Office")).toMatchObject([{ id: "agents_office", molde: "otro", pista: "" }]);
    expect(await deps.chat.agente(agente.id)).toMatchObject({ sistema: "agents_office", voz: "xi-m-NtcBbmdTydhXWgSGCNZ8" });
  });

  it("si la persona dueña ya lo creó con otro nombre, se respeta", async () => {
    const deps = depsDePrueba();
    const cookie = await conClave(deps);
    const { agente } = await deps.chat.crearAgente({ nombre: "DIMITRI", sistema: "", oficio: "programa" }, AHORA);
    await enviar(deps, cookie, "/sistemas/nuevo", { nombre: "Mi Agencia", repo: "https://github.com/abrinay1997-stack/agents-office" });
    await correr(deps);
    expect((await deps.chat.agente(agente.id))!.sistema).toBe("mi_agencia");
  });
});
