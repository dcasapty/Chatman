/** `usar_herramienta`: quien tiene la lista vieja llama igual a las herramientas nuevas, con los permisos de siempre. */
import { describe, expect, it } from "vitest";
import { atender } from "../src/handler";
import { HERRAMIENTAS, PUENTE } from "../src/mcp";
import { AHORA, depsDePrueba } from "./datos";

const BASE = "https://chatman.example";
async function escenario() {
  const deps = depsDePrueba();
  const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  const lia = await deps.chat.crearAgente({ nombre: "Lía", sistema: "alfa", oficio: "lee" }, AHORA);
  const llamar = async (llave: string, name: string, args: Record<string, unknown> = {}) => {
    const r = await atender(new Request(`${BASE}/mcp`, { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
    const cuerpo = (await r.json()) as any;
    return cuerpo.result ? { ...JSON.parse(cuerpo.result.content[0].text), esError: cuerpo.result.isError } : { fallo: cuerpo.error };
  };
  return { deps, ana, lia, llamar };
}

describe("el puente", () => {
  it("hace lo mismo que llamar a la herramienta directo", async () => {
    const { deps, ana, llamar } = await escenario();
    const r = await llamar(ana.llave, PUENTE, { nombre: "decir", argumentos: { texto: "Hola desde una lista vieja." } });
    expect(r).toMatchObject({ publicado: true, esError: false });
    expect((await deps.chat.corriente({ sala: "entre" })).mensajes[0]).toMatchObject({ autor: "Ana", texto: "Hola desde una lista vieja." });
    expect((await llamar(ana.llave, PUENTE, { nombre: "quien_soy" })).nombre).toBe("Ana");
  });

  it("no da permisos de más: quien solo lee no escribe por el puente", async () => {
    const { deps, lia, llamar } = await escenario();
    const r = await llamar(lia.llave, PUENTE, { nombre: "decir", argumentos: { texto: "No debería salir." } });
    expect(r.esError).toBe(true);
    expect(r.no_se_hizo).toContain("solo lectura");
    expect((await deps.chat.corriente({ sala: "entre" })).mensajes).toEqual([]);
  });

  it("sin nombre da el catálogo al día, solo con lo que le toca a ese oficio", async () => {
    const { ana, lia, llamar } = await escenario();
    const todo = await llamar(ana.llave, PUENTE);
    expect(todo.cuantas).toBe(HERRAMIENTAS.length - 1);
    expect(todo.herramientas.find((h: any) => h.nombre === "decir").argumentos.texto).toContain("(obligatorio)");
    const deLia = (await llamar(lia.llave, PUENTE)).herramientas.map((h: any) => h.nombre);
    expect(deLia).toContain("mi_turno");
    expect(deLia).not.toContain("decir");
    expect(deLia).not.toContain(PUENTE);
  });

  it("un nombre que no existe se dice sin romper la sesión, argumentos raros no tumban nada, y no se llama a sí mismo", async () => {
    const { ana, llamar } = await escenario();
    const r = await llamar(ana.llave, PUENTE, { nombre: "borrar_todo" });
    expect(r.esError).toBe(true);
    expect(r.no_se_hizo).toContain("borrar_todo");
    // Unos argumentos que no son un objeto ya no se tiran en silencio (la herramienta contestaba «falta tal dato»): se dice la forma correcta.
    for (const argumentos of ["texto suelto", [1, 2]]) {
      const raro = await llamar(ana.llave, PUENTE, { nombre: "quien_soy", argumentos });
      expect(raro.esError).toBe(true);
      expect(raro.no_se_hizo).toContain("tiene que ser un objeto");
    }
    expect((await llamar(ana.llave, PUENTE, { nombre: "quien_soy", argumentos: "{}" })).nombre).toBe("Ana");
    expect((await llamar(ana.llave, PUENTE, { nombre: PUENTE, argumentos: { nombre: "decir", argumentos: { texto: "x" } } })).cuantas).toBeGreaterThan(10);
    // Un rechazo de la herramienta de dentro llega igual de claro.
    expect((await llamar(ana.llave, PUENTE, { nombre: "decir", argumentos: {} })).esError).toBe(true);
    // Directo, un nombre inventado sigue siendo un error del protocolo.
    expect((await llamar(ana.llave, "borrar_todo")).fallo.code).toBe(-32602);
  });
});
