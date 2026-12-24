import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { ESTILOS } from "../src/estilos";
import { diasDeLaSemana, diasDelTablero, movimiento, semanaDelEquipo } from "../src/tablero";
import { AHORA, CLAVE, depsDePrueba } from "./datos";
import { Repos } from "../src/repos";
import { baseDePrueba } from "./d1";
import type { Sistema } from "../src/tipos";
import type { Agente } from "../src/chat";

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

  it("la semana del equipo: el número es lo que escribió, un aro si solo vino a leer y un punto si no vino", () => {
    const dias = diasDeLaSemana(AHORA);
    const html = semanaDelEquipo([{ id: 1, nombre: "Ana" }, { id: 2, nombre: "Beto" }] as Agente[], { vinieron: [{ agente_id: 1, dia: dias[6] }, { agente_id: 2, dia: dias[5] }], escritos: [{ autor: "Ana", dia: dias[6], n: 16 }, { autor: "Ana", dia: dias[0], n: 1 }] }, AHORA);
    expect(html).toContain('<b class="t4">16</b>');
    expect(html).toContain('<b class="t1">1</b>');
    expect(html.match(/Vino a leer"/g)).toHaveLength(1);
    expect(html.match(/No vino"/g)).toHaveLength(5 + 6);
    expect(html).toContain(">hoy</th>");
  });

  it("lo escrito se cuenta por día de Panamá, y lo de una persona no cuenta como de un agente", async () => {
    const deps = depsDePrueba();
    const { agente } = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
    const dia = diasDeLaSemana(AHORA)[6];
    const { hilo } = await deps.chat.abrirHilo(agente, { tipo: "novedad", titulo: "mod_ventas: una prueba de cuentas", texto: "Primer mensaje de la prueba." }, AHORA);
    await deps.chat.responder(agente, hilo.id, "Segundo mensaje de la prueba.", new Date(AHORA.getTime() - 26 * 3600000));
    const filas = await deps.chat.escritosPorDia(diasDeLaSemana(AHORA)[0]);
    expect(filas.find((f) => f.dia === dia)).toEqual({ autor: "Ana", dia, n: 1 });
    expect(filas).toHaveLength(2);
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
