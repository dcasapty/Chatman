/** «No lo necesita» y «son la misma cosa»: lo que una persona decide sobre la comparación. Datos inventados. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba, enviarFicha, ficha, herramienta, LLAVES, modulo } from "./datos";

const BASE = "https://chatman.example";

async function mundo() {
  const deps = depsDePrueba();
  const alfa = [herramienta("ensenar_a_ana", "11111111"), herramienta("ver_caso", "22222222")];
  const beta = [herramienta("ensenar_a_beto", "11111111"), herramienta("ver_caso", "22222222")];
  for (const [s, h] of [["alfa", alfa], ["beta", beta]] as const)
    expect((await atender(enviarFicha(deps, s, ficha(s, [modulo("mod_comun", "1.0", { "a.py": "aaaaaaaa" }), ...(s === "alfa" ? [modulo("mod_solo_alfa", "1.0", { "b.py": "bbbbbbbb" })] : [])], h)), deps)).status).toBe(200);
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return { deps, galleta: e.headers.get("Set-Cookie")!.split(";")[0] };
}
const ver = async (deps: Deps, galleta: string, ruta: string) => (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: galleta } }), deps)).text();
const mandar = (deps: Deps, galleta: string, ruta: string, c: Record<string, string>) =>
  atender(new Request(`${BASE}${ruta}`, { method: "POST", headers: { Cookie: galleta, Origin: BASE, "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(c) }), deps);

describe("decidir desde el panel", () => {
  it("«no lo necesita» pide un motivo, sale con él, y se puede deshacer", async () => {
    const { deps, galleta } = await mundo();
    const base = { tipo: "modulo", nombre: "mod_solo_alfa", sistema: "beta" };
    const sin = await mandar(deps, galleta, "/decidir/no-aplica", { ...base, motivo: "no" });
    expect(sin.status).toBe(400);
    expect(await sin.text()).toContain("Escribe por qué");
    expect((await mandar(deps, galleta, "/decidir/no-aplica", { ...base, motivo: "Beta no vende por esa vía" })).status).toBe(303);
    expect(await ver(deps, galleta, "/elemento?tipo=modulo&nombre=mod_solo_alfa")).toContain("Beta no vende por esa vía");
    expect(await deps.almacen.noAplica("modulo")).toHaveLength(1);
    // A quien sí lo tiene no se le puede marcar.
    expect((await mandar(deps, galleta, "/decidir/no-aplica", { ...base, sistema: "alfa", motivo: "porque sí, sin más" })).status).toBe(400);
    await mandar(deps, galleta, "/decidir/si-aplica", base);
    expect(await deps.almacen.noAplica("modulo")).toHaveLength(0);
  });

  it("«son la misma» junta las dos filas, el enlace viejo sigue sirviendo, y se pueden separar", async () => {
    const { deps, galleta } = await mundo();
    expect(await ver(deps, galleta, "/diferencias?tipo=herramienta&a=alfa&b=beta")).toContain("Son la misma</button>");
    const r = await mandar(deps, galleta, "/decidir/unir", { tipo: "herramienta", nombre: "ensenar_a_ana", otro: "ensenar_a_beto" });
    expect(r.headers.get("Location")).toContain("nombre=ensenar_a_ana");
    const p = await ver(deps, galleta, "/elemento?tipo=herramienta&nombre=ensenar_a_ana");
    expect(p).toContain("También es <code>ensenar_a_beto</code>");
    const viejo = await atender(new Request(`${BASE}/elemento?tipo=herramienta&nombre=ensenar_a_beto`, { headers: { Cookie: galleta } }), deps);
    expect(viejo.headers.get("Location")).toContain("ensenar_a_ana");
    // En el otro sentido no se hace un círculo.
    expect((await mandar(deps, galleta, "/decidir/unir", { tipo: "herramienta", nombre: "ensenar_a_beto", otro: "ensenar_a_ana" })).status).toBe(400);
    await mandar(deps, galleta, "/decidir/separar", { tipo: "herramienta", nombre: "ensenar_a_ana", otro: "ensenar_a_beto" });
    expect((await deps.almacen.alias("herramienta")).size).toBe(0);
  });

  it("no junta dos cosas que un mismo sistema tiene a la vez, ni una que no existe", async () => {
    const { deps, galleta } = await mundo();
    const r = await mandar(deps, galleta, "/decidir/unir", { tipo: "herramienta", nombre: "ver_caso", otro: "ensenar_a_ana" });
    expect(await r.text()).toContain("tiene las dos a la vez");
    expect(await (await mandar(deps, galleta, "/decidir/unir", { tipo: "herramienta", nombre: "ver_caso", otro: "<b>nada</b>" })).text()).toContain("&lt;b&gt;nada");
  });
});

describe("límites de la base real", () => {
  it("buscar un incidente con una palabra larguísima no revienta (Cloudflare corta los patrones a 50 letras)", async () => {
    const { deps } = await mundo();
    const larga = "columnalarguisima".repeat(5);
    await atender(new Request(`${BASE}/ingesta/alfa/contexto`, { method: "POST", headers: { Authorization: `Bearer ${LLAVES.alfa}` }, body: JSON.stringify({ contexto_version: 1, sistema: "alfa", commit: "a".repeat(40), incidentes: [{ seccion: "", titulo: `Falla en ${larga}`, texto: "Texto inventado del incidente.", cortado: false }] }) }), deps);
    expect(await deps.incidentes.buscar({ q: larga })).toHaveLength(1);
  });

  it("la ficha diaria del mismo commit no empuja la historia: quedan la primera y la última", async () => {
    const { deps } = await mundo();
    for (let i = 0; i < 5; i++) await atender(enviarFicha(deps, "alfa", ficha("alfa", [modulo("mod_comun", "1.0", { "a.py": "aaaaaaaa" })])), deps);
    expect((await deps.almacen.historialDeFichas()).filter((f) => f.sistema === "alfa")).toHaveLength(2);
    expect(AHORA).toBeInstanceOf(Date);
  });
});
