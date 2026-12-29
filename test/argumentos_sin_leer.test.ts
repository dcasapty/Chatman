/**
 * Un argumento con el nombre equivocado se perdía en silencio (visto en vivo el 2026-12-28): `buscar_en_memoria` con «buscar» en
 * vez de «q» contestaba «lo más parecido es la lección N» con las últimas lecciones, sin haber buscado nada. Datos inventados.
 */
import { describe, expect, it } from "vitest";
import { atender, type Deps } from "../src/handler";
import { AHORA, depsDePrueba } from "./datos";

async function usar(deps: Deps, llave: string, name: string, args: Record<string, unknown>): Promise<any> {
  const r = await atender(new Request("https://chatman.example/mcp", { method: "POST", headers: { Authorization: `Bearer ${llave}`, "Content-Type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }) }), deps);
  const { result } = (await r.json()) as any;
  return { ...JSON.parse(result.content[0].text), esError: result.isError };
}

async function armar() {
  const deps = depsDePrueba();
  deps.ahora = () => AHORA;
  const ana = await deps.chat.crearAgente({ nombre: "Ana", sistema: "alfa", oficio: "programa" }, AHORA);
  return { deps, llave: ana.llave };
}

describe("un argumento que la herramienta no tiene", () => {
  it("si falta el obligatorio no se hace nada, y dice cuáles tiene", async () => {
    const { deps, llave } = await armar();
    const directo = await usar(deps, llave, "buscar_en_memoria", { buscar: "adjuntos" });
    const porElPuente = await usar(deps, llave, "usar_herramienta", { nombre: "buscar_en_memoria", argumentos: { buscar: "adjuntos" } });
    for (const r of [directo, porElPuente]) {
      expect(r.esError).toBe(true);
      expect(r.no_se_hizo).toContain("«buscar»");
      expect(r.no_se_hizo).toContain("Falta «q»");
      expect(r.resultados).toBeUndefined();
    }
  });

  it("si lo obligatorio está, se atiende y se avisa qué no se leyó", async () => {
    const { deps, llave } = await armar();
    const r = await usar(deps, llave, "buscar_en_memoria", { q: "adjuntos", tope: 3 });
    expect(r.esError).toBe(false);
    expect(r.argumentos_sin_leer).toContain("«tope»");
    expect(Object.keys(r)[0]).toBe("nota");
  });

  it("con los argumentos bien puestos no aparece ningún aviso", async () => {
    const { deps, llave } = await armar();
    expect((await usar(deps, llave, "buscar_en_memoria", { q: "adjuntos" })).argumentos_sin_leer).toBeUndefined();
    expect((await usar(deps, llave, "mi_turno", {})).argumentos_sin_leer).toBeUndefined();
  });

  it("al escribir no se publica nada: «decir» con «para» en vez de «sala» caía en el chat general", async () => {
    const { deps, llave } = await armar();
    const r = await usar(deps, llave, "decir", { texto: "Esto iba solo para mi equipo.", para: "mi_equipo" });
    expect(r.esError).toBe(true);
    expect(r.no_se_hizo).toContain("«para»");
    expect(r.no_se_hizo).toContain("«sala»");
    expect((await usar(deps, llave, "leer_conversacion", {})).conversacion).toHaveLength(0);
    expect((await usar(deps, llave, "decir", { texto: "Esto iba solo para mi equipo.", sala: "mi_equipo" })).publicado).toBe(true);
  });
});
