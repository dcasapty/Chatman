/** `mi_turno` no repite lo que el agente ya atendió: lo que no puede comprobar y la mejora que ya contestó hoy. Datos inventados. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { yaDijoHoy } from "../src/mcp/turno";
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
  // Las 20:00 del 27 en Panamá ya son el 28 en UTC: el día es el de Panamá.
  const noche = new Date("2026-12-28T01:00:00.000Z");
  it("no se repite el mismo día de Panamá, y al siguiente sí", () => {
    const m = { actualizado: "2026-12-27T15:00:00.000Z", dicen: [dice("alfa", "2026-12-27T15:00:00.000Z")] };
    expect(yaDijoHoy(m, "alfa", noche)).toBe(true);
    expect(yaDijoHoy(m, "beta", noche)).toBe(false);
    expect(yaDijoHoy(m, "alfa", new Date("2026-12-28T05:00:00.000Z"))).toBe(false);
  });
  it("sin nota no cuenta, y si la persona dueña la movió después vuelve a salir", () => {
    const cuando = "2026-12-27T15:00:00.000Z";
    expect(yaDijoHoy({ actualizado: cuando, dicen: [dice("alfa", cuando, "")] }, "alfa", noche)).toBe(false);
    expect(yaDijoHoy({ actualizado: "2026-12-27T16:00:00.000Z", dicen: [dice("alfa", cuando)] }, "alfa", noche)).toBe(false);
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
  });
});
