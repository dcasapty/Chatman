import { describe, expect, it } from "vitest";
import { armarMatriz, compararArchivos, compararVersiones, resumir, sugerirAlias, type Elemento } from "../src/comparar";

const e = (sistema: string, nombre: string, version: string, huella: string): Elemento => ({ sistema, nombre, version, huella, texto: "", categoria: "" });
const S = ["a", "b", "c"];
const estados = (filas: ReturnType<typeof armarMatriz>, clave: string) => {
  const fila = filas.find((f) => f.clave === clave)!;
  return S.map((s) => fila.celdas[s]?.estado);
};

describe("compararVersiones", () => {
  it("compara por números, no por letras", () => {
    expect(compararVersiones("19.0.1.2.10", "19.0.1.2.9")).toBe(1);
    expect(compararVersiones("19.0.1.0", "19.0.1")).toBe(0);
    expect(compararVersiones("1.2", "1.10")).toBe(-1);
  });
});

describe("armarMatriz", () => {
  it("igual en las tres: sin diferencia", () => {
    const filas = armarMatriz(S, [e("a", "m", "1.0", "x"), e("b", "m", "1.0", "x"), e("c", "m", "1.0", "x")]);
    expect(estados(filas, "m")).toEqual(["igual", "igual", "igual"]);
    expect(filas[0].diferencia).toBe(false);
  });

  it("la que tiene versión menor está atrasada", () => {
    const filas = armarMatriz(S, [e("a", "m", "1.2", "x"), e("b", "m", "1.10", "y"), e("c", "m", "1.10", "y")]);
    expect(estados(filas, "m")).toEqual(["atrasada", "igual", "igual"]);
    expect(filas[0].diferencia).toBe(true);
  });

  it("misma versión, código distinto: la minoría es «distinta»; con empate, todas", () => {
    const mayoria = armarMatriz(S, [e("a", "m", "1", "x"), e("b", "m", "1", "x"), e("c", "m", "1", "z")]);
    expect(estados(mayoria, "m")).toEqual(["igual", "igual", "distinta"]);
    const empate = armarMatriz(["a", "b"], [e("a", "m", "1", "x"), e("b", "m", "1", "z")]);
    expect(empate[0].celdas.a.estado).toBe("distinta");
    expect(empate[0].celdas.b.estado).toBe("distinta");
  });

  it("solo una la tiene: «unica» y a las otras les «falta»", () => {
    const filas = armarMatriz(S, [e("b", "m", "1", "x")]);
    expect(estados(filas, "m")).toEqual(["falta", "unica", "falta"]);
  });

  it("«no aplica» con motivo no cuenta como diferencia", () => {
    const filas = armarMatriz(S, [e("a", "m", "1", "x"), e("b", "m", "1", "x")], new Map(), [{ nombre: "m", sistema: "c", motivo: "no tiene choferes" }]);
    expect(estados(filas, "m")).toEqual(["igual", "igual", "no_aplica"]);
    expect(filas[0].celdas.c.motivo).toBe("no tiene choferes");
    expect(filas[0].diferencia).toBe(false);
  });

  it("un alias junta dos nombres en la misma fila y recuerda cómo se llama en cada sistema", () => {
    const filas = armarMatriz(["a", "b"], [e("a", "ensenar_a_juan", "", "x"), e("b", "ensenar_a_caleb", "", "x")], new Map([["ensenar_a_caleb", "ensenar_a_juan"]]));
    expect(filas).toHaveLength(1);
    expect(filas[0].celdas.b).toMatchObject({ estado: "igual", nombre: "ensenar_a_caleb" });
  });

  it("ignora sistemas que no se pidieron", () => {
    expect(armarMatriz(["a"], [e("z", "m", "1", "x")])).toEqual([]);
  });
});

describe("resumir", () => {
  it("cuenta por estado y saca la paridad sobre lo que le aplica", () => {
    const filas = armarMatriz(
      S,
      [e("a", "m1", "1", "x"), e("b", "m1", "1", "x"), e("c", "m1", "1", "x"), e("a", "m2", "1", "x"), e("b", "m2", "2", "y"), e("b", "m3", "1", "x"), e("b", "m4", "1", "x"), e("c", "m4", "1", "x")],
      new Map(),
      [{ nombre: "m4", sistema: "a", motivo: "no aplica" }],
    );
    const r = resumir(filas, "a");
    expect(r.porEstado).toMatchObject({ igual: 1, atrasada: 1, falta: 1, no_aplica: 1 });
    expect(r.paridad).toBe(33); // 1 bien de 3 que le aplican
  });
});

describe("compararArchivos", () => {
  it("separa iguales, distintos y los que solo tiene cada una", () => {
    const r = compararArchivos({ "a.py": "1", "b.py": "2", "c.py": "3" }, { "a.py": "1", "b.py": "9", "d.py": "4" });
    expect(r).toEqual({ iguales: 1, distintos: ["b.py"], soloA: ["c.py"], soloB: ["d.py"], porcentaje: 25 });
  });
});

describe("sugerirAlias", () => {
  it("propone nombres que cambian en una sola palabra", () => {
    expect(sugerirAlias(["ensenar_a_juan", "pagar_envio_al_chofer", "otra_cosa"], ["ensenar_a_caleb", "pagar_envio_al_motorizado", "nada_que_ver_aqui"])).toEqual([
      ["ensenar_a_juan", "ensenar_a_caleb"],
      ["pagar_envio_al_chofer", "pagar_envio_al_motorizado"],
    ]);
  });
  it("no propone nombres de una sola palabra ni de distinto largo", () => {
    expect(sugerirAlias(["ayuda", "ver_caso"], ["abrir", "ver_caso_completo"])).toEqual([]);
  });
});
