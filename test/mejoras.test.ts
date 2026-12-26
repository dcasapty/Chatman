/** El tablero de Mejoras en el panel: qué se ve de un vistazo y qué no estorba. Datos inventados. */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { AHORA, CLAVE, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
const ANA = { nombre: "Ana de Alfa", sistema: "alfa", oficio: "programa" } as const;
const BETO = { nombre: "Beto de Beta", sistema: "beta", oficio: "programa" } as const;
const MEJORA = { titulo: "Que el arranque avise si falta algo", problema: "El arranque se detiene y no dice por qué se detuvo.", solucion: "Un mensaje claro con el nombre de lo que falta." };

async function ver(deps: Deps): Promise<string> {
  const e = await atender(new Request(`${BASE}/entrar`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `clave=${CLAVE}` }), deps);
  return (await atender(new Request(`${BASE}/mejoras`, { headers: { Cookie: e.headers.get("Set-Cookie")!.split(";")[0] } }), deps)).text();
}

describe("Mejoras en el panel", () => {
  it("una columna sin nada no sale; si nada espera tu decisión, lo dice en una línea", async () => {
    const deps = depsDePrueba();
    const vacia = await ver(deps);
    expect(vacia).not.toContain("Nada aquí");
    expect(vacia).not.toContain('class="tablero"');
    expect(vacia).toContain("Ninguna mejora espera tu decisión.");
    await deps.mejoras.proponer(ANA, MEJORA, AHORA);
    const p = await ver(deps);
    expect(p.match(/<section class="columna">/g)).toHaveLength(1);
    expect(p).toContain("<h2>Por confirmar");
    expect(p).toContain("Ninguna mejora espera tu decisión.");
  });

  it("dice en cuántos negocios ya está y en cuáles falta, sin contar a quien no le aplica", async () => {
    const deps = depsDePrueba();
    const m = await deps.mejoras.proponer(ANA, MEJORA, AHORA);
    await deps.mejoras.opinar(ANA, m.id, { postura: "lo_tengo" }, AHORA);
    await deps.mejoras.opinar(BETO, m.id, { postura: "resuelto", commit: "abc1234" }, AHORA);
    const p = await ver(deps);
    expect(p).toMatch(/Resuelta en 1 de 3 negocios<\/strong><small>Falta en Alfa · Sin confirmar: Zeta/);
    // Las dos respuestas, juntas y en el mismo formulario.
    expect(p).toMatch(/<form class="decidir"[^>]*>.*value="aprobar">Aprobar<\/button><button name="que" value="descartar"/);
    await deps.mejoras.opinar(ANA, m.id, { postura: "no_aplica", nota: "Aquí no hay arranque." }, AHORA);
    expect(await ver(deps)).toContain("Resuelta en 1 de 2 negocios");
  });
});
