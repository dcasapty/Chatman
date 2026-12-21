import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FichaInvalida, leerFicha, leerSistemas } from "../src/tipos";
import { ficha, herramienta, modulo } from "./datos";

describe("leerFicha", () => {
  it("acepta una ficha bien formada y junta módulos y componentes", () => {
    const f = leerFicha(ficha("alfa", [modulo("m", "1.0", { "a.py": "aaaaaaaa" })], [herramienta("h", "11111111")], [modulo("edge", "", { "src/i.ts": "bbbbbbbb" })]));
    expect(f.piezas.map((p) => [p.tipo, p.nombre])).toEqual([["modulo", "m"], ["componente", "edge"]]);
    expect(f.herramientas[0]).toMatchObject({ nombre: "h", nivel: "lectura", parametros: ["q"] });
  });

  it.each([
    ["no es un objeto", [1, 2]],
    ["otra versión", { ficha_version: 2, sistema: "alfa" }],
    ["sistema con caracteres raros", { ficha_version: 1, sistema: "al fa<script>" }],
    ["módulos no es una lista", { ficha_version: 1, sistema: "alfa", modulos: {} }],
    ["nombre de módulo con ruta", { ficha_version: 1, sistema: "alfa", modulos: [{ nombre: "../etc" }] }],
    ["módulo repetido", { ficha_version: 1, sistema: "alfa", modulos: [{ nombre: "m" }, { nombre: "m" }] }],
    ["commit que no es un commit", { ficha_version: 1, sistema: "alfa", commit: { sha: "999-lo-mas-nuevo" } }],
    ["herramienta repetida", { ficha_version: 1, sistema: "alfa", herramientas: [{ nombre: "h" }, { nombre: "h" }] }],
  ])("rechaza: %s", (_caso, dato) => {
    expect(() => leerFicha(dato)).toThrow(FichaInvalida);
  });

  it("descarta huellas y archivos mal formados en vez de guardarlos", () => {
    const f = leerFicha({ ficha_version: 1, sistema: "alfa", modulos: [{ nombre: "m", huella: "<img>", archivos: { "a.py": "aaaaaaaa", "b.py": "no-es-huella", "c.py": 5 } }] });
    expect(f.piezas[0].huella).toBe("");
    expect(f.piezas[0].archivos).toEqual({ "a.py": "aaaaaaaa" });
  });
});

describe("leerSistemas", () => {
  it("lee la variable y descarta lo que no sirve", () => {
    const crudo = JSON.stringify([
      { id: "alfa", nombre: "Alfa", salud_url: "https://alfa.example/s" },
      { id: "beta", salud_url: "http://sin-candado.example" },
      { id: "Alfa Mala" },
      { id: "alfa", nombre: "Repetida" },
    ]);
    expect(leerSistemas(crudo)).toEqual([
      { id: "alfa", nombre: "Alfa", salud_url: "https://alfa.example/s" },
      { id: "beta", nombre: "beta", salud_url: "" },
    ]);
    expect(leerSistemas(undefined)).toEqual([]);
    expect(leerSistemas("no es json")).toEqual([]);
  });
});

describe("la configuración del despliegue", () => {
  // wrangler.jsonc lleva comentarios: se quitan las líneas que empiezan con «//» antes de leerlo.
  const config = JSON.parse(
    readFileSync("wrangler.jsonc", "utf8").split("\n").filter((linea) => !linea.trim().startsWith("//")).join("\n"),
  ) as { vars: { SISTEMAS: string }; triggers: { crons: string[] }; d1_databases: Array<{ binding: string; migrations_dir: string }> };

  it("declara sistemas válidos, con identificadores únicos", () => {
    const sistemas = leerSistemas(config.vars.SISTEMAS);
    expect(sistemas.length).toBe((JSON.parse(config.vars.SISTEMAS) as unknown[]).length);
    expect(sistemas.length).toBeGreaterThanOrEqual(2);
  });
  it("tiene el cron de la salud y la base enlazada como DB", () => {
    expect(config.triggers.crons).toEqual(["23 * * * *"]);
    expect(config.d1_databases[0]).toMatchObject({ binding: "DB", migrations_dir: "migrations" });
  });
});
