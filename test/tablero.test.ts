import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { ESTILOS } from "../src/estilos";
import { diasDelTablero, movimiento } from "../src/tablero";
import { AHORA, CLAVE, depsDePrueba } from "./datos";
import { Repos } from "../src/repos";
import { baseDePrueba } from "./d1";
import type { Sistema } from "../src/tipos";

const BASE = "https://chatman.example";
const SISTEMAS = [{ id: "alfa", nombre: "Alfa" }, { id: "beta", nombre: "Beta" }] as Sistema[];

async function panel(deps: ReturnType<typeof depsDePrueba>, ruta: string): Promise<string> {
  const r = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${encodeURIComponent(CLAVE)}` }), deps);
  return (await atender(new Request(`${BASE}${ruta}`, { headers: { Cookie: r.headers.get("Set-Cookie")!.split(";")[0] } }), deps)).text();
}

describe("Inicio en pantalla ancha", () => {
  it("son catorce días del calendario de Panamá y terminan hoy", () => {
    const dias = diasDelTablero(new Date("2026-12-24T03:00:00Z"));
    expect(dias).toHaveLength(14);
    expect(dias.at(-1)).toBe("2026-12-23");
    expect(dias[0]).toBe("2026-12-10");
  });

  it("la gráfica usa la misma escala para todos, y un día con un solo cambio se ve", () => {
    const hoy = diasDelTablero(AHORA).at(-1)!;
    const html = movimiento(SISTEMAS, [{ sistema: "alfa", dia: hoy, n: 200 }, { sistema: "beta", dia: hoy, n: 1 }], AHORA);
    expect(html.match(/class="b20"/g)).toHaveLength(1);
    expect(html.match(/class="b1"/g)).toHaveLength(1);
    expect(html.match(/class="b0"/g)).toHaveLength(26);
    // Lo mismo, leído: quien no ve la gráfica recibe los números.
    expect(html).toMatch(/aria-label="Alfa: [^"]*, 200"/);
    expect(html).toContain("<b>1</b> cambio<");
  });

  it("cuenta por día de Panamá y sin las uniones", async () => {
    const db = baseDePrueba();
    const uno = (ref: string, cuando: string, archivos = 2) =>
      db.prepare("INSERT INTO cambios_de_repo (sistema, clase, ref, titulo, cuando, archivos) VALUES ('alfa', 'commit', ?, 'x', ?, ?)").bind(ref, cuando, archivos).run();
    await uno("a", "2026-12-20T03:00:00Z");
    await uno("b", "2026-12-20T06:00:00Z");
    await uno("c", "2026-12-20T20:00:00Z");
    await uno("d", "2026-12-20T21:00:00Z", -2);
    const filas = await new Repos(db).porDia("2026-12-19");
    expect(Object.fromEntries(filas.map((f) => [f.dia, f.n]))).toEqual({ "2026-12-19": 1, "2026-12-20": 2 });
  });

  it("lo que es solo de escritorio no se dibuja en el celular", async () => {
    const inicio = await panel(depsDePrueba(), "/");
    // El tablero es el mismo en el celular: nada de Inicio queda solo para el escritorio.
    for (const pieza of ["pulso", "movimiento"]) expect(inicio).toContain(pieza);
    expect(inicio).not.toContain("solo-escritorio");
    expect(ESTILOS).toContain("\n.reflejo,.solo-escritorio,.destello{display:none}");
    expect(ESTILOS).toContain("@media (min-width:1101px){\n.solo-escritorio{display:block}");
    expect(await panel(depsDePrueba(), "/chat")).toContain('class="de-que solo-escritorio"');
  });
});
