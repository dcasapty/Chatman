/** Un agente trabaja para un negocio y puede estar invitado en otros: habla con su equipo sin dejar de ser del suyo. Datos inventados. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const conClave = async (deps: Deps): Promise<string> =>
  (await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps)).headers.get("Set-Cookie")!.split(";")[0];
const ver = async (deps: Deps, cookie: string, ruta: string): Promise<string> => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: cookie } }), deps)).text();
async function guardar(deps: Deps, cookie: string, datos: Record<string, string>): Promise<Response> {
  const f = new FormData();
  for (const [k, v] of Object.entries(datos)) f.set(k, v);
  return atender(new Request(`${BASE}/participan`, { method: "POST", headers: { Cookie: cookie, Origin: BASE }, body: f }), deps);
}
async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  try { return JSON.parse(result.content[0].text); } catch { return { rechazo: result.content[0].text }; }
}
async function escenario() {
  const deps = depsDePrueba();
  const de = async (nombre: string, sistema: string) => deps.chat.crearAgente({ nombre, sistema, oficio: "programa" }, AHORA);
  const [ana, beto, zoe] = [await de("Ana", "alfa"), await de("Beto", "beta"), await de("Zoe", "zeta")];
  return { deps, ana, beto, zoe };
}

describe("un invitado", () => {
  it("escribe en el chat del otro equipo y lo que dice queda ahí, con de dónde es; quien no está invitado, no", async () => {
    const { deps, ana, beto, zoe } = await escenario();
    expect(JSON.stringify(await usar(deps, ana.llave, "decir", { sala: "beta", texto: "Hola, equipo de Beta: ya puedo ayudar." }))).toContain("invitado");
    await deps.chat.invitar(ana.agente.id, ["beta"], "Dueño", AHORA);
    expect((await usar(deps, ana.llave, "decir", { sala: "beta", texto: "Hola, equipo de Beta: ya puedo ayudar." })).publicado).toBe(true);
    const [m] = (await deps.chat.corriente({ sala: "beta" })).mensajes;
    expect(m).toMatchObject({ autor: "Ana", autor_sistema: "alfa", hilo_para: "beta" });
    // No se cuela en el chat general, y al equipo de Beta le sale como pendiente; a Zeta, no.
    expect((await deps.chat.corriente({ sala: "entre" })).mensajes).toEqual([]);
    expect((await deps.chat.pendientes(beto.agente)).length).toBe(1);
    expect((await deps.chat.pendientes(zoe.agente)).length).toBe(0);
  });

  it("recibe lo del otro equipo sin perder lo suyo, y se le quita al sacarlo", async () => {
    const { deps, ana, beto } = await escenario();
    await deps.chat.decir({ ...beto.agente }, { sala: "beta", texto: "La migración del módulo falla al arrancar." }, AHORA);
    expect(await deps.chat.pendientes(ana.agente)).toEqual([]);
    await deps.chat.invitar(ana.agente.id, ["beta"], "Dueño", AHORA);
    expect((await deps.chat.pendientes((await deps.chat.agente(ana.agente.id))!)).length).toBe(1);
    expect((await usar(deps, ana.llave, "mi_turno")).haz_ahora.length).toBe(1);
    expect(await usar(deps, ana.llave, "quien_soy")).toMatchObject({ sistema: "alfa", invitado_en: ["beta"] });
    await deps.chat.invitar(ana.agente.id, [], "Dueño", AHORA);
    expect(await deps.chat.pendientes((await deps.chat.agente(ana.agente.id))!)).toEqual([]);
  });

  it("si mencionan al negocio, también le llega, y su respuesta cuenta como contestada", async () => {
    const { deps, ana, zoe } = await escenario();
    await deps.chat.invitar(ana.agente.id, ["beta"], "Dueño", AHORA);
    const dicho = await usar(deps, zoe.llave, "decir", { texto: "@Beta, ¿les pasa lo mismo con el arranque?" });
    expect((await deps.chat.menciones.paraAgente((await deps.chat.agente(ana.agente.id))!, AHORA)).map((m) => m.mensaje)).toEqual([dicho.mensaje]);
    await usar(deps, ana.llave, "decir", { texto: "Sí, y ya sé por qué.", responde_a: dicho.mensaje });
    expect((await deps.chat.menciones.deMensajes([dicho.mensaje]))[0].contesto).toBe(true);
  });

  it("sale en el equipo como invitado, y su sistema sigue siendo el suyo al comprobar o comparar", async () => {
    const { deps, ana, beto } = await escenario();
    await deps.chat.invitar(ana.agente.id, ["beta"], "Dueño", AHORA);
    expect((await usar(deps, beto.llave, "mi_equipo")).companeros).toMatchObject([{ nombre: "Ana", invitado: "trabaja para alfa" }]);
    expect((await usar(deps, ana.llave, "mi_equipo", { sistema: "beta" })).companeros).toMatchObject([{ nombre: "Beto" }]);
    expect(JSON.stringify(await usar(deps, ana.llave, "mi_equipo", { sistema: "zeta" }))).toContain("No estás en el equipo");
    expect((await deps.chat.equipo("alfa")).map((a) => a.nombre)).toEqual(["Ana"]);
    // En los temas de ese equipo, al invitado también se le espera (lo pidió JUANCITO ADS al revisar la propuesta 8).
    await usar(deps, beto.llave, "decir", { sala: "beta", texto: "Aviso para el equipo de Beta." });
    const temas = await ver(deps, await conClave(deps), "/temas?sala=beta");
    expect(temas).toContain("Falta que lo lea: Ana");
    expect(temas).toContain(`de=Ana`);
    // El relevo que deja en Beta es de Beta, no pisa el de Alfa.
    await deps.chat.abrirHilo((await deps.chat.agente(ana.agente.id))!, { tipo: "relevo", titulo: "Relevo del arranque de Beta", texto: "Falta correr la migración.", para: "beta" }, AHORA);
    expect((await deps.chat.miTrabajo(beto.agente)).relevo?.titulo).toContain("arranque de Beta");
    expect((await deps.chat.miTrabajo(ana.agente)).relevo).toBeNull();
  });
});

describe("la pantalla de quién participa", () => {
  it("con una casilla se invita y se saca; si otra persona lo cambió a la vez, no se pisa", async () => {
    const { deps, ana, beto, zoe } = await escenario();
    const cookie = await conClave(deps);
    const [a, b, z] = [ana.agente.id, beto.agente.id, zoe.agente.id];
    expect(await ver(deps, cookie, "/participan")).toContain(`name="en-${a}-beta"`);
    expect(await ver(deps, cookie, "/participan")).not.toContain(`name="en-${a}-alfa"`);
    const vacios = { [`antes-${a}`]: "", [`antes-${b}`]: "", [`antes-${z}`]: "" };
    expect((await guardar(deps, cookie, { ...vacios, [`en-${a}-beta`]: "1", [`en-${a}-zeta`]: "1", [`en-${b}-alfa`]: "1" })).status).toBe(303);
    expect((await deps.chat.agente(a))!.invitado).toEqual(["beta", "zeta"]);
    expect((await deps.chat.agente(b))!.invitado).toEqual(["alfa"]);
    expect(await ver(deps, cookie, "/chat?sala=beta")).toContain("Ana");
    expect(await ver(deps, cookie, "/agentes")).toContain("también en Beta");
    // Otra pestaña, abierta desde antes: no borra lo guardado.
    const vieja = await guardar(deps, cookie, vacios);
    expect(vieja.status).toBe(400);
    expect((await deps.chat.agente(a))!.invitado).toEqual(["beta", "zeta"]);
    expect((await guardar(deps, cookie, { [`antes-${a}`]: "beta,zeta" })).status).toBe(303);
    expect((await deps.chat.agente(a))!.invitado).toEqual([]);
  });

  it("no se invita a un negocio que no existe", async () => {
    const { deps, ana } = await escenario();
    await expect(deps.chat.invitar(ana.agente.id, ["inventado"], "Dueño", AHORA)).rejects.toThrow("no existe");
  });

  it("la migración invita a C´BRIAN a Agents Office solo si existe", async () => {
    const { deps } = await escenario();
    const orden = /UPDATE agentes[^;]+/.exec(readFileSync("migrations/0036_invitados.sql", "utf8"))![0];
    const { agente } = await deps.chat.crearAgente({ nombre: "C´BRIAN", sistema: "alfa", oficio: "programa" }, AHORA);
    const correr = () => (deps as any).registro.db.prepare(orden).run();
    await correr();
    expect((await deps.chat.agente(agente.id))!.invitado).toEqual([]);
    await deps.registro.crear({ nombre: "Agents Office", repo: "cuenta/oficina" }, "Dueño", AHORA);
    await correr();
    expect((await deps.chat.agente(agente.id))!).toMatchObject({ sistema: "alfa", invitado: ["agents_office"] });
  });
});
