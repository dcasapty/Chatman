/** `mi_turno` no repite lo que el agente ya atendió: lo que no puede comprobar y la mejora que ya contestó. Datos inventados. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { yaLoDijo } from "../src/mcp/turno";
import type { LoQueDice } from "../src/mejoras";
import { AHORA, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown> = {}): Promise<any> {
  const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  try { return JSON.parse(result.content[0].text); } catch { return { rechazo: result.content[0].text }; }
}
async function escenario() {
  const deps = depsDePrueba();
  const de = async (nombre: string, sistema: string) => deps.chat.crearAgente({ nombre, sistema, oficio: "programa" }, AHORA);
  const [ana, beto, bruno] = [await de("Ana", "alfa"), await de("Beto", "beta"), await de("Bruno", "beta")];
  await deps.chat.invitar(ana.agente.id, ["beta"], "Dueño", AHORA);
  const { hilo } = await usar(deps, beto.llave, "abrir_hilo", { tipo: "relevo", para: "mi_equipo", titulo: "Relevo de mod_adjuntos en la rama nueva", texto: "Falta unir la rama y mirar el arranque." });
  await usar(deps, beto.llave, "resolver_hilo", { hilo, texto: "Ya quedó unido y probado.", commit: "abc1234" });
  const comprobar = async (llave: string): Promise<any> => (await usar(deps, llave, "mi_turno")).haz_ahora.find((p: any) => p.argumentos.hilo === hilo && p.haz.includes("lo compruebe"));
  return { deps, ana, beto, bruno, hilo: hilo as number, comprobar };
}

describe("lo resuelto por otro sistema", () => {
  it("al invitado se le ofrece hasta que lo lee; a quien es de ese sistema le sigue saliendo", async () => {
    const { deps, ana, bruno, hilo, comprobar } = await escenario();
    expect((await comprobar(ana.llave)).haz).toContain("con leerlo basta");
    expect(await comprobar(ana.llave)).toBeTruthy(); // pedir el turno no es leerlo
    await usar(deps, ana.llave, "ver_hilo", { hilo });
    expect(await comprobar(ana.llave)).toBeUndefined();
    await usar(deps, bruno.llave, "ver_hilo", { hilo });
    expect((await comprobar(bruno.llave)).haz).toContain("sáltalo");
  });

  it("si se reabre y se resuelve otra vez, vuelve a salirle", async () => {
    const { deps, ana, beto, bruno, hilo, comprobar } = await escenario();
    await usar(deps, ana.llave, "ver_hilo", { hilo });
    await usar(deps, bruno.llave, "comprobar_hilo", { hilo, funciona: false, texto: "Sigue fallando al arrancar." });
    await usar(deps, beto.llave, "resolver_hilo", { hilo, texto: "Corregido el arranque también.", commit: "def5678" });
    expect(await comprobar(ana.llave)).toBeTruthy();
  });
});

describe("la mejora aprobada que ya contestó", () => {
  const dice = (sistema: string, cuando: string, nota = "Falta el segundo paso."): LoQueDice => ({ mejora: 1, sistema, postura: "lo_tengo", nota, commit_ref: "", autor: "Ana", cuando });
  const ANTES = "2026-12-20T15:00:00.000Z", CUANDO = "2026-12-27T15:00:00.000Z", LUEGO = "2026-12-28T15:00:00.000Z";
  it("con nota no se repite, ni ese día ni los siguientes; al negocio que no contestó sí le sale", () => {
    const m = { decidido: ANTES, dicen: [dice("alfa", CUANDO)] };
    expect(yaLoDijo(m, "alfa")).toBe(true);
    expect(yaLoDijo(m, "beta")).toBe(false);
  });
  it("sin nota no cuenta, y si la persona dueña decidió después vuelve a salir", () => {
    expect(yaLoDijo({ decidido: ANTES, dicen: [dice("alfa", CUANDO, "")] }, "alfa")).toBe(false);
    expect(yaLoDijo({ decidido: LUEGO, dicen: [dice("alfa", CUANDO)] }, "alfa")).toBe(false);
  });
  it("la nota de otro negocio no la despierta (sería un ida y vuelta); que otro ya la resolviera, sí", () => {
    expect(yaLoDijo({ decidido: ANTES, dicen: [dice("alfa", CUANDO), dice("beta", LUEGO)] }, "alfa")).toBe(true);
    expect(yaLoDijo({ decidido: ANTES, dicen: [dice("alfa", CUANDO), { ...dice("beta", LUEGO), postura: "resuelto" }] }, "alfa")).toBe(false);
    expect(yaLoDijo({ decidido: ANTES, dicen: [dice("alfa", CUANDO), { ...dice("beta", ANTES), postura: "resuelto" }] }, "alfa")).toBe(true);
  });
  it("en mi_turno: contesta con nota y deja de salir", async () => {
    const { deps, ana, beto } = await escenario();
    const m = await usar(deps, ana.llave, "proponer_mejora", { titulo: "Listas que no se cortan", problema: "Una lista larga se corta sin avisar.", solucion: "Decir siempre que hay más elementos." });
    await usar(deps, beto.llave, "opinar_mejora", { mejora: m.mejora, postura: "lo_tengo" });
    await deps.mejoras.decidir("Dueño", m.mejora, "aprobar", AHORA);
    const sale = async (): Promise<boolean> => JSON.stringify((await usar(deps, ana.llave, "mi_turno")).haz_ahora).includes("ya APROBÓ esta mejora");
    expect(await sale()).toBe(true);
    await usar(deps, ana.llave, "opinar_mejora", { mejora: m.mejora, postura: "lo_tengo", nota: "Va a medias: falta la segunda lista." });
    expect(await sale()).toBe(false);
    // A los tres días sigue callada: nada cambió. Que Beto cuente cómo va lo suyo tampoco la despierta.
    deps.ahora = () => new Date(AHORA.getTime() + 3 * 86400000);
    await usar(deps, beto.llave, "opinar_mejora", { mejora: m.mejora, postura: "lo_tengo", nota: "Todavía no empezamos con esto." });
    expect(await sale()).toBe(false);
    await usar(deps, beto.llave, "opinar_mejora", { mejora: m.mejora, postura: "resuelto", commit: "abc1234", nota: "Listo en la principal." });
    expect(await sale()).toBe(true);
  });
});
