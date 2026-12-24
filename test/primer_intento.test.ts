import { describe, expect, it } from "vitest";
import { PrimerIntento } from "./navegador/primer_intento";

type Prueba = Parameters<PrimerIntento["onTestCaseResult"]>[0];
const prueba = (repetida: boolean, errores: string[]): Prueba =>
  ({ fullName: "la barra > no se achica", diagnostic: () => ({ flaky: repetida }), result: () => ({ state: "passed", errors: errores.map((message) => ({ message })) }) }) as unknown as Prueba;
const correr = (p: Prueba, enGithub: boolean): string[] => {
  const lineas: string[] = [];
  new PrimerIntento((l) => lineas.push(l), enGithub).onTestCaseResult(p);
  return lineas;
};

describe("el error del primer intento de una prueba de navegador", () => {
  it("si pasó solo al repetirse, queda escrito con su nombre", () => {
    expect(correr(prueba(true, ["salió 300 y se esperaba 346"]), false)).toEqual(["Pasó solo al repetirse: la barra > no se achica\nFalló antes con: salió 300 y se esperaba 346"]);
  });
  it("en GitHub sale además como aviso, en una sola línea", () => {
    const [, aviso] = correr(prueba(true, ["barra al 87 %\notra línea"]), true);
    expect(aviso).toBe("::warning title=Prueba que pasó al repetirse::Pasó solo al repetirse: la barra > no se achica%0AFalló antes con: barra al 87 %25%0Aotra línea");
  });
  it("si pasó a la primera, no dice nada", () => {
    expect(correr(prueba(false, []), true)).toEqual([]);
  });
});
